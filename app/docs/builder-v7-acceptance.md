# Builder V7 acceptance: restored carousel motion, runtime ownership and lease hardening

## Scope and baseline

V7 is implemented on the `e9c789d` (V6) tree with `f43996f` used as the visual
and motion reference only (no code rollback). No publish, production setting
change, or live-data migration was done; every test uses synthetic data and
disposable SQLite. The single-Store requirement (at most one live generated-App
Store per backend process) is preserved; the old 4-Store V5 pool is not
re-enabled.

## Environment and tested revision

- Tested source: `e9c789d389651919080158f26da2c1854006aeb6` plus the V7
  working tree. Motion baseline compared against commit
  `f43996f8f204bb28ae055d5301c986a6e1a5eda7` (Gallery + CSS read via `git show`).
- Backend Python: CPython 3.10.18, Linux x86_64, glibc 2.35; Wasmtime 49.0.0;
  pinned QuickJS Wasm (`app/backend/artifacts/quickjs-0.32.0.wasm`).
- Node 22.23.4, pnpm 10.33.2, Playwright Chromium 149.0.7827.55.
- Local topology: single-process ASGI app on loopback (tests) / the observed
  development backend is one uvicorn process with one worker. Hosted topology
  and cross-process enforcement were not verified.

## Implemented changes

### V7-UI01 — restored + enhanced mouse-wheel carousel (`BuilderHome.tsx`, `builder.css`)

- Sticky section + scroll (wheel) → horizontal rail travel kept; the rail
  (`translateX`) is separate from the per-card visual transform on the inner
  `.card`.
- Restored the f43996f continuous per-card movement: `translateY(|offset|·22px)`,
  `rotate(offset·4deg)`, depth scale `1 − 0.09·|offset|` (`offset = clamp(i − t)`,
  `t = progress·(n−1)`).
- Added on top a center focus enlargement: featured (nearest, deterministic
  lower-index tie break) card gets `1 + 0.12·closeness` where
  `closeness = max(0, 1 − |i−t|/0.5)`, so it peaks at **1.12×** at center and
  tapers to the handoff size where the next card takes over; non-featured cards
  never receive the focus multiplier, so at most one card is enlarged.
- Nearest/featured is computed from unscaled `.slot` geometry (card rects are
  never measured; the rail's current translation is read from its computed
  matrix so effect restarts after modal close/resize cannot use a stale `tx`).
- Featured slot gets `.featured` (stronger shadow + ring) and the stage gets a
  restrained radial spotlight whose opacity follows `--spot` (desktop/motion
  media only).
- Scroll-linked updates via a single rAF (`draw`), no CSS transition on the
  transforms.
- Keyboard focus now scrolls the actually focused card to the stage center
  (`bringIntoView(index)` → `offsetTop + travel·index/(n−1)`), not always the
  middle of the gallery.
- Mobile/narrow/short and reduced-motion keep the stacked layout with no
  transforms, no featured class and no travel padding.
- Order remains Draftline Résumé Builder → Calculator → Snake; résumé is first
  and centered/featured at the initial showcase endpoint; split/click/Escape,
  slugs and import routes, fullscreen/new-tab unchanged.

### Runtime fixes (`builder_runner.py`, `routers/builder.py`)

- **V7-R01**: added an exclusive lifecycle transition lock (`_transition`), held
  across drain → reservation (`opening`) → construction → publication/disposal
  for `open`, `probe`, `close`, `expire_idle`, `recover`. Contending transitions
  fail fast as busy (503). Construction failure disposes the created guest
  before clearing `opening` (state becomes `failed` if disposal cannot be
  confirmed).
- **V7-R02**: `invoke` now acquires the action admission lock first, then
  verifies full identity (owner, environment, session, app, revision, digest,
  lease generation and epoch) and captures the guest/source/manifest/policy in
  the same protected step; a replacement cannot run old snapshots in a new
  guest.
- **V7-R03**: slot keeps a monotonic write epoch bumped on every disposal and
  new lease; the router persists `runtime.lease` / `runtime.lease_epoch` on
  open, revokes the previous project on switch, and revokes on close/probe.
  Commits re-check the persisted lease/epoch and the slot's current lease inside
  the DB transaction (before the CAS); stale closes never revoke a newer lease.
- **V7-R04**: sandbox generate/restore require the workspace session (422 when
  missing) and the probe checks owner/session/environment against the active
  lease before draining (503 busy, active lease untouched). The frontend sends
  `session: workspaceSession()` on generate and restore.
- **V7-R05**: one execution gate (`sandbox_execution_enabled()` = the
  rollout/topology gate) now guards runtime open, actions, candidate probes and
  executable restores (409, clear message). GET/history/export stay readable and
  `runtime/close` still cleans up an old lease; existing sandbox projects never
  silently fall back to the browser runtime.
- **V7-R06**: `closeRuntime` uses the authenticated API client (`client.apiCall
  .invoke`) instead of raw unauthenticated `fetch`; failures are ignored and
  the server idle timer remains the bounded fallback. No credentials in URLs.
- **V7-R07**: Workspace has a lease state machine (`opening | active | busy |
  expired`) with deduped opens, retry token, latest-generation heartbeat, once
  reopen on lost renew, late-lease release after unmount/switch, and
  authenticated close on navigation. ToolFrame mounts the sandbox preview only
  when the lease is active, otherwise shows an opening/busy/expired notice with
  a Retry button. OfflineFrame reads the current lease from a ref.
- **V7-R08**: `V5_POLICY` is the exact historical policy (includes
  `max_concurrency: 4` and `queue_timeout_s: 1.0`, no `mount`). A digest
  independently computed with the actual V5 implementation
  (`d5380a436d844678e6d890c3d422dff46292f7756502dafe70d510736fe8f470`) verifies
  for history/export; execution is explicitly rejected (409) until a verified
  rebuild; the digest is never rewritten.

## Commands run and observed results

```bash
cd app/backend
python test_builder_v7.py     # V7 R01–R05, R08 (real Runner/Wasmtime/QuickJS, disposable SQLite)
python test_builder_v6.py     # V6 lifecycle + B01–B10 (B07 updated for the execution gate)
python test_builder_v5.py     # V5 contract + Chromium Preview fixture
python test_builder_http.py   # legacy V2–V4 regression

cd ../frontend
pnpm exec tsc -p tsconfig.app.json --noEmit && pnpm run lint && pnpm run build
node scripts/runner-check.mjs && node scripts/code-pane-check.mjs && node scripts/react-proof.mjs
tmp=$(mktemp -d) && node scripts/home-check.mjs "$tmp" && node scripts/lease-check.mjs "$tmp"
```

Observed telemetry (end of each suite, from `SLOT.telemetry()`):

| Suite | `live_stores` | `peak_active_stores` | `stores_created` | `stores_disposed` | `teardown_ok` | `teardown_failed` | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `test_builder_v7.py` | 0 | 1 | 14 | 14 | 14 | 0 | `rejected_busy=4`, `rejected_stale=1`, `probes=4` |
| `test_builder_v6.py` | 0 | 1 | 32 | 32 | 32 | 1 | 1 = deliberately simulated disposal failure |
| `test_builder_v5.py` | 0 (closed at end) | 1 | — | — | — | — | includes real Chromium Preview fixture |

`peak_active_stores == 1` in every suite; it never exceeded 1.

## V7 acceptance table

| ID | Result | Evidence |
| --- | --- | --- |
| V7-UI01 carousel motion | **Pass (local Chromium)** | `home-check.mjs`: real mouse wheel in 9 steps forward and reverse between snap points; rail `translateX` strictly moves; departing card monotonically tilts (−4°), sinks (22px), shrinks (1.12→0.91); incoming card levels/rises/enlarges; exactly one `.featured` at every sample and it matches the nearest position; exactly one enlarged card (>1.1) at each snap point; resize keeps one featured; keyboard Tab centers the actually focused card; each of the three card clicks opens its own `/demos/<slug>?showcase=1` iframe and Escape restores focus; mobile 390×844 and reduced-motion stack with unit transforms and no featured card; prompt shortcuts unchanged. |
| V7-UI01 old vs new | **Pass (local Chromium)** | Both Galleries built from the live tree and `git show f43996f` at 1440×900, driven by the same live wheel sampling: old `{minScale: 0.910, maxTilt: 4.000°, maxSink: 22px}`, current `{minScale: 0.910, maxTilt: 4.000°, maxSink: 22px}` — restored movement magnitudes identical; old had no center enlargement (max scale ≤ 1.001), current adds featured scale > 1.1 (≈1.12 at center). |
| V7-R01 construction race | **Pass (local)** | `test_builder_v7.py` R01: paused real constructor (`opening`, `live_stores=1`); concurrent `runtime/open`, `runtime/close` and `SLOT.probe` rejected 503; `peak_active_stores=1`; constructor failure disposed the allocated Store and returned state to `empty` with `live_stores=0`. |
| V7-R02 cross-App snapshot | **Pass (local)** | R02: forced switch between admission and guest use; stale action returned 409; the replacement guest's heap counter stayed 1 (fresh) and its record list was empty, proving A's snapshot was not executed in B's guest. |
| V7-R03 switch revokes writes | **Pass (local)** | R03: A paused after guest execution before DB write, switch A→B with no revision change; A's write returned 409 and did not appear in A's rows; stale close of A's old lease returned `{closed: true}` without closing/revoking B, and B remained usable. |
| V7-R04 session required | **Pass (local)** | R04: generate and restore without `session` → 422; with another session → 503; active lease stayed usable and the Store was not drained; correct session drained and restored. |
| V7-R05 execution gate | **Pass (local)** | R05: with `WEB_CONCURRENCY=2`, open/action/generate-probe/restore → 409 with "disabled" message; GET, history, export still worked; `runtime/close` cleaned up the old lease (`live_stores=0`). |
| V7-R06 authenticated close | **Pass (local browser fixture)** | `lease-check.mjs` A: navigating to My projects triggered close through the API client with the same workspace session and generation; no raw `fetch` call to `/runtime/close`. |
| V7-R07 preview lease state | **Pass (local browser fixture)** | `lease-check.mjs`: delayed open shows "Opening the app runtime…" with no iframe; Preview/Code switch does not call open again; initial busy shows retry and succeeds on retry; renew failure + failed reopen shows expired + retry, then heartbeat renews the latest generation; switching while opening resolves only the abandoned lease (close generation 20) and leaves the new lease active; late lease after unmount is closed. |
| V7-R08 real V5 digest | **Pass (local)** | R08: `V5_POLICY` has `max_concurrency=4`, `queue_timeout_s=1.0`; independently produced V5 digest matches `digest(v5)`; GET/history/export succeed with `artifact` policy values; `executable` false; open → 409; stored digest and absence of `profile` unchanged after read/export. |
| Hosted end-to-end sandbox | **Not verified / Blocked** | Not run on the Atoms hosted development deployment (non-disposable DB, live model calls); the hosted global single-Store limit and restart overlap are not proven by local tests. |
| Remote CI | **Not verified** | Workflow lists the deterministic suites (now including `test_builder_v7.py`, `home-check.mjs`, `lease-check.mjs`, `fetch-depth: 0`); no remote CI run was observed. |
| Publication | **Not done (by instruction)** | No publish, no production setting change, no data migration. |

## Remaining limitations

- The single-Store guarantee is verified only for one backend process (local
  ASGI/uvicorn single worker); `WEB_CONCURRENCY=1` is not proof of a single
  hosted replica, so global enforcement on Atoms Cloud stays unverified.
- Hosted end-to-end Preview, the old 4-Store pool, and real model-call paths
  were not re-run in this round.
- The old-vs-new homepage comparison requires commit `f43996f` in Git history;
  CI checks out full history for that reason, and the script skips the
  comparison with a log line when the baseline is unavailable.
