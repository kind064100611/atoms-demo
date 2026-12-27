# Draftline V2 — development acceptance

Tested working tree based on `main` at `2c9f2a9`, not a new commit and not the evaluator's `ae7cd92`. Final `runtime.txt` SHA-256 `c9f058dace8e352faba9e04da6498265ddcaa52f844e5d3eca8b98a2fade9125`. Linux, Chromium 149.0.7827.55 headless, Node 22.23.4, pnpm 10.33.2, Python 3.10.18, temporary SQLite. Nothing published. No production migrations, payment settings changes or shared project writes.

**Evidence:** P = `scripts/react-proof.mjs` in Chromium, executed before generation changes. D = `python test_builder_http.py`, deterministic generation responses through actual planning, validation, staging and startup. M = separate `python test_builder_http.py --model` with real development model generation. Both D and M load an isolated local test document with the actual Workspace, tabs, Code, OfflineFrame and packaged VM. A synthetic identity and test SDK transport replace platform login and SDK; browser fetch goes to the real FastAPI builder router over TCP, with fresh SQLAlchemy sessions and a disposable database. No intercepted success replies. M ran before the final change separating mutation deduplication from native preventDefault and extra failure assertions; D passed on the final build. Real-model results describe one observed generation, not a reliability guarantee.

| Coverage | Status | Test / generated revisions | Observed |
|---|---|---|---|
| Fix: TODO Add and Enter | Pass | Pre-change Chromium fixture; D and M tasks r1; D explicit r1 | Baseline checked-in runtime and submit-only fixture: ready, zero create messages after click and Enter (synthetic port, no DB). Fixed submit-only form: one HTTP create each, whitespace none. Explicit click/Enter plus submit: four intentional actions, four rows. Still `allow-scripts` only and `form-action 'none'`; no raw FormData. |
| TODO toggle, delete and persistence | Pass | D/M tasks r1 | Two creates, first toggled from v1 to v2, second deleted. Each successful write response compared with a fresh DB-backed project GET. Reload plus fresh My projects reopen retained completed first item only. D: other project empty and foreign record deletion 404; malformed values 422, stale record and revision 409. |
| TODO priority and filters | Pass | D/M same project r1→r2 | Exact saved row retained, old priority displayed Normal without a startup rewrite. Changed to High, added by click and Enter, completed-only showed one versus three unfiltered, toggled and deleted, reopened with High and completion retained. |
| Fix: natural-language repair | Pass | D/M broken r1→r2 | Seeded disposable revision with inverted input guard and one existing row. Add made zero requests. Submitted expected/actual and fix in workspace with no-request diagnostic. Source changed, old row retained, same Add created one visible article and Enter one more. D refused unchanged and formatting-only output after two attempts each. A throwing candidate failed actual startup and left r4 active. Preview loaded is not a repair verdict. |
| Fix: actual React execution | Pass | P; D board r1→r2; M blank→r1 | P React hook counter 0→1 on click inside QuickJS. React 18.3.1, reconciler 0.29.2, esbuild 0.25.12. Compared Code to source and artifact prefix to app.js; trusted mount suffix, React state, keyboard and rendering ran inside VM. D retained React on edit, refused vanilla response to React request twice; vanilla tasks ran separately. |
| Existing 2048 rules | Pass | D fixed board and first-free spawn; M generated board | 16 cells at 4×4 positions. Initial adjacent 2s, Up no-op unchanged, Left/Right merged at correct edges for 4 points plus one spawn; Down moved both tiles to bottom plus one spawn. Restart after each returned two 2s and score 0. |
| Fix: project export | Pass | D tasks r1 selected while r2 active | Downloaded and unpacked ZIP; checked exact three source files, expected seven entries including bundled launcher, manifest, runtime lock and instructions. No test row marker or tested credential markers. Opened run.html in Chromium and added an offline item. Separate synthetic owner denied (404). Exported storage is intentionally fresh and in-memory. |
| Fix: version rollback | Pass | D tasks r1→r2→r3→r4 | Restored r1 to new r3. Filter absent, Code exactly r1, three history entries, earlier conversation and rows retained. Stale restore 409, second owner and cross-project selection 404. Next generation asserted r1 base and r4 rendered the change. |
| Refresh, reopen and source viewing | Pass | D/M tasks r1 and r2 before restore | Reloaded and closed editor, reopened via My projects, checked request history and rows, compared all files in Code then returned to matching Preview. Existing simulated Code-tree tests also passed for calculator, snake and résumé ZIPs (5, 5, 16 files); not an end-to-end PDF test. |
| Fix: CI | Fail | Local frozen source snapshot passed; remote **Not verified** | Root workflow targets pushes and PRs to main. Frontend lock generated and unignored, but `git add` failed creating `/run/gitdata/workspace/index.lock`: read-only file system. Therefore tracking and a true fresh checkout are not established. Fresh directory from tracked plus new nonignored frontend/backend/workflow files passed frozen install, type, lint, build and deterministic tests before the last mutation change. Final local working tree passed the expanded suite and build. No authorized push or observed Actions run, so no run URL. |

**Original screenshot TODO: Not verified.** Source and authorized project unavailable. The platform regression used a synthetic submit-only fixture; the code repair used a separate deliberately broken fixture, not the screenshot app. **Signed-in Atoms Preview Build my app: Not verified.** No authenticated hosted test session or authorized automated interaction with the hosted preview service was available. The hosted visual check confirmed homepage, My projects, Build my app and three demos only. The real-model Build my app flow above was in a local component harness, not hosted Preview. **Backend sandbox isolation: Deferred / Not evaluated.**

## Reproduce

From repository root in a clean environment with pnpm 10.33.2, Node 22 and Python (workflow uses 3.11):

```sh
cd app/frontend
python -m pip install -r ../backend/requirements.txt -c ../backend/ci-constraints.txt
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium
pnpm exec tsc -p tsconfig.app.json --noEmit
pnpm run lint && pnpm run build
node scripts/runner-check.mjs && node scripts/code-pane-check.mjs && node scripts/react-proof.mjs
cd ../backend
python -m py_compile routers/builder.py services/builder_ai.py services/builder_rules.py services/builder_versions.py test_builder_http.py
python test_builder_http.py
```

Local runs used existing Chromium and Python dependencies; clean frontend install used the frozen lock. CI's clean Python install and browser download were not separately exercised. Vite reported a large bundle warning, not an error. `runner-check` uses simulated DOM and synthetic replies; it is not persistence evidence. The deterministic HTTP suite uses `scripts/workspace-http.mjs` and `fixture_game.js` and replaces only the model service, identity and platform transport, not the records handlers. In an authorized development shell only, from `app/backend`, run `python test_builder_http.py --model` separately. This makes real model requests and is disabled in CI. The model must honor the test's requested UI controls. No generated source executes on the backend or editor origin.
