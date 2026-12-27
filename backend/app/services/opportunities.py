"""
The three opportunities ShopPulse looks for.

This is the single definition used by the background scanner, the /opportunities
endpoint and the campaign agent, so the number of customers on a card is always
the number of customers its campaign would reach.
"""

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.models.models import Customer

# rate: share of a group's past spend that we count as "at stake". These are
# planning assumptions, not measured recovery rates.
OPPORTUNITIES = [
    {
        "id": "opp-at-risk",
        "title": "Win back quiet customers",
        "criteria": {"lifecycle_stage": "at_risk"},
        "rate": 0.15,
        "opportunity_type": "lapsed",
        "goal": "Bring back customers who used to order and have gone quiet for 45 to 90 days.",
    },
    {
        "id": "opp-churned",
        "title": "Win back lost customers",
        "criteria": {"lifecycle_stage": "churned"},
        "rate": 0.15,
        "opportunity_type": "retry",
        "goal": "Invite back customers who have not ordered for more than 90 days.",
    },
    {
        "id": "opp-loyal-upsell",
        "title": "Offer regulars a subscription",
        "criteria": {"lifecycle_stage": "loyal", "min_orders": 6},
        "rate": 0.10,
        "opportunity_type": "primed",
        "goal": "Introduce the coffee subscription to loyal customers who have ordered 6 or more times.",
    },
]


def get_definition(opportunity_id: str) -> dict | None:
    return next((o for o in OPPORTUNITIES if o["id"] == opportunity_id), None)


def filter_customers(query, criteria: dict):
    """Apply segment criteria to a Customer query."""
    if criteria.get("lifecycle_stage") is not None:
        query = query.filter(Customer.lifecycle_stage == criteria["lifecycle_stage"])
    if criteria.get("min_spend") is not None:
        query = query.filter(Customer.total_spend >= criteria["min_spend"])
    if criteria.get("min_orders") is not None:
        query = query.filter(Customer.order_count >= criteria["min_orders"])
    if criteria.get("min_health_score") is not None:
        query = query.filter(Customer.health_score >= criteria["min_health_score"])
    if criteria.get("max_health_score") is not None:
        query = query.filter(Customer.health_score <= criteria["max_health_score"])
    if criteria.get("days_since_purchase") is not None:
        cutoff = datetime.utcnow() - timedelta(days=criteria["days_since_purchase"])
        query = query.filter(Customer.last_purchase_date <= cutoff)
    return query


def average_days_quiet(customers: list[Customer]) -> int | None:
    now = datetime.utcnow()
    days = [(now - c.last_purchase_date).days for c in customers if c.last_purchase_date]
    return round(sum(days) / len(days)) if days else None


def _describe(definition: dict, customers: list[Customer], stage_total: int) -> tuple[str, str]:
    """Subtitle and reason, written only from numbers in the database."""
    count = len(customers)
    avg_days = average_days_quiet(customers)
    if definition["id"] == "opp-at-risk":
        return (
            f"{count} customers, {avg_days} days since their last order on average",
            "After 90 days without an order they count as lost, so this is the time to reach them.",
        )
    if definition["id"] == "opp-churned":
        return (
            f"{count} customers with no order in over 90 days",
            f"They have been gone {avg_days} days on average, so expect this group to be the hardest.",
        )
    avg_orders = sum(c.order_count or 0 for c in customers) / count
    return (
        f"{count} of your {stage_total} loyal customers have ordered 6 or more times",
        f"They average {avg_orders:.0f} orders each, so a subscription fits what they already do.",
    )


def scan_opportunities(db: Session) -> list[dict]:
    results = []
    for definition in OPPORTUNITIES:
        criteria = definition["criteria"]
        customers = filter_customers(db.query(Customer), criteria).all()
        if not customers:
            continue
        stage_total = db.query(Customer).filter(
            Customer.lifecycle_stage == criteria["lifecycle_stage"]
        ).count()
        past_spend = sum(c.total_spend or 0 for c in customers)
        subtitle, reason = _describe(definition, customers, stage_total)
        count = len(customers)
        whatsapp = sum(1 for c in customers if c.channel_preference.value == "whatsapp")

        if definition["id"] == "opp-at-risk":
            urgency = "high" if count > 50 else "medium"
        elif definition["id"] == "opp-churned":
            urgency = "high" if count > 30 else "medium"
        else:
            urgency = "medium"

        results.append({
            "id": definition["id"],
            "title": definition["title"],
            "subtitle": subtitle,
            "ai_reasoning": reason,
            "revenue_at_stake": round(past_spend * definition["rate"], 2),
            "past_spend": round(past_spend, 2),
            "rate": definition["rate"],
            "customer_count": count,
            "stage_total": stage_total,
            "channels": {"whatsapp": whatsapp, "sms": count - whatsapp},
            "urgency": urgency,
            "opportunity_type": definition["opportunity_type"],
            "segment_criteria": criteria,
        })

    results.sort(key=lambda o: o["revenue_at_stake"], reverse=True)
    return results
