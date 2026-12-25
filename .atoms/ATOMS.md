---
last_updated: 2026-12-24T00:50:00Z
status: active
---

# Project Context

## Project Overview

Draftline — an account-free AI résumé builder: paste notes, optionally pick Classic/Modern/Editorial, answer up to 3 follow-up questions if notes are thin, edit live inline, pay once (test) to download a one-page selectable-text PDF. Six verbatim public-figure sample cards rendered live from the real layouts.

## Key Decisions
| Date | Decision | By | Rationale |
|------|----------|-----|-----------|
| 2026-12-24 | Private drafts use browser-held opaque token (hash stored) | Alex | Account-free MVP; draft ID/URL alone must not grant access |
| 2026-12-24 | Removed MCP-generated public entity routers | Alex | They exposed unscoped draft CRUD |
| 2026-12-24 | Non-streaming AI with JSON validation + one repair retry | Alex | Structured résumé draft; no invented facts |
| 2026-12-24 | PyMuPDF HTML box, A4 single page, overflow detection | Alex | Real selectable-text PDF with CJK fallback |
| 2026-12-24 | Price from `RESUME_PRICE_CENTS`/`RESUME_CURRENCY` (default $5 USD) | Alex | No invented price; shown before checkout |
| 2026-12-24 | Stripe checkout blocked until test key configured | Alex | Runtime `STRIPE_SECRET_KEY` is empty |

## Constraints

- V1: Preview only; no live schema changes, credentials, publication or payment activation. Use separate server-local Preview storage until environment boundaries are confirmed.

- Test payments only; no public publish, no live merchant, no subscriptions.
- Do not put résumé content, contact info, or payment secrets in URLs, analytics, or logs.
- Preview/editing free; PDF export paid once per draft.
- Keep sample copyright-safe and unofficial/not endorsed.
