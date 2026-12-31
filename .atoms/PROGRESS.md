---
last_updated: 2026-12-24T00:50:00Z
---

# Requirements & Progress

## Requirements Overview

AI résumé builder (Draftline): notes -> optional layout -> follow-up questions only if needed -> editable preview (free) -> Download PDF -> one-time test payment -> real one-page PDF. Account-free, browser-session-scoped private drafts. Six verbatim sample biography cards, three real layouts. Test payments only; no public publishing.

## User Stories

- As a visitor, I paste rough notes and get either a résumé draft or up to three targeted questions.
- As a visitor, I choose a layout or compare all three without losing my notes.
- As a visitor, I edit text/bullets inline, refresh or return from canceled checkout, and keep my draft.
- As a visitor, I pay once (test) to unlock PDF download for this draft and re-download after edits.

## Task Breakdown
| ID | Task | Assignee | Status | Deps |
|----|------|----------|--------|------|
| 1 | FuncSea template + resources + schema (drafts/orders/rate limits) | Alex | done | - |
| 2 | Backend: AI drafting, draft access, PDF export, Stripe checkout/verify | Alex | done | 1 |
| 3 | Frontend: homepage hero, layout selector, six-card live gallery, sample dialog | Alex | done | 2 |
| 4 | Frontend: studio questions step, inline editor, checkout, export | Alex | done | 2 |
| 5 | Lint/type-check/build validation | Alex | done | 3,4 |
| 6 | Preview + UI verification (homepage render grade 5) | Alex | done | 5 |
| 7 | Live Stripe test checkout | Alex | blocked | runtime STRIPE_SECRET_KEY is empty |
| 8 | V1 builder, projects, validated revisions via deepseek-v4-pro, sandbox and demos | Alex | done | Preview only; server-local storage |
| 9 | V1 local correctness, build and rendering checks | Alex | done | Local reading fixture and homepage passed |
| 10 | Authenticated acceptance and environment evidence | Alex | blocked | Single database, no verified disposable environment |
| 11 | 区分编辑模式、生成请求与模型拒绝原因 | Alex | done | 保留已有版本与数据 |
| 12 | 编辑模式回归、构建和页面检查 | Alex | done | 一次性提交、拒绝提示、数据回归、构建及首页通过；登录后流程未实测 |
| 13 | Build my app 分阶段脱敏日志与错误定位 | Alex | done | 生产日志不可见，线上根因未确认 |
| 14 | AI 连通性、存储异常及构建回归 | Alex | done | 开发环境真实 AI 生成版本 1；临时库权限异常及模拟 AI 超时分别返回 STORE_ACCESS、AI；构建通过 |
| 15 | 授权新增两表、切换托管存储、支持 AI 生成小游戏和实际定义查看 | Alex | done | 未发布，未写线上测试记录 |
| 16 | 本地数据库、生成与游戏回归、构建及渲染 | Alex | done | 真实模型生成贪吃蛇，速度 3→7、内存库最高分保留；构建和首页通过，未验证线上读写与登录后交互 |
| 17 | V2 real source bundles via deepseek-v4-pro, validated revisions, scoped records and Code | Alex | done | Preserved shell and public demos |
| 18 | V2 source, data and build regression | Alex | done | Real-model puzzle r1, kiln log r1/r2, local CRUD, rejection, build and home passed |
| 19 | V2 untrusted runtime and evaluator acceptance | Alex | blocked | No verified credential-free execution environment with enforced egress denial |
| 20 | 已保存源码的离线虚拟机预览、键盘与触控、项目数据桥 | Alex | done | 独立 iframe 内 QuickJS |
| 21 | 虚拟机能力、构建、离线交互检查 | Alex | done | 模拟 DOM 样例通过，私有游戏及实际浏览器隔离未验证 |
| 22 | V3 exact suggestions, tabs, persisted plan and source events via deepseek-v4-pro, free demo PDF quota | Alex | done | Preview only; shell and sandbox retained |
| 23 | V3 isolated plan, revision, PDF, runtime and UI checks | Alex | done | Prompt handlers, homepage, kiln log edit/reopen/rejection, PDF 10→9 and cap, build and VM fixture passed; authenticated browser flows, tab state and cross-tab downloads unverified |

| 24 | V4 explicit planning outcomes, contextual answers and isolated startup before promotion via deepseek-v4-pro | Alex | done | Existing UI and scoped storage retained |
| 25 | V4 isolated model, persistence, failure, runtime and UI checks | Alex | done | Seed lot r1/r2, clarification, style, blocking, invalid JS, reopen, build, VM fixture and homepage passed. Startup callback simulated; signed-in browser execution not verified. Preview only. |

| 26 | V5 per-card free exports, pinned shared-source ZIPs and private project bridge | Alex | done | Trusted sources only; generated code remains in VM |
| 27 | V5 ZIP, scoped draft, PDF, build and UI checks | Alex | done | Four isolated imports, 24 PDFs, scoped reopen, synthetic owner denial, three simulated DOM mounts, runtime, build and homepage passed. Real signed-in and touch browser flows unverified. Preview only. |

| 28 | V6 Code-only nested file navigator, viewer and workspace state | Alex | done | Real revision paths only |
| 29 | V6 deep fixture and starter checks, build and visual review | Alex | done | Simulated DOM nested fixture and all 3 flat ZIPs passed, build passed. Preview showed homepage only; signed-in inspection unavailable. No publish. |

| 30 | 后端任务级沙箱 V1 能力核对与阻塞报告 | Alex | done | 已核对现有路由、官方随附文档、FuncSea 状态和能力清单 |
| 31 | 任务级沙箱迁移与远端验收 | Alex | blocked | 缺少部署后端可调用且可验证的独立 runner；按指令不改运行路径、不发布 |

| 32 | Dedicated sandbox per generated app: capability and flow review | Alex | done | New per-app report supersedes per-run scope |
| 33 | Provisioning, deployment and A/B acceptance | Alex | blocked | No authorized dedicated runtime lifecycle API verified; awaiting owner decision |

| 34 | Builder defects: controlled forms, repair feedback, genuine React, revision export and restore, CI | Alex | blocked | Product work and workflow implemented; read-only Git index blocks lock tracking |
| 35 | Chromium regression, temporary HTTP database tests, build, model and acceptance report | Alex | done | Local deterministic and model suites, build and homepage passed; hosted sign-in and remote CI not verified; see app/docs/builder-v2-acceptance.md |

| 36 | V3-01–06 reproduce on 9da2086, then fix source comparison, intent, restore, mount and context | Alex | done | All six reproduced before product changes |
| 37 | V3 deterministic browser/HTTP and model payload tests, V2 suite, type/lint/build and report | Alex | done | All six local regressions and V2 passed; homepage visually checked; app/docs/builder-v3-acceptance.md |

| 38 | V4-01–05 regression fixes, deterministic browser/HTTP tests, V4-06 Runner prerequisite audit and acceptance report | Alex | done | All five local fixes pass full V3/V2 suite; V4-06 Blocked (no authorized external Runner/KVM); see app/docs/builder-v4-acceptance.md |
| 39 | V5 co-deployed app sandbox: Wasmtime 49.0.0, hosted probe, QuickJS-to-Wasm Runner, sandbox bundle/actions/activation/fencing, frontend bridge, tests | Alex | done | Hosted Preview probe 4/4 Pass; V5 local contract + Chromium Preview suite and legacy V3/V4 suite pass; hosted end-to-end sandbox Not verified (non-disposable DB/live model); see app/docs/builder-v5-acceptance.md |
| 40 | V6 single App sandbox slot, V6-B01–B10 hardening, homepage carousel + prompt shortcuts, README + acceptance report | Alex | done | Local V6/V5/V2–V4 suites, homepage Chromium check, tsc/lint/build pass; peak_active_stores=1 local; hosted global limit/topology Not verified/Blocked; no publish; see app/docs/builder-v6-acceptance.md |
| 41 | V7 restore + enhance mouse-wheel carousel (UI01) and close runtime findings R01–R08 with regressions, README + acceptance report | Alex | done | Real-wheel old-vs-new comparison matches f43996f motion (0.91/4°/22px) + unique 1.12× focus; V7 suite R01–R05/R08, lease-check R06/R07, V5/V6/legacy suites, tsc/lint/build pass; peak_active_stores=1 local; hosted e2e/CI/publication Not verified/Blocked; see app/docs/builder-v7-acceptance.md |

## Progress Log

- V7 round: restored f43996f lift/tilt/depth carousel motion (translateY 22px, rotate 4°, depth scale 0.91) on the inner card plus a smoothly interpolated unique 1.12× center focus, spotlight/featured ring, unscaled slot geometry, focus-aware keyboard centering; runtime slot now has an exclusive transition lock (R01), admission-before-identity invoke (R02), durable lease epoch revoked on close/switch/probe/expiry with commit-time slot fence (R03), required workspace session before drain for generate/restore (R04), one execution gate for open/actions/probes/restores (R05), authenticated closeRuntime (R06), Preview lease state machine with retry/expired/deduped reopen/late-lease release (R07), exact V5 policy digest fixture (R08). Verified: home-check real wheel + old-vs-new compare, lease-check, test_builder_v7 (live_stores 0 / peak 1), v6 (live 0 / peak 1), v5, legacy http, tsc/lint/build. Not published; hosted e2e and remote CI not verified; see app/docs/builder-v7-acceptance.md.
- V5 app sandbox round: added `wasmtime==49.0.0` to backend requirements/constraints, pinned `artifacts/quickjs-0.32.0.wasm` (sha256 105c3bed…), implemented `services/builder_runner.py` (fresh Store per call, fuel/epoch deadline/memory limits, bounded JSON ABI, concurrency slots), `AppSandboxBundle`/sandbox version contract, `POST /{pid}/actions` with probe-gated activation and generation fencing, Preview `appApi.call` bridge and sandbox export; temporary `/diagnostics/wasm` probe passed 4/4 on the hosted Preview backend and was removed. Tests: `python test_builder_v5.py` (contract + Chromium Preview), `python test_builder_http.py` (V3/V4 legacy), tsc/lint/build pass; see app/docs/builder-v5-acceptance.md. Not published.

- V6 example round: "Try an example" now loads one of 10 complete fictional sample notes (new `lib/resume/examples.ts` catalog) into the main textarea; per-session shuffled queue in sessionStorage (IDs + position only) shows all 10 once, reshuffles without repeating the previous last ID; replacing personal/edited text asks for confirmation (cancel keeps notes and does not consume an example); loads only fill the textarea (no AI, checkout, layout change or draft change) and announce the loaded example to assistive tech. Verified in Preview: 10 unique loads + 11th differs, queue persists across reload, cancel/confirm paths; AI generation from the student and two professional examples produced complete single-page drafts. Type-check, lint, build passed. Not published.
- Scroll-showcase round: hero now layers the local dusk harbor photo (`public/assets/midnight-harbour.jpg`) with a 9s ±3% horizontal pan, overscan, pause button, offscreen/tab-hidden pause, static fallback on narrow screens and reduced motion; grid removed from the hero. Desktop gallery is a sticky horizontal stage driven by page scroll (per-card tilt/rise/scale, dots, prev/next, focus reveal), with static grid fallback on narrow/short/reduced-motion. Preview dialog settles the sheet from 96% to 100% over the first 130px of scroll and pins the Close button. Type-check, lint, build passed; visual check flagged faint harbor and stage balance, both adjusted (second check not run per budget). Stopped in Preview; not published.
- Midnight Aurora round: homepage hero deep-navy with animated cyan/violet glow layers, faint grid, fade into warm off-white gallery (static fallback on narrow screens / reduced motion); gallery renders six full one-page sample sheets (Classic, Modern, Editorial) with verbatim biography content and portraits; hover/focus/tap overlay exposes only Preview + Select; Preview dialog shows full sheet, portrait, credits, disclaimer; Select sets one layout, focuses the notes input without clearing it, shows removable "Use {name}'s layout" tag. Type-check, lint, production build passed; UI check passed.
- Publish: no Publish/Update control is available to the agent; live https://jinqiu.pub.atoms.world/ still serves the previous build (portraits 404). Owner must open Publish, confirm the address, wait for the security scan, click Update, then verify the live site.

- Gallery simplified: cards show only the résumé thumbnail (with portrait); hover/focus/tap reveals Preview + Select on the thumbnail; Preview opens full-page read-only view with credits/disclaimer; Select scrolls to notes input, focuses it, and shows a removable "Use {name}'s layout" tag.
- Six portrait JPEGs downloaded from Wikimedia Commons, cropped (Zuckerberg face, Obama face/shoulders above lectern) and saved under `app/frontend/public/assets/portraits/`.

- Template initialized (full), FuncSea resources READY, tables created; generated entity routers removed for privacy.
- Backend résumé API + services compiled; frontend type-check, lint, and production build passed.
- Live AI verified: substantial notes -> resume draft; sparse notes -> 3 follow-up questions -> answers -> resume. Wrong token 404, unpaid export 402.
- PDF renderer verified for Classic/Modern/Editorial, CJK font coverage, and overflow detection.
- Checkout/verify return 503 because runtime `STRIPE_SECRET_KEY` is empty (test key not configured for this app). Code path is complete; enable Stripe test payments to unblock.
