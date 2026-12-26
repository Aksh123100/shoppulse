"""
Drafts a campaign for one opportunity and reports every step as it happens.

draft_events() is a generator. Each event is emitted when the work it describes
really starts or finishes: a database query, a tool the model chose to call, or
text arriving from the model.

Events:
  step     {id, status: running|done|error, label, detail}
  segment  {customer_ids, count, channels, sample}
  message  {text}      next piece of the message, as the model writes it
  draft    {name, reasoning, message}
  error    {message}
"""

import json
import re
from datetime import datetime

from sqlalchemy.orm import Session

from app.models.models import Customer
from app.services.opportunities import average_days_quiet, filter_customers, get_definition

DRAFT_TOOLS = ("get_campaign_history", "get_customers")
MAX_TURNS = 5

SYSTEM_PROMPT = """You are the marketing agent for Brew & Co., a coffee chain in India.
You write one short campaign message for a group of customers that has already been selected.

First call get_campaign_history to learn from past campaigns. Call get_customers only if you need more detail.
Then answer in exactly this format, with no markdown:

NAME: a campaign name of 2 to 5 words
WHY: one sentence on why this message suits this group, using what you learned
MESSAGE: the message itself, under 300 characters

Rules for the message:
- Personalise with these placeholders only: {name}, {days} (days since last order), {order_count}.
- Never promise a discount, price, code, gift or deadline. None has been approved.
- Sound like a friendly cafe. At most one emoji."""

STAGE_NAMES = {
    "at_risk": "at-risk", "churned": "lost", "loyal": "loyal", "growing": "growing", "new": "new",
}


def _event(kind: str, **data) -> dict:
    return {"type": kind, **data}


def _tool_label(name: str, args: dict) -> str:
    if name == "get_campaign_history":
        return "Checking what worked in past campaigns"
    if name == "get_customers":
        stage = STAGE_NAMES.get(args.get("lifecycle_stage"))
        return f"Looking closer at {stage} customers" if stage else "Looking closer at customers"
    return f"Running {name}"


def _tool_detail(name: str, result: dict) -> str:
    if result.get("error"):
        return result["error"]
    if name == "get_campaign_history":
        campaigns = result.get("campaigns", [])
        if not campaigns:
            return "No past campaigns of this kind"
        rated = [c for c in campaigns if c.get("open_rate")]
        if not rated:
            return f"Read {len(campaigns)} past campaigns"
        best = max(rated, key=lambda c: c["open_rate"])
        return f"Read {len(campaigns)}. Best was {best['name']}, opened by {best['open_rate']:.0%}"
    if name == "get_customers":
        return f"{result.get('total_count', 0)} customers matched"
    return "Done"


def parse_draft(text: str) -> dict:
    """Read NAME / WHY / MESSAGE out of the model's answer."""
    def field(label, stop):
        match = re.search(rf"{label}:\s*(.+?)\s*(?={stop}|\Z)", text, re.S)
        return match.group(1).strip().strip('"').strip() if match else ""
    return {
        "name": field("NAME", r"\n\s*WHY:|\n\s*MESSAGE:"),
        "reasoning": field("WHY", r"\n\s*MESSAGE:"),
        "message": field("MESSAGE", r"\Z"),
    }


def _friendly_error(exc: Exception) -> str:
    text = str(exc).lower()
    if "rate_limit" in text or "429" in text or "413" in text:
        return "The AI service has hit its free limit. Wait a minute and try again, or write the message yourself."
    if "401" in text or "api key" in text or "api_key" in text:
        return "The AI service rejected the API key. Check GROQ_API_KEY, or write the message yourself."
    return "The AI service could not be reached. Try again, or write the message yourself."


def draft_events(opportunity_id: str, db: Session, client, model: str, tools: list, run_tool):
    definition = get_definition(opportunity_id)
    if not definition:
        yield _event("error", message="This opportunity no longer exists.")
        return

    # 1. Select the customers. Plain SQL, so it works without the AI service.
    stage = STAGE_NAMES[definition["criteria"]["lifecycle_stage"]]
    yield _event("step", id="segment", status="running", label=f"Selecting {stage} customers")
    customers = filter_customers(db.query(Customer), definition["criteria"]) \
        .order_by(Customer.total_spend.desc()).all()
    if not customers:
        yield _event("step", id="segment", status="error", label=f"Selecting {stage} customers",
                     detail="Nobody matches any more")
        yield _event("error", message="No customers match this opportunity any more.")
        return

    avg_days = average_days_quiet(customers)
    whatsapp = sum(1 for c in customers if c.channel_preference.value == "whatsapp")
    top = customers[0]
    yield _event(
        "segment",
        customer_ids=[c.id for c in customers],
        count=len(customers),
        channels={"whatsapp": whatsapp, "sms": len(customers) - whatsapp},
        sample={
            "customer_id": top.id,
            "name": top.name,
            "first_name": top.name.split()[0],
            "days": (datetime.utcnow() - top.last_purchase_date).days if top.last_purchase_date else None,
            "order_count": top.order_count or 0,
            "total_spend": top.total_spend or 0,
        },
    )
    yield _event("step", id="segment", status="done", label=f"Selected {len(customers)} {stage} customers",
                 detail=f"{avg_days} days since their last order on average")

    avg_spend = sum(c.total_spend or 0 for c in customers) / len(customers)
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": (
            f"Goal: {definition['goal']}\n"
            f"Group: {len(customers)} {stage} customers, average {avg_days} days since last order, "
            f"average lifetime spend ₹{avg_spend:,.0f}. "
            f"{whatsapp} prefer WhatsApp and {len(customers) - whatsapp} prefer SMS.\n"
            f"Past campaigns of this kind have segment_type \"{definition['opportunity_type']}\"."
        )},
    ]
    allowed = [t for t in tools if t["function"]["name"] in DRAFT_TOOLS]

    try:
        # 2. Let the model choose tools until it writes the message.
        for turn in range(MAX_TURNS):
            think_id = f"think-{turn}"
            think_label = "Deciding what to check" if turn == 0 else "Reading the results"
            yield _event("step", id=think_id, status="running", label=think_label)

            text, sent, calls, writing = "", 0, {}, False
            stream = client.chat.completions.create(
                model=model, messages=messages, tools=allowed, tool_choice="auto",
                max_tokens=1024, temperature=0.4, stream=True,
            )
            for chunk in stream:
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta
                for call in delta.tool_calls or []:
                    entry = calls.setdefault(call.index, {"id": "", "name": "", "arguments": ""})
                    entry["id"] = call.id or entry["id"]
                    if call.function:
                        entry["name"] += call.function.name or ""
                        entry["arguments"] += call.function.arguments or ""
                if not delta.content:
                    continue
                text += delta.content
                if "MESSAGE:" in text:
                    if not writing:
                        writing = True
                        yield _event("step", id=think_id, status="done", label=think_label)
                        yield _event("step", id="write", status="running", label="Writing the message")
                    body = text.split("MESSAGE:", 1)[1].lstrip(' "\n')
                    if len(body) > sent:
                        yield _event("message", text=body[sent:])
                        sent = len(body)

            if not writing:
                yield _event("step", id=think_id, status="done", label=think_label)

            if calls:
                ordered = [calls[i] for i in sorted(calls)]
                messages.append({
                    "role": "assistant", "content": text or None,
                    "tool_calls": [
                        {"id": c["id"], "type": "function",
                         "function": {"name": c["name"], "arguments": c["arguments"] or "{}"}}
                        for c in ordered
                    ],
                })
                for call in ordered:
                    try:
                        args = json.loads(call["arguments"] or "{}")
                    except json.JSONDecodeError:
                        args = {}
                    args = {k: v for k, v in args.items() if v is not None}
                    label = _tool_label(call["name"], args)
                    yield _event("step", id=call["id"], status="running", label=label)
                    if call["name"] in DRAFT_TOOLS:
                        raw = run_tool(call["name"], args, db)
                    else:
                        raw = json.dumps({"error": "This tool is not available here"})
                    result = json.loads(raw)
                    yield _event("step", id=call["id"], status="error" if result.get("error") else "done",
                                 label=label, detail=_tool_detail(call["name"], result))
                    messages.append({"role": "tool", "tool_call_id": call["id"], "content": raw[:1500]})
                continue

            draft = parse_draft(text)
            if not draft["message"]:
                yield _event("error", message="The agent did not return a usable message. Try again, or write it yourself.")
                return
            yield _event("step", id="write", status="done", label="Wrote the message",
                         detail=f"{len(draft['message'])} characters")
            yield _event("draft", **{**draft, "name": draft["name"] or definition["title"]})
            return

        yield _event("error", message="The agent ran out of steps before writing a message. Try again, or write it yourself.")
    except Exception as exc:
        print(f"[CampaignDrafter] {exc}")
        yield _event("error", message=_friendly_error(exc))
