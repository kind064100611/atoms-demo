# Dedicated backend sandbox per generated app — Blocked

Development workspace, 2026-12-25, source baseline `5b2b9e5`. This requirement supersedes the [per-run proposal](backend-task-sandbox.md). One stable, server-resolved binding per generated app must survive refresh, reopening and revisions. Sessions and private user data remain separate. Draftline and public showcases are out of scope.

## Evidence and reproduction

1. Inspect `app/frontend/src/pages/BuilderHome.tsx:91–92` and `app/backend/routers/builder.py:130`. Submission creates an owner-scoped project and navigates to its editor. No dedicated runtime is provisioned.
2. Inspect `Workspace.tsx:87–94` and `routers/builder.py:269–357`. Planning and generation run on the server. The server validates and stages source; the browser calls `checkStartup`, then posts `started`. The server checks ownership, job and revision, but promotion still depends on that browser result, not an independently verified runtime and artifact digest.
3. Inspect `ToolFrame.tsx:17` and `OfflineFrame.tsx`. Generated apps run in the visitor browser with QuickJS/WASM. Code reads saved files; no remote deployed revision is available for comparison.
4. Compare the supplied Atoms and FuncSea guides, backend README, dependency manifest, service/configuration references and available integrations. FuncSea reported `READY` with no missing web initialization resources. Its exposed management operations cover initialization, tables and object storage; Gateway listed no tools. None establish that the deployed backend can manage dedicated child runtimes. No authorized independent runner binding or lifecycle contract was identified. This is a project-specific evidence gap, not a conclusion about all Atoms offerings.

## Missing integration

No supported operations could be verified for idempotent provisioning by app ID, revision deployment, trusted startup checks, runtime status, suspension/resume or release. Also missing: a private interactive endpoint, trusted results bound to app, sandbox, revision and digest, and documented process/file isolation, default egress restrictions, resource quotas and app-scoped permissions. Hosting the builder, an editor container or scheduled callbacks do not establish those guarantees.

## Acceptance evidence

All checks refer to the development source baseline above. Dashes mean unavailable, not redacted test successes. No apps or sandbox resources were created.

| Check | Environment | app_id | sandbox_ref (redacted) | App revision | Artifact digest | Expected | Observed | Result |
|---|---|---|---|---|---|---|---|---|
| Current execution path | Dev source | — | — | — | — | Dedicated backend execution | Generated Preview uses browser execution | Fail |
| Current promotion gate | Dev source | — | — | — | — | Matching trusted runner result required | Startup branch uses client boolean | Fail |
| Two generated apps | Dev | — | — | — | — | Two dedicated runtimes distinct from Draftline, isolated permissions and data | No provisioning service available for this test | Not verified |
| Reopen and edit | Dev | — | — | — | — | Stable binding, retained data, matching Code digest, B unaffected | No deployed child runtime | Not verified |
| Provisioning and startup failures | Dev | — | — | — | — | No promotion, no fallback, last revision retained | No runner test environment; no failure simulation | Not verified |

## Decision required

The owner must identify an authorized development integration or obtain confirmation of native support, including the non-secret service contract and test scope. Do not send credentials in chat. Once available, use synthetic A/B projects to record distinct provisioning references, compare A's binding and artifact across refresh/reopen/edit, and verify failure handling in the authorized test environment.

Only this report and task status changed. The existing client execution path remains in place and does not meet the target. No fallback was added, no child code was run, and no deployment, data migration, production permission or payment changes were made.
