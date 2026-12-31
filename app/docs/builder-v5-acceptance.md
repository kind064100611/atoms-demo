# Builder V5 acceptance: co-deployed backend sandbox

## Scope

V5 adds a co-deployed Runner inside the existing Draftline FastAPI backend. New
projects created by **Build my app** use `execution: "app-sandbox"` and generate
`index.html`, `styles.css`, `app.js`, `server.js` and `manifest.json`. The Runner
executes generated `server.js` only inside a pinned QuickJS-to-Wasm interpreter
driven by Wasmtime; the browser Preview keeps the restricted renderer for
presentation and calls named actions through `appApi.call(action, input)`.

This is an application-level runtime boundary inside the shared trusted host
process. It is **not** separate guest-OS isolation, per-App TCP listeners, KVM,
Kata or a privileged container.

## Environment (probe and local suites)

- Deployed revision: `1b4b618c8de577afd9b38e4c640a2c17339e3eb9`
- Backend Python: CPython 3.10.18 (ABI cp310), Linux x86_64, glibc 2.35 (distribution: Unavailable)
- Wasmtime: `49.0.0`, wheel `wasmtime-49.0.0-py3-none-manylinux1_x86_64.whl`
  (installed with `pip install -r app/backend/requirements.txt -c app/backend/ci-constraints.txt`)
- Pinned QuickJS Wasm artifact: `app/backend/artifacts/quickjs-0.32.0.wasm`
  from `@jitl/quickjs-wasmfile-release-sync@0.32.0`, SHA-256
  `105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232`
- Deployment type: Atoms Preview development backend (uvicorn from `app/backend`,
  dependencies from `requirements.txt` + `ci-constraints.txt`); request/CPU/memory
  limits: Unavailable

## Hosted Wasmtime probe (temporary endpoint, now removed)

A temporary development-only `GET /api/v1/builder/diagnostics/wasm` endpoint ran
fixed, bounded Wasm fixtures with synthetic inputs (no user-supplied Wasm, paths
or commands). It was disabled by default, enabled only by an operator-created
flag plus an admin/operator JWT, and was invoked over HTTPS on the hosted
Preview development backend (not localhost, not the editor container, not a
browser). The endpoint and flag were removed after the probe.

Observed HTTP 200 response:

| Probe check | Observed |
| --- | --- |
| Load and execute | `add(20, 22) = 42`; deployed revision `1b4b618c8de577afd9b38e4c640a2c17339e3eb9`; Wasmtime `49.0.0` |
| Bounded execution | fuel budget 10,000 trapped `OUT_OF_FUEL` in 0.14 ms; host-side 50 ms deadline trapped `INTERRUPT` in 50.78 ms; subsequent normal call returned 42 |
| Bounded memory | configured Store limit 131,072 bytes; `memory.grow(2)` returned `-1` |
| No ambient capabilities | no WASI/FS/network imports linked; a module importing `wasi_snapshot_preview1.fd_write` failed to instantiate (`WasmtimeError`) |

Hosted probe status: **Pass (4/4)**.

## Acceptance results

Local contract evidence: `cd app/backend && python test_builder_v5.py` (real
builder router on loopback ASGI, disposable SQLite, real Runner/Wasmtime/QuickJS,
real Chromium fixture for Preview). Hosted end-to-end sandbox evidence: **Not
verified** — the hosted development database is not disposable and the hosted
generation path requires live model calls; no test seeding endpoint is deployed.

| Check | Status | Command / revision / environment | Observed result |
| --- | --- | --- | --- |
| Backend execution, no browser | Pass (local contract); Not verified (hosted) | `python test_builder_v5.py`, revision `1b4b618`, local CPython 3.10.18 + Wasmtime 49.0.0 | Two apps created in sandbox mode; `POST /{pid}/actions` invoked without Preview: whitespace title returned `{status: 422}` and persisted 0 records; valid title returned 201 and persisted exactly 1 record. Binding `dev:test-a:<app-id>`, artifact digest printed by the suite. |
| Isolation and stable binding | Pass (local contract); Not verified (hosted) | `python test_builder_v5.py` | A/B bindings `dev:test-a:<pid>` differ; fresh Store/JS heap per call (`leak` returns 1 every call); B lists no A records; binding and data survive edit, reopen and a new FastAPI app on the same DB; no per-request provisioning (runtime generation unchanged across action calls). |
| Capability and resource limits | Pass (local contract); Not verified (hosted) | `python test_builder_v5.py` | Infinite loop trapped by fuel in ~0.07 s; memory bomb rejected; oversized input 413; oversized output 500; unknown/undeclared action 404; `server.js` using `fetch` rejected at validation; B action succeeded while A failed; no host capability is exposed to the guest (host imports are non-blocking stubs). |
| Activation and write safety | Pass (local contract); Not verified (hosted) | `python test_builder_v5.py` | Throwing candidate rejected (422, revision kept); wrong digest 409; missing server probe with browser `started: true` 409; stale job 409; failed restore keeps old revision; a write paused before its transaction was fenced after the active generation changed (409, no record committed). |
| Interactive and legacy regression | Pass (local contract + legacy suite); Not verified (hosted) | `python test_builder_v5.py`, `python test_builder_http.py`, `pnpm exec tsc -p tsconfig.app.json --noEmit && pnpm run lint && pnpm run build`, `node scripts/runner-check.mjs`, `node scripts/code-pane-check.mjs`, `node scripts/react-proof.mjs` | Chromium Preview: Add and Enter call `POST /{pid}/actions` (no `/records`), records survive reopen, Code shows the active `server.js`/`manifest.json`; sandbox `/records` returns 409; V3/V4 TODO, React 2048, export, restore, V4 checks and homepage rendering passed. |

## Notes

- The legacy three-file validator, legacy projects, starters, data and the
  restricted iframe CSP/sandbox bridge are unchanged.
- Commit-time fencing uses the datastore transaction: the action transaction
  re-reads the project with a row lock (`SELECT ... FOR UPDATE` where supported,
  write-serialized SQLite in the local suite), verifies active revision,
  artifact digest and generation, then applies record operations; a superseded
  generation aborts without commit.
- No publish, production setting change or existing-project migration was done.
