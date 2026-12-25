"""Stripe webhook: records verified payments so entitlement does not depend on the return URL."""

import logging

import stripe
from fastapi import APIRouter, Request
from models.resume_drafts import ResumeDrafts
from models.resume_orders import ResumeOrders
from services.resume_common import utcnow
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from fastapi import Depends

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/resume", tags=["resume"])


@router.post("/webhook")
async def stripe_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    """Verify Stripe event signatures and mark the draft's order as paid.

    Requires STRIPE_WEBHOOK_SECRET. Without it the return-page verification flow is used instead.
    """
    from services import resume_demo
    if resume_demo.enabled():
        return {"received": False, "ignored": True}
    import os

    secret = os.environ.get("STRIPE_WEBHOOK_SECRET")
    payload = await request.body()
    signature = request.headers.get("stripe-signature")
    if not secret:
        return {"received": False, "reason": "not_configured"}
    try:
        event = stripe.Webhook.construct_event(payload, signature, secret)
    except Exception:
        return {"received": False, "reason": "invalid_signature"}

    event_type = event.get("type") if isinstance(event, dict) else getattr(event, "type", "")
    if event_type not in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        return {"received": True, "ignored": True}

    obj = event.get("data", {}).get("object", {}) if isinstance(event, dict) else event.data.object
    session_id = obj.get("id") if isinstance(obj, dict) else getattr(obj, "id", None)
    if not session_id:
        return {"received": True, "ignored": True}

    result = await db.execute(select(ResumeOrders).where(ResumeOrders.stripe_session_id == session_id))
    order = result.scalar_one_or_none()
    if order is None:
        return {"received": True, "ignored": True}

    if order.status != "paid":
        draft_result = await db.execute(select(ResumeDrafts).where(ResumeDrafts.id == order.draft_id))
        draft = draft_result.scalar_one_or_none()
        if draft is not None and draft.expires_at and draft.expires_at <= utcnow():
            return {"received": True, "ignored": True}
        order.status = "paid"
        if not order.paid_at:
            order.paid_at = utcnow()
        if draft is not None and not draft.paid:
            draft.paid = True
            draft.paid_at = utcnow()
        await db.commit()

    return {"received": True}
