# Draftline — sandbox and acceptance evidence

## 离线运行器更新（index-B2QGcu9C）

已替换下文旧版本的固定拦截。独立无同源权限 iframe 使用内嵌 QuickJS/WASM，宿主仅开放受限绘制、DOM、事件和项目记录操作，启动时检查虚拟机全局能力，CSP 默认拒绝网络。离线合成棋盘在模拟 DOM 中通过了接口清单、渲染、键盘、触摸和记录消息往返测试。未使用私人项目，未验证真实浏览器端网络隔离、跨账户隔离或用户已保存的具体游戏；不声明容器隔离。未发布。

## V2 — source revision report, build index-DnpJBdq3 (Preview only)

- Pass, source only: real server model, direct Python handlers, disposable identity, in-memory database. A 4×4 lights puzzle yielded three parsed files, r1 JS digest prefix 043adc77b591 (3867 bytes); static markers included toggle, moves and neighbors. No gameplay executed.
- Pass, source and storage only: a kiln log yielded r1 JS b3b4b60acbcc (5269 bytes) referencing list and create. A follow-up requesting a live glaze filter produced changed JS r2 65dd63336382 containing filter logic markers. A synthetic record created through the backend remained identical after the revision and fresh session read. An intentionally malformed JS fixture returned 422 without changing r2 or data. Partial record update and deletion passed. Digests are SHA-256 prefixes of transient JS files, not deployed projects.
- Blocked: no verified credential-free execution environment with enforced outbound denial. Source is displayed as escaped text only. No runtime capability is issued. No claims of browser, process, host, tenant or environment isolation. Static checks are not security evidence.
- Not verified: independent evaluator entering unseen prompts through the blank homepage, actual game rules, visible edit behavior, preview record operations, sign-in recovery, or negative isolation tests. No production writes or publication in V2.

## Historical V1 evidence

> 更新：经授权新增 builder_projects 与 builder_records 两张共享库业务表，已核对 schema。新版本不再使用服务器本地文件；旧记录未迁移。下文为此前版本的历史测试结果，不证明新版本线上读写或环境隔离。未向共享库写入测试记录，未发布。

Revision for all checks: V1 working tree on 1f66886, frontend build index-BvwCeejw, 2026-12-24. **Release blocked.** No Publish, live configuration changes, shared schema migration, account creation, shared fixtures, or payment activation. For every unrun scenario, API status and before/after values are unavailable, not evidence of rejection. No tokens, personal data or real drafts are included.

## Local functional evidence (not authentication or runtime AI)

Environment: backend Python process, temporary SQLite directory removed after the run. Run `python test_builder_local.py` from the backend. The fixture supplies a synthetic identity and two fixed reading-list definitions instead of calling authentication or the model. These substitutes are confined to the test. Handler calls are direct, not HTTP requests.

| Steps | Expected | Observed | Result |
|---|---|---|---|
| Create project, save reading revision 1, add Fiction A, finish it, call finish again at the current record version, read back. | Unread → Read; repeat rejected and unchanged. | Read v2 → handler exception 409 → identical Read v2, one row. | Pass |
| Save revision 2 with a new action and note binding. Reopen, invoke the action with Again, read again using a new connection. | Record survives the revision and note persists. | Before/after revision: identical Fiction A, Read v2. After action: Fiction A, Unread v3, note Again. | Pass |
| Validate unknown operation; reload; edit to Fiction B then delete v4 and reload. | Invalid operation rejected, revision intact; normal update and delete work. | Local validation error, same revision 2 and record snapshot; update accepted, delete accepted, final count 0. | Pass |
| Compile changed backend files; run frontend type check, lint and build. | Successful exit. | Successful; nonblocking bundle and browser metadata warnings. | Pass |

## Preview acceptance

| Environment and steps | Expected | Observed | Result |
|---|---|---|---|
| Preview: load public home and inspect hero, navigation and cards. | Harbor, idea composer, My projects and three prebuilt apps with Preview only. | All visible, no export or résumé form on home. | Pass |
| Preview: scroll both ways, open each card at desktop and phone widths, try keyboard focus, Escape, close, fullscreen, new tab, and similar-app prompt. | Reversible motion, two-panel/stacked layouts, restored scroll and focus, no personal data copied or generation on opening. | Only homepage rendering reviewed. No interactive session evidence. | Not verified |
| Preview: calculate with decimals and divide by zero, play and restart Snake, reload both; generate a fictional résumé, answer questions, edit, reopen, compare an authorized legacy draft and inspect demo controls. | History, best score and drafts retained separately; no demo export or checkout. | No interactive reload or legacy draft check; no real résumé accessed. | Not verified |
| Preview: sign in and submit “Build an equipment lending tracker. Once an item is checked out, prevent a second checkout until it is returned.” Add and check out one fictional item, repeat and reread. | Real model revision and one checked-out item; repeat rejected by server. | No disposable authenticated session or verified isolated environment. No model result or HTTP status. Local reading fixture is not this test. | Not verified |
| Same Preview project: request “Add a return action and a field to record the item's condition on return.” Reopen, return with a condition, sign in again. | Original row retained; condition persists. | No authenticated model or persistence run. | Not verified |

## Application authorization and execution

| Environment and scenario | Expected evidence | Observed | Result |
|---|---|---|---|
| Preview: two disposable accounts, two projects for A and one for B, distinct fictional rows, normal reads and edits. | Own-project operations succeed and reopen independently. | No accounts provisioned. Owner/project predicates in handlers are implementation, not runtime evidence. | Not verified |
| Preview: independent authorization assessment for foreign project access, record reads, modification and deletion. | Denials with no private response and identical target snapshots. | No cross-account probes performed. No HTTP results. | Not verified |
| Preview: check generated form creation and readback; assess same-owner project separation, revision binding, editor access and public demo state. | Bound operations succeed; no cross-project or editor permissions or exposed secrets. | Fixed opaque-origin frame, restrictive CSP, parent-bound port and schema implemented. No runtime boundary tests. Public demos are trusted same-site code with distinct browser keys, not separate security origins. | Not verified |
| Preview: assess unsupported actions, network, shell and package requests against an existing working revision. | Refusal with unchanged revision and data. | Unknown operation rejected locally only. No live model refusal, network or escape testing. Renderer has no execution or package interface. | Not verified |
| Infrastructure: review provider evidence for process, host and tenant boundaries. | Authoritative evidence covering this deployment. | No provider confirmation; no per-app containers provisioned or claimed. | Not verified |

## Environment separation

| Environment and steps | Expected | Observed | Result |
|---|---|---|---|
| Atoms Preview and Production: compare database mode and bindings. | Distinct verified development and production stores. | Runtime reports `db_mode=single`; fails the separate-database prerequisite. Actual console bindings not inspected. | Fail |
| Development vs Production marker comparison: require confirmed separate bindings before a disposable Preview write and authorized read-only comparison. | Marker absent initially, then present only in Development. | Skipped to avoid a possible production write. Neither environment queried for a marker. | Not verified |
| Preview and Production credential bindings: compare source and fallback policy without copying values. | Independent keys; no shared or Test fallback. | Console binding evidence unavailable. | Not verified |

Builder storage is a dedicated backend-local SQLite file, not the managed résumé database. It supports reconnects on the same persistent filesystem; it is not proof of durability across worker replacement, multiple hosts, or environment separation. Existing authentication, AI and résumé services still depend on platform resources. Before release require confirmed isolated resources, durable project storage, authenticated acceptance evidence, independent authorization and sandbox review, and owner approval. Platform guides supplied for context are not deployment evidence.
