"""Anonymous, token-scoped résumé builder API."""

import json
import logging
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from models.resume_drafts import ResumeDrafts
from models.resume_rate_limits import ResumeRateLimits
from sqlalchemy import func
from pydantic import Field
from uuid import UUID
from schemas.resume import (
    AnswerRequest,
    BuildResumeRequest,
    CheckoutRequest,
    DraftTokenRequest,
    ExportRequest,
    UpdateDraftRequest,
    VerifyRequest,
    validate_contact,
    validate_resume_doc,
)
from services import resume_ai, resume_payment
from services.resume_common import (
    MAX_NOTES_CHARS,
    available_layouts_for,
    check_rate_limit,
    cleanup_expired,
    client_bucket_key,
    currency_code,
    draft_ttl_hours,
    format_price,
    get_owned_draft,
    hash_token,
    is_expired,
    new_access_token,
    parse_json_field,
    price_cents,
    resolve_layouts,
    utcnow,
)
from services.resume_pdf import PdfOverflowError, render_pdf
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/resume", tags=["resume"])


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:80]
    return (request.client.host if request.client else "unknown")[:80]


def _draft_payload(draft: ResumeDrafts) -> dict:
    resume = parse_json_field(draft.resume_json, None)
    questions = parse_json_field(draft.pending_questions_json, [])
    contact = parse_json_field(draft.contact_json, {})
    answers = parse_json_field(draft.answers_json, [])
    layouts = available_layouts_for(draft)
    return {
        "draft_id": draft.id,
        "status": draft.status or "ready",
        "notes": draft.notes,
        "resume": resume,
        "questions": questions if draft.status == "needs_questions" else [],
        "contact": contact,
        "answers": answers,
        "selected_layout": draft.selected_layout,
        "layouts": layouts,
        "language": draft.detected_language or "en",
        "paid": bool(draft.paid),
        "expires_at": draft.expires_at.isoformat() if draft.expires_at else None,
    }


async def _for_draft(db: AsyncSession, body: DraftTokenRequest) -> ResumeDrafts:
    draft = await get_owned_draft(db, body.draft_id, body.access_token)
    if draft is None:
        raise HTTPException(status_code=404, detail="Draft not found")
    if is_expired(draft):
        raise HTTPException(status_code=410, detail="This draft has expired")
    return draft


@router.get("/config")
async def get_config() -> dict:
    amount = price_cents()
    currency = currency_code()
    return {
        "price_cents": amount,
        "currency": currency,
        "price_display": format_price(amount, currency),
        "draft_ttl_hours": draft_ttl_hours(),
        "max_notes_chars": MAX_NOTES_CHARS,
    }


@router.post('/demo/build')
@router.post("/build")
async def build_resume(body: BuildResumeRequest, request: Request, db: AsyncSession = Depends(get_db)):
    notes = body.notes.strip()
    if not notes:
        raise HTTPException(status_code=422, detail="Add some notes first")
    if len(notes) > MAX_NOTES_CHARS:
        raise HTTPException(status_code=422, detail=f"Notes are limited to {MAX_NOTES_CHARS} characters")

    await cleanup_expired(db)
    allowed = await check_rate_limit(db, client_bucket_key(_client_ip(request), request.headers.get("user-agent", ""), "build"), "build")
    if not allowed:
        raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")

    try:
        result = await resume_ai.draft_resume(notes, [])
    except resume_ai.ResumeAIError:
        raise HTTPException(
            status_code=503,
            detail="The résumé assistant is unavailable right now. Your notes are safe — please try again.",
        )

    token = new_access_token()
    now = utcnow()
    draft = ResumeDrafts(
        access_token_hash=hash_token(token),
        notes=notes,
        selected_layout=body.selected_layout,
        expires_at=now + timedelta(hours=draft_ttl_hours()),
        paid=False,
    )
    if result["kind"] == "questions":
        draft.status = "needs_questions"
        draft.pending_questions_json = json.dumps(result["questions"], ensure_ascii=False)
        draft.available_layouts = json.dumps(list(resolve_layouts(draft)))
    else:
        draft.status = "ready"
        draft.resume_json = json.dumps(result["resume"], ensure_ascii=False)
        draft.detected_language = result.get("language", "en")
        draft.available_layouts = json.dumps(resolve_layouts(draft))
    db.add(draft)
    await db.flush()
    if request.url.path.endswith('/demo/build'):
        db.add(ResumeRateLimits(bucket_key=draft.access_token_hash, action='demo-draft'))
    await db.commit()
    await db.refresh(draft)

    payload = _draft_payload(draft)
    payload["access_token"] = token
    return payload


@router.post("/answer")
async def answer_questions(body: AnswerRequest, db: AsyncSession = Depends(get_db)):
    draft = await _for_draft(db, body)
    if draft.status != "needs_questions":
        raise HTTPException(status_code=409, detail="This draft does not need more answers")

    existing = parse_json_field(draft.answers_json, [])
    new_answers = [
        {"question": item.question.strip()[:300], "answer": item.answer.strip()[:1200]}
        for item in body.answers
        if item.answer.strip()
    ]
    if not new_answers:
        raise HTTPException(status_code=422, detail="Answer at least one question")
    answers = existing + new_answers
    notes = draft.notes
    selected_layout = draft.selected_layout
    draft_id = draft.id
    await db.commit()  # close read phase before the slow AI call

    try:
        result = await resume_ai.draft_resume(notes, answers, force_resume=True)
    except resume_ai.ResumeAIError:
        raise HTTPException(
            status_code=503,
            detail="The résumé assistant is unavailable right now. Your answers are saved — please try again.",
        )

    if result["kind"] != "resume":
        # The model still needs details; keep the user's draft usable.
        raise HTTPException(
            status_code=422,
            detail="We need a little more detail to build the résumé. Try adding a sentence about what you did or delivered.",
        )

    refreshed = await db.execute(select(ResumeDrafts).where(ResumeDrafts.id == draft_id))
    draft = refreshed.scalar_one()
    draft.answers_json = json.dumps(answers, ensure_ascii=False)
    draft.resume_json = json.dumps(result["resume"], ensure_ascii=False)
    draft.detected_language = result.get("language", "en")
    draft.status = "ready"
    draft.pending_questions_json = None
    draft.selected_layout = selected_layout
    draft.available_layouts = json.dumps(list(resolve_layouts(draft)))
    await db.commit()
    return _draft_payload(draft)


@router.post("/draft")
async def get_draft(body: DraftTokenRequest, db: AsyncSession = Depends(get_db)):
    draft = await get_owned_draft(db, body.draft_id, body.access_token)
    if draft is None:
        raise HTTPException(status_code=404, detail="Draft not found")
    if is_expired(draft):
        await cleanup_expired(db)
        raise HTTPException(status_code=410, detail="This draft has expired")
    return _draft_payload(draft)


@router.put("/draft")
async def update_draft(body: UpdateDraftRequest, db: AsyncSession = Depends(get_db)):
    draft = await _for_draft(db, body)
    try:
        if body.resume is not None:
            draft.resume_json = json.dumps(validate_resume_doc(body.resume), ensure_ascii=False)
            draft.status = "ready"
        if body.contact is not None:
            draft.contact_json = json.dumps(validate_contact(body.contact), ensure_ascii=False)
        if body.selected_layout is not None:
            draft.selected_layout = None if body.selected_layout == "all" else body.selected_layout
            draft.available_layouts = json.dumps(list(resolve_layouts(draft)))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    await db.commit()
    return _draft_payload(draft)


@router.post("/draft/delete")
async def delete_draft(body: DraftTokenRequest, db: AsyncSession = Depends(get_db)):
    draft = await get_owned_draft(db, body.draft_id, body.access_token)
    if draft is None:
        raise HTTPException(status_code=404, detail="Draft not found")
    draft_id = draft.id
    from models.resume_orders import ResumeOrders
    from sqlalchemy import delete as sql_delete

    await db.execute(sql_delete(ResumeOrders).where(ResumeOrders.draft_id == draft_id))
    await db.execute(sql_delete(ResumeDrafts).where(ResumeDrafts.id == draft_id))
    await db.commit()
    return {"deleted": True}


@router.post("/checkout")
async def create_checkout(body: CheckoutRequest, request: Request, db: AsyncSession = Depends(get_db)):
    draft = await _for_draft(db, body)
    if draft.paid:
        return {"already_paid": True}
    host = request.headers.get("App-Host") or request.headers.get("origin") or ""
    draft_id = draft.id
    try:
        session = await resume_payment.create_checkout(db, draft, host)
    except resume_payment.PaymentUnavailableError:
        raise HTTPException(
            status_code=503,
            detail="Test payments are not configured for this app yet. Enable Stripe test payments in Atoms Cloud → Payments → Test, then try again.",
        )
    except Exception:
        logger.warning("Checkout creation failed for draft %s", draft_id)
        raise HTTPException(status_code=502, detail="Could not start checkout. Please try again.")
    return {"session_id": session["session_id"], "url": session["url"], "already_paid": False}


@router.post("/verify")
async def verify_payment(body: VerifyRequest, db: AsyncSession = Depends(get_db)):
    draft = await _for_draft(db, body)
    if draft.paid:
        return {"status": "paid", "entitlement": True, "payment_status": "paid"}
    try:
        result = await resume_payment.verify_checkout(db, draft, body.session_id)
    except resume_payment.PaymentUnavailableError:
        raise HTTPException(status_code=503, detail="Payment verification is not available right now.")
    except Exception:
        logger.warning("Payment verification failed for draft %s", draft.id)
        return {"status": "pending", "entitlement": False, "payment_status": "unknown"}
    return result


class DemoAccess(DraftTokenRequest):
    browser: str = Field(min_length=16, max_length=256)


class DemoExport(ExportRequest):
    browser: str = Field(min_length=16, max_length=256)
    export_id: UUID


@router.post('/demo/session')
async def demo_session(db: AsyncSession = Depends(get_db)):
    token = new_access_token()
    db.add(ResumeRateLimits(bucket_key=hash_token(token), action='demo-browser'))
    await db.commit()
    return {'browser': token}


async def demo_access(db, body, lock=False):
    draft = await _for_draft(db, body)
    if draft.status != 'ready' or not draft.resume_json:
        raise HTTPException(409, 'Finish generating your résumé first.')
    key = hash_token(body.browser)
    query = select(ResumeRateLimits).where(ResumeRateLimits.bucket_key == key,
                                           ResumeRateLimits.action == 'demo-browser')
    session = await db.scalar(query.with_for_update() if lock else query)
    marker = await db.scalar(select(ResumeRateLimits.id).where(
        ResumeRateLimits.bucket_key == draft.access_token_hash, ResumeRateLimits.action == 'demo-draft'))
    if not session or not marker:
        raise HTTPException(403, 'Demo authorization unavailable. Generate a new résumé in the demo.')
    used = await db.scalar(select(func.count(ResumeRateLimits.id)).where(
        ResumeRateLimits.bucket_key == key, ResumeRateLimits.action.like('demo-pdf:%')))
    return draft, key, max(0, 10 - used)


@router.post('/demo/allowance')
async def demo_allowance(body: DemoAccess, db: AsyncSession = Depends(get_db)):
    _, _, remaining = await demo_access(db, body)
    return {'remaining': remaining}


@router.post('/demo/export')
async def demo_export(body: DemoExport, db: AsyncSession = Depends(get_db)):
    draft, key, remaining = await demo_access(db, body, lock=True)
    action = 'demo-pdf:' + str(body.export_id)
    if not remaining:
        raise HTTPException(429, 'All 10 free downloads have been used in this browser.')
    if await db.scalar(select(ResumeRateLimits.id).where(ResumeRateLimits.bucket_key == key, ResumeRateLimits.action == action)):
        raise HTTPException(409, 'This export was already completed.')
    response = _pdf_response(draft, body)
    db.add(ResumeRateLimits(bucket_key=key, action=action))
    await db.commit()
    response.headers['X-Free-Remaining'] = str(remaining - 1)
    return response


@router.post("/export")
async def export_pdf(body: ExportRequest, db: AsyncSession = Depends(get_db)):
    draft = await _for_draft(db, body)
    if not draft.paid:
        raise HTTPException(status_code=402, detail="Payment is required to download the PDF")
    return _pdf_response(draft, body)


def _pdf_response(draft: ResumeDrafts, body: ExportRequest):
    layouts = resolve_layouts(draft)
    if body.layout not in layouts:
        raise HTTPException(status_code=422, detail="This layout is not available for this draft")
    resume = parse_json_field(draft.resume_json, None)
    if not resume:
        raise HTTPException(status_code=409, detail="No résumé content to export yet")
    contact = parse_json_field(draft.contact_json, {})
    try:
        pdf_bytes = render_pdf(resume, contact, body.layout)
    except PdfOverflowError:
        raise HTTPException(
            status_code=422,
            detail="Your résumé is a little too long for one page. Shorten a few bullets or sections, then try again.",
        )
    except Exception:
        logger.exception("PDF rendering failed for draft %s", draft.id)
        raise HTTPException(status_code=500, detail="Could not create the PDF. You have not been charged again — please retry.")

    name = (resume.get("name") or "resume").strip()
    safe_name = "".join(ch for ch in name if ch.isalnum() or ch in (" ", "-", "_")).strip().replace(" ", "-") or "resume"
    filename = f"{safe_name.encode('ascii', 'ignore').decode() or 'draft'}-resume-{body.layout}.pdf"
    return StreamingResponse(
        iter([pdf_bytes]),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Length": str(len(pdf_bytes)),
            "Cache-Control": "no-store",
        },
    )
