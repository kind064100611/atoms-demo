# Draftline V4 — acceptance report

Tested revision: local working tree at `e308558` (no commit or publish). Frontend production build `dist/assets/index-CybJ5nxx.js`; restricted runtime SHA-256 `46b09e95389a4dfcbe8e4d8befc4a652ccbd61a0372f3afe27b3510816b7b064`. Local Linux, headless Chromium 149.0.7827.55, real FastAPI loopback HTTP with disposable SQLite and synthetic identities. Planner/generation calls use deterministic fixtures; no paid model calls.

Baseline was captured first with the same tests on the unmodified tree: V4-01 inline separator was rejected as unchanged; V4-02 dessert/validation/without-using intent failed; V4-04 two-question chain missed the first answer and the UI resent a rebuilt repair; V4-05 ordinary revision with the restore-note text lost its requirement; browser V4-03 let an ancestor-hidden React mount start while rejecting a painted tile. After the fixes all rows below pass.

| ID | Status | Command / evidence | Observed result |
|---|---|---|---|
| V4-01 | Pass | `cd app/backend && python test_builder_http.py` (`builder_v4_regressions.py`, `scripts/workspace-http.mjs`) | Parsed HTML/CSS comparison preserves inline whitespace: `<span>A</span>\n<span>B</span>` → `<span>A</span><span>B</span>` accepted with unchanged JS/CSS; Chromium `innerText` changed `A B` → `AB`. Indentation-only change and identical source still rejected. V3 button-type repair still writes exactly one row. |
| V4-02 | Pass | same command | Dessert text on React stays React; validation-error text on vanilla stays vanilla; `Use plain JavaScript without using React` resolves vanilla without a question. English and Chinese switches in both directions persisted in saved revisions and rendered their framework, and the ambiguous prompt asked an explicit question then resolved through the UI. |
| V4-03 | Pass | same command (Chromium) | Null React app (`Blank control`) and ancestor-hidden mount (`Hidden control`) now fail startup with `started=false`, retain active revision/files and show the React error. A 50×50 red clickable tile with no text starts, changes paint on click, and still works after reopening. Delayed first render still passes; iframe stays `sandbox="allow-scripts"` with the unchanged CSP. |
| V4-04 | Pass | same command (Chromium + captured model inputs) | Through real Workspace, submitting `Fix Add` with an open blank report then answering `Enter` sent no `repair`; server-inherited model planning/generation inputs kept `expected: "Fix Add"` and the clarification chain. Editing the report sent a replacement, `Clear report` sent explicit `repair: null`. Two-question fixture delivered ordered answers to planning and generation. Delayed V3 `05 repair` cases still pass. |
| V4-05 | Pass | same command | Structured versions use `parent_revision`/`restored_from` only: an ordinary saved revision whose request literally equals the legacy restore note keeps its confirmed request/plan. Genuine structured and legacy restores still exclude superseded requirements; records and visible history remain. V3-03 expired-job restore tests (`planned`/`staged`, active 409, late startup 409) unchanged and passing. |
| V4-06 | Blocked | Prerequisite check; no Runner integration attempted | Requires an authorized external Linux/KVM Runner (Kata-backed microVM controller, HTTPS reachability, service credential). This environment has no `APP_RUNNER_*`/`RUNNER_*`/`KATA*` configuration, no `kubectl`, and no `/dev/kvm`; no authorized external Runner was provided. All V4-06 subchecks (real backend execution, one-App binding, isolation/mediation, no false promotion/late writes, UI/legacy compatibility) are **Blocked**; browser tests here do not demonstrate VM isolation. |

## Commands run

From `app/frontend`:

```sh
(cd ../backend && python -m py_compile routers/builder.py services/builder_context.py services/builder_layout.py services/builder_versions.py builder_v4_regressions.py test_builder_http.py)
pnpm exec tsc -p tsconfig.app.json --noEmit
pnpm run lint && pnpm run build
node scripts/runner-check.mjs && node scripts/code-pane-check.mjs && node scripts/react-proof.mjs
(cd ../backend && python test_builder_http.py)
```

All deterministic suites passed: prior V3/V2 checks (TODO click/Enter, explicit handlers, CRUD, priority/filters, reopen, repair, React 2048, Code/export/restore, expired-job restore), plus the new V4 browser/HTTP assertions. No failure remains locally. Remote CI was not run or observed; signed-in hosted Preview was not exercised (synthetic local harness only). Homepage visual check confirms existing homepage/demos remain rendered. No production changes, migrations or publish.

Backend sandbox isolation and per-app backend Runner remain out of scope/unavailable for this environment; no fake Runner or browser-only substitution was added.
