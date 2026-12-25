"""Browser-scoped demo ledger using the existing private rate-limit table."""
import json
import os
from uuid import UUID

from fastapi import HTTPException, Request, Response
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from models.resume_rate_limits import ResumeRateLimits as Record
from services.resume_common import hash_token, new_access_token

RESUME_EXPORT_MODE = os.getenv('RESUME_EXPORT_MODE', 'free_demo')
LIMIT = 10
COOKIE = 'draftline_demo_v1'
SESSION = 'demo:browser'
EXHAUSTED = "You've used all 10 free downloads in this browser. Paid downloads aren't available yet."


def enabled() -> bool:
    return RESUME_EXPORT_MODE == 'free_demo'


def require_paid_mode() -> None:
    if enabled():
        raise HTTPException(409, 'Paid downloads are not available in demo mode.')


def browser_key(request: Request) -> str:
    return 'demo:' + hash_token(request.cookies.get(COOKIE, ''))


async def allowance(db: AsyncSession, request: Request, response: Response, initialize=False) -> int:
    if request.cookies.get(COOKIE):
        rows = (await db.scalars(select(Record.action).where(Record.bucket_key == browser_key(request)))).all()
        if SESSION in rows:
            return max(0, LIMIT - (len(rows) - 1))
    if initialize:
        token = new_access_token()
        db.add(Record(bucket_key='demo:' + hash_token(token), action=SESSION))
        await db.commit()
        response.set_cookie(COOKIE, token, httponly=True, secure=True, samesite='lax',
                            path='/', max_age=31536000)
    return LIMIT


async def lock_browser(db: AsyncSession, request: Request) -> str:
    # Acquire the same row for every draft in this browser before reading usage.
    if db.get_bind().dialect.name == 'sqlite':
        await db.execute(text('BEGIN IMMEDIATE'))
    key = browser_key(request)
    session = await db.scalar(select(Record.id).where(
        Record.bucket_key == key, Record.action == SESSION).with_for_update())
    if not session:
        raise HTTPException(409, 'Enable cookies for this site and try downloading again.')
    return key


async def authorize(db: AsyncSession, key: str, export_id: UUID, draft_id: int,
                    layout: str, resume: dict, contact: dict) -> tuple[Record | None, int]:
    fingerprint = hash_token(json.dumps([draft_id, layout, resume, contact], sort_keys=True))
    prefix = f'pdf:{export_id}:'
    action = prefix + fingerprint
    history = (await db.scalars(select(Record.action).where(
        Record.bucket_key == key, Record.action != SESSION))).all()
    remaining = max(0, LIMIT - len(history))
    if action in history:
        return None, remaining
    if any(item.startswith(prefix) for item in history):
        raise HTTPException(409, 'The saved résumé changed. Start a new download.')
    if not remaining:
        raise HTTPException(429, EXHAUSTED)
    # The caller inserts only after rendering and constructing the response.
    return Record(bucket_key=key, action=action), remaining - 1
