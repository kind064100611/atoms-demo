"""Shared helpers for the résumé builder: config, draft access, and cleanup."""

import hashlib
import hmac
import json
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

from models.resume_drafts import ResumeDrafts
from models.resume_orders import ResumeOrders
from models.resume_rate_limits import ResumeRateLimits
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

LAYOUTS = ("classic", "modern", "editorial")
DEFAULT_TTL_HOURS = 24
MAX_NOTES_CHARS = 6000
DEFAULT_RATE_LIMIT_COUNT = 10
DEFAULT_RATE_LIMIT_WINDOW_MINUTES = 10


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def draft_ttl_hours() -> int:
    try:
        hours = int(os.environ.get("RESUME_DRAFT_TTL_HOURS", DEFAULT_TTL_HOURS))
    except ValueError:
        hours = DEFAULT_TTL_HOURS
    return max(1, min(hours, 168))


def price_cents() -> int:
    try:
        cents = int(os.environ.get("RESUME_PRICE_CENTS", "500"))
    except ValueError:
        cents = 500
    return max(50, cents)


def currency_code() -> str:
    return (os.environ.get("RESUME_CURRENCY") or "usd").strip().lower()[:10]


def format_price(cents: int, currency: str) -> str:
    amount = cents / 100
    symbol = "$" if currency == "usd" else ""
    formatted = f"{amount:.2f}"
    if formatted.endswith(".00"):
        formatted = formatted[:-3]
    return f"{symbol}{formatted} {currency.upper()}".strip()


def price_display() -> str:
    return format_price(price_cents(), currency_code())


def rate_limit_settings() -> Tuple[int, int]:
    try:
        count = int(os.environ.get("RESUME_RATE_LIMIT_COUNT", DEFAULT_RATE_LIMIT_COUNT))
    except ValueError:
        count = DEFAULT_RATE_LIMIT_COUNT
    try:
        window = int(os.environ.get("RESUME_RATE_LIMIT_WINDOW_MINUTES", DEFAULT_RATE_LIMIT_WINDOW_MINUTES))
    except ValueError:
        window = DEFAULT_RATE_LIMIT_WINDOW_MINUTES
    return max(1, count), max(1, window)


def new_access_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def token_matches(token: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash or not token:
        return False
    return hmac.compare_digest(hash_token(token), stored_hash)


def client_bucket_key(ip: str, user_agent: str, action: str) -> str:
    raw = f"{ip}|{user_agent}|{action}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:40]


def is_expired(draft: ResumeDrafts, now: Optional[datetime] = None) -> bool:
    expires = _as_utc(draft.expires_at)
    if expires is None:
        return False
    return expires <= (now or utcnow())


def available_layouts_for(draft: ResumeDrafts) -> list[str]:
    selected = (draft.selected_layout or "").strip().lower()
    if selected in LAYOUTS:
        return [selected]
    return list(LAYOUTS)


def resolve_layouts(draft: ResumeDrafts) -> list[str]:
    """Layouts the draft can render: the picked layout, otherwise all three."""
    picked = (draft.selected_layout or "").strip().lower()
    if picked in LAYOUTS:
        return [picked]
    return list(LAYOUTS)


async def get_owned_draft(
    db: AsyncSession, draft_id: int, access_token: str
) -> Optional[ResumeDrafts]:
    result = await db.execute(select(ResumeDrafts).where(ResumeDrafts.id == draft_id))
    draft = result.scalar_one_or_none()
    if draft is None or not token_matches(access_token, draft.access_token_hash):
        return None
    return draft


async def cleanup_expired(db: AsyncSession) -> None:
    """Remove expired drafts and their orders so stale checkout access is gone."""
    now = utcnow()
    expired_ids_result = await db.execute(
        select(ResumeDrafts.id).where(ResumeDrafts.expires_at.is_not(None)).where(ResumeDrafts.expires_at <= now)
    )
    expired_ids = [row[0] for row in expired_ids_result.all()]
    if not expired_ids:
        return
    await db.execute(delete(ResumeOrders).where(ResumeOrders.draft_id.in_(expired_ids)))
    await db.execute(delete(ResumeDrafts).where(ResumeDrafts.id.in_(expired_ids)))
    await db.commit()


async def check_rate_limit(db: AsyncSession, bucket_key: str, action: str) -> bool:
    """Return True when the caller is within the limit, and record the attempt."""
    limit, window_minutes = rate_limit_settings()
    since = utcnow() - timedelta(minutes=window_minutes)
    count_result = await db.execute(
        select(func.count(ResumeRateLimits.id))
        .where(ResumeRateLimits.bucket_key == bucket_key)
        .where(ResumeRateLimits.action == action)
        .where(ResumeRateLimits.created_at >= since)
    )
    used = int(count_result.scalar() or 0)
    if used >= limit:
        return False
    db.add(ResumeRateLimits(bucket_key=bucket_key, action=action, created_at=utcnow()))
    await db.commit()
    return True


def parse_json_field(raw: Optional[str], fallback):
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return fallback
