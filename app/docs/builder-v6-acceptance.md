# Builder V6 acceptance: single App sandbox slot, V5 hardening, homepage fixes

## Scope and baseline

V6 is implemented on top of the V5 co-deployed backend Runner (baseline commit
`f43996f`). Working-tree changes are uncommitted; no publish, production setting
change, dependency on KVM/Kata, or live-data migration was done.

- `app/backend/services/builder_runner.py`: one global runtime slot
  `empty -> opening -> active -> draining -> empty`, lease-bound Store opening,
  a single Engine epoch ticker with per-invocation deadlines, explicit
  `dispose()` + `recover()`, counters (`live_stores`, `peak_active_stores`,
  `stores_created`, `stores_disposed`, `teardown_ok`, `teardown_failed`,
  `rejected_busy`, `rejected_stale`, `idle_expired`, `probes`, `trap_reopens`),
  per-revision runtime profile `runtime_profile()` / historical `V5_PROFILE`.
- `app/backend/routers/builder.py`: server-only rollout flag
  `BUILDER_SANDBOX_ROLLOUT` (off by default, off for `ENVIRONMENT=prod` and
  `WEB_CONCURRENCY>1`), environment/owner/App binding checks, authenticated
  `runtime/open|renew|close`, lease-bound `POST /{pid}/actions`, CAS-on-project-
  row commit fence, 2xx-only commit, capacity validation, owner recovery delete,
  admin-only `GET /diagnostics/runtime` telemetry.
- `app/frontend/src/pages/Workspace.tsx`, `builderApi.ts`, `OfflineFrame.tsx`,
  `ToolFrame.tsx`: workspace session id, open/renew/close lease lifecycle,
  `callAction(id, action, input, revision, generation)`; workspace open is
  per-sandbox-revision; Startup UI readiness is now required for sandbox
  candidates (`started:true` without a valid server probe is still rejected).
- `app/frontend/src/pages/BuilderHome.tsx`, `builder.css`: showcase and prompt
  shortcut order **Résumé Builder -> Calculator -> Snake**, center-nearest card
  emphasis (`scale(1.12)` on the inner `.card`, equal-width `.slot` shell),
  endpoint clamping to the actually scrollable range, stacked fallback for
  narrow/short/reduced-motion.

## Environment and topology

- Tested source: baseline `f43996f8f204bb28ae055d5301c986a6e1a5eda7` plus the
  uncommitted V6 working tree.
- Backend Python: CPython 3.10.18, Linux x86_64, glibc 2.35; Wasmtime `49.0.0`
  (`wasmtime-49.0.0-py3-none-manylinux1_x86_64.whl`), pinned QuickJS Wasm
  SHA-256 `105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232`.
- Node 22.23.4, pnpm 10.33.2, Playwright Chromium.
- Observed development backend topology (`ps aux`): one
  `uvicorn main:app --host 0.0.0.0 --port 8000 --reload` process with one
  worker, and one Vite dev server. The single-slot design relies on this
  single-process, single-worker topology. Multi-worker/multi-replica
  coexistence cannot be enforced by an in-process slot, so the rollout flag is
  forced off when `WEB_CONCURRENCY>1`. Confirmation that the hosted platform
  never overlaps owners during restarts/deploys was **not** verified, so the
  global limit on the hosted deployment is **Not verified / Blocked**.

## Commands run (all local, disposable SQLite, loopback ASGI)

```bash
cd app/backend
python test_builder_v6.py     # V6 lifecycle + V5 hardening suite
python test_builder_v5.py     # V5 sandbox contract + Preview Chromium fixture
python test_builder_http.py   # legacy V2-V4 regression suite
cd ../frontend
pnpm exec tsc -p tsconfig.app.json --noEmit && pnpm run lint && pnpm run build
node scripts/runner-check.mjs && node scripts/code-pane-check.mjs && node scripts/react-proof.mjs
tmp=$(mktemp -d) && node scripts/home-check.mjs "$tmp"
```

Observed V6 suite telemetry at the end of `test_builder_v6.py`:
`live_stores=1` (one lease intentionally left open at the end of the run),
`peak_active_stores=1`, `stores_created=32`, `stores_disposed=31`,
`teardown_ok=31`, `teardown_failed=1` (the deliberately simulated disposal
failure). The peak never exceeded **1** across the suite.

## Section 3 regression results

| Case | Status | Command / environment | Observed result |
| --- | --- | --- | --- |
| A -> B -> reopen A | Pass (local) | `python test_builder_v6.py` Case1, local single process | `live_stores` 1(A) -> 0 -> 1(B) -> 0 -> 1(A); B listed no A rows; reopened A still had `persisted A`; clean JS heap (`leak` restarted at 1); `peak_active_stores == 1`. |
| Rapid switching and contention | Pass (local); hosted topology Not verified / Blocked | `test_builder_v6.py` Case2, local | Duplicate open returned the same lease; another workspace session got `503 busy` and could not evict A; forged/stale generation -> `409`; another owner -> `404`; repeated same-session switches kept peak 1. Local topology is a single uvicorn worker. |
| In-flight action and teardown failure | Pass (local) | `test_builder_v6.py` Case3 | A spinning action and `runtime/open` for B ran together: switch completed only after the bounded action trapped (`500`), peak stayed 1. Simulated `before_dispose` failure: close returned `503`, state `failed`, B open `503`, `live_stores` stayed 1; after clearing the fault `recover()` returned `empty`/`live_stores=0`, then C opened. |
| Close and idle expiry | Pass (local) | `test_builder_v6.py` Case4 | Normal close -> `live_stores=0`; abandoned session with `BUILDER_SANDBOX_IDLE_SECONDS=0.3` -> ticker disposed it (`idle_expired>=1`, `live_stores=0`); reopen still had saved record. |
| Edit, restore and candidate failure | Pass (local) | `test_builder_v6.py` Case5 | While A was open, edit candidate probe released A, probed, disposed; `live_stores=0` after; peak stayed 1. Throwing candidate and failed restore returned `422`; revision, rows unchanged; reopening last good revision worked. |
| Regression and hosted proof | Local regression Pass; hosted proof Not verified | `test_builder_v6.py`, `test_builder_v5.py`, `test_builder_http.py`, frontend checks | Real structured backend action executed via `POST /{pid}/actions` with no browser business logic (V5 Row1 and Chromium Preview fixture); V2-V4 legacy suite passed; hosted end-to-end proof was not run (non-disposable hosted DB, live model calls). |

## Section 4 findings (V6-B01..B10)

| ID | Status | Evidence |
| --- | --- | --- |
| V6-B01 failed actions still write | Pass (local) | `test_builder_v5.py` Row1 (body-level `422` after queued create -> 0 rows); `test_builder_v6.py` B01: guest exception after `records.create` -> `500`, zero rows; `ops_500` returning `{status:500}` with queued ops -> HTTP 200 transport, zero rows. |
| V6-B02 stale snapshots / commit fencing | Pass (local) | `test_builder_v6.py` B02: two requests reading the same snapshot -> exactly one `200` commit and one `409`; `test_builder_v5.py` Row4: paused transaction after fence read, revision活化 then CAS rejection, no late write. SQLite uses atomic project-row compare-and-swap (body equals previous) as first write; PostgreSQL uses the same `UPDATE ... WHERE body=old`. |
| V6-B03 one deadline / pending work | Pass (local) | Single Engine epoch ticker (5 ms) with per-invocation `set_epoch_deadline(ceil(deadline/TICK_MS))`; one action in flight per lease, non-blocking admission returns `503`; no waiting queue. V5 Row3 spin trapped in ~0.07 s; V6 Case3 in-flight switch bounded. |
| V6-B04 bad candidates become active | Pass (local) | Probe runs every declared action in the single candidate Store with synthetic data; always-500 candidate and throwing second action -> `422`; UI `started:false` with valid probe keeps previous revision; forged `started:true` without probe -> `409`; candidate released before previous revision reopened. |
| V6-B05 stale Preview dispatches to new version | Pass (local) | `callAction` sends `revision`, lease `generation`, `session`; server rejects mismatched revision/generation with `409` before guest execution (`test_builder_v6.py` B05); final commit fence also rechecks. |
| V6-B06 record 201 locks out the App | Pass (local) | `resulting_rows` enforces 200-row and 96 KB snapshot limits before commit (`422 capacity`); project still lists at capacity; `POST /{pid}/records/delete` owner-scoped delete works even when snapshot is oversized; `GET /{pid}/records/row/{id}` scoped get. |
| V6-B07 rollout gate / environment binding | Pass (local) | `BUILDER_SANDBOX_ROLLOUT` unset -> new project `isolated-vm`; existing sandbox project still readable and invocable; `ENVIRONMENT=second-env` on the same DB -> GET/open/actions `404`, project list excludes it. |
| V6-B08 policy upgrades make revisions unreadable | Pass (local) | Changing `POLICY['deadline_ms']` left GET/history/export intact with the stored profile; `executable` reported `false`; open returned `409` (explicitly unavailable) until profile matched. V5 revision without stored profile verified against `V5_PROFILE`. |
| V6-B09 sandbox prompt contradicts itself | Pass (local) | `test_builder_v6.py` `prompts()`: sandbox system prompt has no `draftline.list`/three-file/legacy persistence rules; legacy prompt has no `appApi.call`/`server.js`/`manifest.json`. |
| V6-B10 malformed JSON strings become server error | Pass (local) | `test_builder_v6.py` B10: lone surrogate and `NaN` payloads -> `422`; no guest execution, no writes (`clean_json` + `allow_nan=False` at admission). |

## Section 5 homepage (V6-UI01, V6-UI02)

| ID | Status | Evidence |
| --- | --- | --- |
| V6-UI01 carousel | Pass (local Chromium) | `node scripts/home-check.mjs`: order Résumé -> Calculator -> Snake; entry holds at Résumé; scrolling to mid/end emphasizes Calculator/Snake with exactly one enlarged card (`scale 1.12`) nearest the stage center; reverse order restores; start/end endpoints centered; resize keeps one enlarged; click/Escape focus restore; keyboard Enter opens `Snake`; mobile 390x844 and reduced-motion stacked fallback with Résumé first, no horizontal overflow, scale 1. |
| V6-UI02 prompt shortcuts | Pass (local Chromium) | `home-check.mjs`: DOM and visual order Résumé Builder -> Calculator -> Snake on desktop and mobile; clicking fills the matching sample prompt and focuses the textarea without POST/create/navigation; canceling replacement keeps custom text, confirming replaces it. |

## Remaining limitations

- Local contract tests prove the in-process single-slot limit; they do not prove
  the hosted deployment global limit or absence of overlapping owners during
  platform restarts/deploys (Not verified / Blocked).
- Hosted end-to-end sandbox, hosted Preview V6 verification and remote CI runs
  were not observed.
- This is an application-level Wasm boundary in the shared host process, not
  OS/container/KVM isolation.
- No publish, no production settings change, no live data migration.
