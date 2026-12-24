"""Stripe checkout and verification for one-time PDF export unlock."""

import logging
import os
from typing import Optional

import stripe

from models.resume_drafts import ResumeDrafts
from models.resume_orders import ResumeOrders
from services.resume_common import currency_code, price_cents, utcnow
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)


class PaymentUnavailableError(Exception):
    """Raised when Stripe is not configured for this environment."""


def stripe_mode() -> str:
    return "test" if (os.environ.get("STRIPE_SECRET_KEY") or "").startswith("sk_test_") else "live"


def _ensure_stripe() -> None:
    key = os.environ.get("STRIPE_SECRET_KEY")
    if not key:
        raise PaymentUnavailableError("Stripe is not configured")
    stripe.api_key = key


async def create_checkout(
    db: AsyncSession,
    draft: ResumeDrafts,
    frontend_host: str,
) -> dict:
    """Create a hosted one-time checkout session tied to a draft."""
    _ensure_stripe()
    amount = price_cents()
    currency = currency_code()

    order = ResumeOrders(
        draft_id=draft.id,
        stripe_session_id=f"pending-{draft.id}-{int(utcnow().timestamp())}",
        amount_cents=amount,
        currency=currency,
        status="pending",
        environment=stripe_mode(),
    )
    db.add(order)
    await db.commit()
    order_id = order.id

    host = frontend_host.rstrip("/") if frontend_host else ""
    if host and not host.startswith(("http://", "https://")):
        host = f"https://{host}"
    if not host:
        raise PaymentUnavailableError("Frontend host is unavailable")

    try:
        session = await stripe.checkout.Session.create_async(
            mode="payment",
            line_items=[
                {
                    "price_data": {
                        "currency": currency,
                        "product_data": {
                            "name": "Résumé PDF export (one-time)",
                            "description": "Unlocks PDF download for this résumé draft, including later edits.",
                        },
                        "unit_amount": amount,
                    },
                    "quantity": 1,
                }
            ],
            success_url=f"{host}/resume?draft={draft.id}&session_id={{CHECKOUT_SESSION_ID}}&checkout=success",
            cancel_url=f"{host}/resume?draft={draft.id}&checkout=cancel",
            metadata={
                "draft_id": str(draft.id),
                "order_id": str(order_id),
                "purpose": "resume_pdf_export",
            },
        )
    except Exception as exc:
        logger.warning("Stripe session creation failed: %s", type(exc).__name__)
        order_row = await db.execute(select(ResumeOrders).where(ResumeOrders.id == order_id))
        pending = order_row.scalar_one_or_none()
        if pending is not None:
            pending.status = "failed"
            await db.commit()
        raise

    order_row = await db.execute(select(ResumeOrders).where(ResumeOrders.id == order_id))
    stored = order_row.scalar_one_or_none()
    if stored is not None:
        stored.stripe_session_id = session.id
        await db.commit()

    return {"session_id": session.id, "url": session.url}


async def verify_checkout(
    db: AsyncSession,
    draft: ResumeDrafts,
    session_id: str,
) -> dict:
    """Verify a Stripe session against this draft, order, amount, currency and environment.

    Returns a status dict; only grants entitlement when verification succeeds.
    """
    _ensure_stripe()
    try:
        session = await stripe.checkout.Session.retrieve_async(session_id)
    except Exception as exc:
        logger.warning("Stripe session retrieval failed: %s", type(exc).__name__)
        return {"status": "pending", "payment_status": "unknown", "entitlement": bool(draft.paid)}

    metadata = session.metadata.to_dict() if session.metadata else {}
    meta_draft = metadata.get("draft_id")
    meta_order = metadata.get("order_id")
    if not meta_draft or str(draft.id) != str(meta_draft):
        return {"status": "invalid", "payment_status": session.payment_status, "entitlement": bool(draft.paid)}

    result = await db.execute(select(ResumeOrders).where(ResumeOrders.stripe_session_id == session_id))
    order = result.scalar_one_or_none()
    if order is None or order.draft_id != draft.id:
        return {"status": "invalid", "payment_status": session.payment_status, "entitlement": bool(draft.paid)}

    expected_amount = price_cents()
    expected_currency = currency_code()
    paid_ok = (
        session.payment_status == "paid"
        and session.status == "complete"
        and session.amount_total == expected_amount
        and (session.currency or "").lower() == expected_currency
        and meta_order is not None
        and str(order.id) == str(meta_order)
        and (order.environment or stripe_mode()) == stripe_mode()
    )

    if paid_ok:
        if not order.paid_at:
            order.paid_at = utcnow()
        order.status = "paid"
        if not draft.paid:
            draft.paid = True
            draft.paid_at = utcnow()
        await db.commit()
        return {"status": "paid", "payment_status": session.payment_status, "entitlement": True}

    mapping = {"complete": "paid_unverified", "open": "pending", "expired": "cancelled"}
    order.status = mapping.get(session.status, "pending")
    await db.commit()
    status_value = "pending" if session.status == "open" else mapping.get(session.status, "pending")
    return {
        "status": status_value,
        "payment_status": session.payment_status,
        "entitlement": bool(draft.paid),
    }
