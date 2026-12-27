# Draftline V3 — acceptance report

Baseline: `9da2086`, tested before changing application code with new deterministic probes. Corrected build: local working tree on that commit, Vite `index-fiGz5RMc.js`, runtime SHA-256 `c41dc5a355ccecfb287e8cd2570879b39be8d008a5c8fabfba60707bcf5664f4`. No new commit or publication. Linux, headless Chromium 149.0.7827.55, real FastAPI loopback HTTP and disposable SQLite, synthetic identities. Planning and generation use deterministic substitutes at the model service. No paid model calls.

All six rows use `cd app/backend && python test_builder_http.py`. **HTTP** denotes `builder_regressions.py` (including captured model inputs and direct source comparisons); **Browser** denotes `app/frontend/scripts/workspace-http.mjs` (actual workspace components and restricted guest, local test document with test identity and HTTP transport). No local blockers.

| ID | Status | Evidence | Baseline → corrected result |
|---|---|---|---|
| V3-01 | Pass | HTTP + Browser | Broken button wrote nothing; changing only type to submit returned 422 Source unchanged. Now r2 saves with identical JS and Add writes exactly one row. Meaningful HTML spaces, CSS strings, selector and value boundaries survived comparison. Formatting and identical responses did not promote; retry bounded to two attempts. |
| V3-02 | Pass | HTTP + Browser | Verb and Chinese negation previously chose React, and switching back failed. All eight intent cases passed, including ambiguity asking a question. Browser saved React r1, retained React after ordinary edit r2, then saved vanilla r3, matched Code and created a row. |
| V3-03 | Pass | HTTP | Both 24-hour-old planned and staged jobs blocked restore. Both now interrupt under lock, clear staging, retain records and history and create r3. Late startup and active-job restores returned 409. V2 stale expected revision also returned 409. |
| V3-04 | Pass | Browser | Unused helper plus null App previously reported started=true and promoted r2. Now started=false, React error shown in returned turn, r1 retained with Count 1 still visible. An initial null render followed by a control after 180 ms worked and responded to a click. Output gate bounded to three seconds, separate from interaction tests. |
| V3-05 | Pass | HTTP | Omitted repair was lost on Enter. Actual planner and generation request bodies now retain the original Fix Add, answer Enter, action, expected/actual and no-request diagnostic. Explicit null clears and replacement overrides. |
| V3-06 | Pass | HTTP | Both new and legacy restoration previously lost A and exposed B to the next edit. Both captured requests now contain restored r1 source and A but not B. UI-facing messages retain B, records unchanged, next edit became r4. Source-lineage tests use synthetic startup acknowledgments; browser restore is independently covered by V2. |

## Commands run

From `app/frontend`:

```sh
(cd ../backend && python -m py_compile routers/builder.py services/builder_versions.py services/builder_context.py services/builder_layout.py test_builder_http.py builder_regressions.py)
pnpm exec tsc -p tsconfig.app.json --noEmit
pnpm run lint && pnpm run build
node scripts/runner-check.mjs && node scripts/code-pane-check.mjs && node scripts/react-proof.mjs
(cd ../backend && python test_builder_http.py)
```

All final commands exited successfully. Vite warned about bundle size. The V2 deterministic rerun passed TODO click/Enter, explicit handlers, CRUD, priority/filter changes, reload/reopen, natural-language repair, React 2048 movement/scoring/restart, exact Code, older ZIP startup and normal restore. Simulated DOM checks passed for the runner and three starter archives; the separate Chromium React proof updated 0→1. The existing CI entry point includes the new tests.

**Preview:** homepage visually checked (Build my app, My projects, three demo cards). Signed-in hosted behavior **Not verified**; tests intentionally used disposable local identities and storage only. **Remote CI: Not verified** — no remote run observed. No publishing, production changes or migrations. Browser sandbox and CSP unchanged. Backend sandbox isolation: **Deferred / Not evaluated**.
