---
last_updated: 2026-12-24T00:40:00Z
---

# Architecture Design

## System Overview

V2 更新：已保存三文件源码通过无同源权限的 iframe 内 QuickJS/WASM 执行。固定宿主按白名单提供 DOM、输入、计时器和项目记录消息；无网络 API、模块加载器或编辑器凭证；CSP 默认拒绝。代码页显示相同版本。浏览器端隔离与私有项目实际体验未独立验证。

V1：项目和数据通过 db_manager.session 使用已授权的 builder_projects、builder_records，按用户和项目过滤，写入时锁定项目行。模型请求在事务外执行。工具与小游戏均用严格定义和固定沙箱渲染器，游戏最高分按项目保存。

Draftline is an anonymous, account-free AI résumé builder on Atoms Cloud (FuncSea). A visitor pastes rough notes, optionally picks one of three layouts (Classic, Modern, Editorial), answers up to three follow-up questions if the notes are thin, edits the live preview inline, pays once for the draft, and downloads a one-page PDF.

Draft access is scoped to the originating browser session: the backend issues a random access token once at draft creation; only its SHA-256 hash is stored. Every draft/checkout/verify/export call must present the matching token. Draft IDs alone grant nothing.

- V5: Pinned built-in ZIPs unpack in memory into an owner-scoped revision. The client verifies all files before mounting an opaque sandbox with a narrow message channel. Only the pinned résumé starter uses the hosted project draft bridge. Generated code stays in QuickJS. Ready demo cards call unlimited layout-specific exports; no browser quota or payment path.

## Tech Stack

- Frontend: Vite + React 18 + TypeScript + Tailwind + shadcn/ui; `@metagptx/web-sdk` (`client.apiCall.invoke`) for all backend calls. Fonts: Fraunces + Public Sans (Google Fonts).
- Backend: FastAPI (FuncSea template) under `app/backend`, SQLAlchemy 2.0 async, PostgreSQL via FuncSea.
- AI: `AIHubService.gentxt` (non-streaming, model from `RESUME_AI_MODEL`, default `deepseek-v4-pro`) with strict JSON validation + one repair retry.
- PDF: PyMuPDF `insert_htmlbox` on a single A4 page with embedded Liberation Serif/Sans + WenQuanYi (CJK fallback), selectable text, overflow detection.
- Payments: Stripe hosted Checkout (one-time, `mode=payment`), server-derived amount/currency, verification by session->order->draft metadata + amount + currency + key mode; optional webhook.

## Module Design

- V4: HTML markup comparison preserves inline whitespace while dropping formatting-only block indentation. Framework intent is explicit and conservative; clarifications retain a server-owned ordered chain and repair report; revision ancestry uses structured lineage metadata when present. React startup verifies ancestor visibility and painted output in a laid-out offscreen probe. Per-app backend Runner (V4-06) remains deferred/blocked pending authorized external infrastructure.

- V3: Plan and generation resolve framework intent and clarification reports server-side. Parent revisions derive active requirements separately from visible history. Restore interrupts expired jobs under lock. React readiness requires output in the restricted root within three seconds. HTML and CSS use parsed comparisons alongside the JS AST.

- Generated projects: immutable author files plus framework and digest of the deterministic VM artifact. Trusted esbuild bundles a pinned React reconciler as QuickJS guest data; no new frame privileges. History keys bind owner-loaded project, revision and digest. Restore appends and leaves business rows intact. Exports package the restricted launcher with empty memory storage. Test-only loopback API uses disposable SQLite, never shared tables.

- V4: Ready/clarification/blocked decisions use project-local context; validation stages a bundle outside active versions. The trusted browser checks isolated startup without a write bridge and reports the result to the owner/job/revision-scoped promotion endpoint. This acknowledgment is not remote attestation or a feature test.
- V3: Owner-scoped plan and generation jobs persist public events and changed filenames in project history. Preview remains mounted during read-only Code viewing; VM readiness triggers the loaded event. Draftline demo builds and browser grants use distinct ledger actions; successful PDF renders consume a browser grant under a row lock, separate from paid checkout.
| Module | Responsibility | Key Files |
|--------|---------------|-----------|
| Résumé API | Config, build, answer, draft get/update/delete, checkout, verify, export | `app/backend/routers/resume.py`, `routers/resume_webhook.py` |
| AI drafting | Prompt, JSON extraction/validation, repair, questions/resume decision | `app/backend/services/resume_ai.py` |
| PDF renderer | Three-layout HTML templates, A4 single page, overflow check | `app/backend/services/resume_pdf.py` |
| Payments | Checkout session, verification, entitlement update | `app/backend/services/resume_payment.py` |
| Shared helpers | Token hashing, access checks, rate limit, TTL cleanup, pricing | `app/backend/services/resume_common.py`, `schemas/resume.py` |
| Frontend home | Hero notes sheet, layout pills, live sample gallery + preview dialog | `app/frontend/src/pages/Index.tsx`, `components/resume/*` |
| Frontend studio | Questions step, inline editor, contact, save state, checkout, PDF export | `app/frontend/src/pages/ResumeStudio.tsx` |
| Data layer | Types, API client, verbatim sample content, local token storage | `app/frontend/src/lib/resume/*` |

## Data Model

- `resume_drafts`: id, access_token_hash, notes, answers_json, resume_json, contact_json, selected_layout, available_layouts, detected_language, pending_questions_json, status, paid, paid_at, expires_at.
- `resume_orders`: id, draft_id, stripe_session_id, amount_cents, currency, status, environment, paid_at.
- `resume_rate_limits`: id, bucket_key (hash of IP+UA+action), action, created_at.
- Generated public entity routers (`routers/resume_*.py`) were removed so drafts are never exposed via unscoped CRUD.

## Tech Decisions
| Decision | Choice | Rationale |
|----------|--------|-----------|
| Draft privacy | Browser-held opaque token + hash in DB | Account-free MVP; IDs/URLs never grant access |
| Draft expiry | `RESUME_DRAFT_TTL_HOURS` (default 24h), lazy cleanup on build + expired access returns 410 | Configurable, no scheduler; payable checkout never outlives draft |
| AI structured output | Non-streaming, validate schema, one repair retry, 503 with notes preserved | Requirement: never invent facts, clear retryable errors |
| Layout variants | One draft rendered in 1 or 3 layouts client-side; model called once | "Same draft and wording in all three" |
| PDF | PyMuPDF HTML box, scale_low=1 then 0.9; reject if still overflowing | Real selectable-text one-page PDF, no screenshots |
| Payment entitlement | `paid` on draft set only after Stripe-verified session matches draft/order/amount/currency/mode | Return URL alone cannot unlock |
| Pricing | `RESUME_PRICE_CENTS` (default 500), `RESUME_CURRENCY` (default usd), shown before checkout | No invented price; configurable |

## V5 App Sandbox

| Piece | Role | Location |
| --- | --- | --- |
| Pinned interpreter | QuickJS-to-Wasm 0.32.0 artifact + sha256 | `app/backend/artifacts/quickjs-0.32.0.wasm`, `interpreter.json` |
| Runner | Fresh Wasmtime Store per call, fuel/epoch/memory/concurrency limits, bounded JSON ABI | `app/backend/services/builder_runner.py` |
| Sandbox contract | `AppSandboxBundle` (index.html, styles.css, app.js, server.js, manifest.json), sandbox artifact/digest | `app/backend/services/builder_rules.py`, `builder_versions.py` |
| Actions | Owner-checked `POST /api/v1/builder/{pid}/actions`, probe-gated promotion, generation-fenced record apply | `app/backend/routers/builder.py` |
| Preview bridge | `appApi.call` over MessagePort; `server.js` stripped from browser payload; sandbox export | `app/frontend/scripts/{guest,isolated}.mjs`, `src/pages/OfflineFrame.tsx`, `exportRevision.ts` |
| Tests | Local contract + Chromium Preview suite; legacy V3/V4 suite | `app/backend/test_builder_v5.py`, `test_builder_http.py`, `app/frontend/scripts/sandbox-http.mjs` |

Decision: new **Build my app** projects are `execution: "app-sandbox"`; legacy projects and starters keep the three-file browser runtime. The trusted host process is shared; this is an application-level runtime boundary, not OS isolation.

## V6 Single App Sandbox Slot

| Piece | Role | Location |
| --- | --- | --- |
| Single runtime slot | Global `empty → opening → active → draining → empty`; lease-bound Store; explicit dispose/recover; counters via admin-only `/diagnostics/runtime` | `app/backend/services/builder_runner.py` |
| Lifecycle API | Owner/session/lease-bound `runtime/open|renew|close`; idle expiry via ticker thread; `503 busy` for another session | `app/backend/routers/builder.py` |
| Commit safety | 2xx-only commit; CAS on project row as first write; record-set generation; capacity check; recovery delete/row | `app/backend/routers/builder.py` |
| Rollout & profiles | Server-only `BUILDER_SANDBOX_ROLLOUT` (off for prod and `WEB_CONCURRENCY>1`); per-revision stored profile + historical `V5_PROFILE`; environment binding enforced | `builder_runner.py`, `builder_versions.py`, `routers/builder.py` |
| Frontend lease | Workspace session id; open/renew/close; `callAction(..., revision, generation)`; UI readiness required for sandbox startup | `app/frontend/src/pages/{Workspace,builderApi,OfflineFrame}.tsx/ts` |
| Homepage | Order Résumé → Calculator → Snake; center-nearest inner-card emphasis; prompt shortcut order | `BuilderHome.tsx`, `builder.css`, `scripts/home-check.mjs` |
| Tests | V6 lifecycle + B01–B10 contract, V5 contract, legacy suite, homepage Chromium check, CI updated | `test_builder_v6.py`, `test_builder_v5.py`, `test_builder_http.py`, `.github/workflows/builder.yml` |

## V7 Carousel Motion and Runtime Lease Hardening

| Piece | Role | Location |
| --- | --- | --- |
| Carousel motion | f43996f lift/tilt/depth + unique 1.12× focus taper, spotlight/featured ring, separate rail translate, unscaled slot geometry, focus-centered keyboard | `app/frontend/src/pages/{BuilderHome.tsx,builder.css}` |
| Lifecycle ownership | `_transition` lock held across drain → opening → construct → publish/dispose; construct failure disposes before empty; `after_construct` hook | `app/backend/services/builder_runner.py` |
| Admission + identity | `invoke` acquires `_action` first, then checks owner/environment/session/app/revision/digest/lease/epoch and captures guest | `app/backend/services/builder_runner.py` |
| Lease epoch fence | Slot `epoch` bumped per disposal/new lease; project `runtime.lease`/`lease_epoch` persisted on open, revoked on switch/close/probe, re-checked with CAS inside commit tx | `builder_runner.py`, `routers/builder.py` |
| Session + execution gate | Sandbox generate/restore require workspace session before drain; one gate (`sandbox_execution_enabled`) for open/actions/probes/restores; close/export/history stay available | `routers/builder.py` |
| Preview lease UX | `opening/busy/expired/active` state machine, deduped retry, latest-generation heartbeat, authenticated close, late-lease release, `leaseRef` in OfflineFrame | `Workspace.tsx`, `ToolFrame.tsx`, `OfflineFrame.tsx`, `builderApi.ts` |
| V5 digest | Exact historical `V5_POLICY` (max_concurrency=4, queue_timeout_s=1.0, no mount); real V5 fixture digest verified; execution blocked until verified rebuild | `builder_runner.py` |
| Tests | `test_builder_v7.py` (R01–R05, R08), `scripts/lease-check.mjs` (R06/R07), extended `scripts/home-check.mjs` (wheel + old vs new), CI updated | `app/backend`, `app/frontend/scripts`, `.github/workflows/builder.yml` |

## File Tree Plan

- `app/backend/schemas/resume.py`, `services/resume_{common,ai,pdf,payment}.py`, `routers/resume.py`, `routers/resume_webhook.py`
- `app/frontend/src/lib/resume/{types,samples,api,store}.ts`
- `app/frontend/src/components/resume/{SiteHeader,ResumeSheet,SamplePreviewDialog}.tsx`
- `app/frontend/src/pages/{Index,ResumeStudio}.tsx`
- `DESIGN.md`

## Implementation Guide

- Frontend calls only `client.apiCall.invoke` with `/api/v1/resume/*`.
- `PUT /api/v1/resume/draft` accepts `selected_layout: classic|modern|editorial|all` (`all` clears selection).
- `POST /api/v1/resume/export` requires `paid=true` and returns `application/pdf`; `PdfOverflowError` -> 422 with shorten guidance.
- Rate limiting on `POST /build` (default 10 per 10 min per IP+UA hash).
- Env: `APP_AI_BASE_URL`/`APP_AI_KEY` (platform), `STRIPE_SECRET_KEY` (platform), optional `RESUME_AI_MODEL`, `RESUME_PRICE_CENTS`, `RESUME_CURRENCY`, `RESUME_DRAFT_TTL_HOURS`, `RESUME_RATE_LIMIT_COUNT`, `RESUME_RATE_LIMIT_WINDOW_MINUTES`, `STRIPE_WEBHOOK_SECRET`.
