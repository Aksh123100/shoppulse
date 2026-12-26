"""Shared by the drafter and the chat agent: streaming a model turn and describing its tool calls."""

import json

STAGE_NAMES = {
    "at_risk": "at-risk", "churned": "lost", "loyal": "loyal", "growing": "growing", "new": "new",
}


def event(kind: str, **data) -> dict:
    return {"type": kind, **data}


class StreamedTurn:
    """One streamed model response. Iterate for text as it arrives; then read .text and .calls."""

    def __init__(self, stream):
        self._stream = stream
        self.text = ""
        self.calls = []

    def __iter__(self):
        calls = {}
        for chunk in self._stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            for call in delta.tool_calls or []:
                entry = calls.setdefault(call.index, {"id": "", "name": "", "arguments": ""})
                entry["id"] = call.id or entry["id"]
                if call.function:
                    entry["name"] += call.function.name or ""
                    entry["arguments"] += call.function.arguments or ""
            if delta.content:
                self.text += delta.content
                yield delta.content
        self.calls = [calls[i] for i in sorted(calls)]

    def as_message(self) -> dict:
        return {
            "role": "assistant",
            "content": self.text or None,
            "tool_calls": [
                {"id": c["id"], "type": "function",
                 "function": {"name": c["name"], "arguments": c["arguments"] or "{}"}}
                for c in self.calls
            ],
        }


def run_calls(turn: StreamedTurn, allowed, run_tool, db, messages: list):
    """Run the tools a turn asked for, yielding (step event, tool name, result)."""
    messages.append(turn.as_message())
    for call in turn.calls:
        try:
            args = json.loads(call["arguments"] or "{}")
        except json.JSONDecodeError:
            args = {}
        args = {k: v for k, v in args.items() if v is not None}
        label = tool_label(call["name"], args)
        yield event("step", id=call["id"], status="running", label=label), call["name"], None
        if call["name"] in allowed:
            raw = run_tool(call["name"], args, db)
        else:
            raw = json.dumps({"error": "This tool is not available here"})
        result = json.loads(raw)
        failed = bool(result.get("error"))
        yield event("step", id=call["id"], status="error" if failed else "done",
                    label=label, detail=tool_detail(call["name"], result)), call["name"], result
        messages.append({"role": "tool", "tool_call_id": call["id"], "content": raw[:1500]})


def tool_label(name: str, args: dict) -> str:
    stage = STAGE_NAMES.get(args.get("lifecycle_stage"))
    group = f"{stage} customers" if stage else "customers"
    return {
        "get_campaign_history": "Checking what worked in past campaigns",
        "get_customers": f"Looking at {group}",
        "get_customer_profile": "Reading one customer's history",
        "calculate_revenue_at_risk": f"Adding up what {group} have spent",
        "get_channel_profile": "Checking the best channel",
        "create_segment": f"Selecting {group}",
        "create_campaign": "Writing a message for each customer",
        "get_campaign_stats": "Reading campaign results",
    }.get(name, f"Running {name}")


def tool_detail(name: str, result: dict) -> str:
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
    if name == "get_customer_profile":
        return result.get("name", "Done")
    if name == "calculate_revenue_at_risk":
        return (f"{result.get('customer_count', 0)} customers, "
                f"₹{result.get('total_historical_spend_rupees', 0):,.0f} so far")
    if name == "get_channel_profile":
        channel = {"whatsapp": "WhatsApp", "sms": "SMS"}.get(result.get("recommended_channel"), "Unknown")
        return f"{channel}, from {result.get('data_points', 0)} past messages"
    if name == "create_segment":
        return f"{result.get('segment_size', 0)} customers selected"
    if name == "create_campaign":
        return f"{result.get('segment_size', 0)} messages saved as a draft. Nothing sent"
    if name == "get_campaign_stats":
        return f"{result.get('sent', 0)} sent, {result.get('opened', 0)} opened"
    return "Done"


def friendly_error(exc: Exception) -> str:
    text = str(exc).lower()
    if "rate_limit" in text or "429" in text or "413" in text:
        return "The AI service has hit its free limit. Wait a minute and try again."
    if "401" in text or "api key" in text or "api_key" in text:
        return "The AI service rejected the API key. Check GROQ_API_KEY on the backend."
    return "The AI service could not be reached. Try again in a moment."
