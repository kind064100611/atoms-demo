# Draftline · AI 应用构建器

Draftline 可以根据自然语言生成 HTML、CSS 和 JavaScript，也可以把现有示例复制为私人项目。在工作区里，你可以向 Agent 提出修改要求，在 **Preview** 中运行应用，在 **Code** 中查看同一版本的源文件。

[访问已发布站点](https://jinqiu.pub.atoms.world/) · [设计说明](DESIGN.md) · [后端开发指南](app/backend/README.md)

本文描述仓库中的实现，已发布站点可能仍是较早版本。

## 从哪里开始

| 目标 | 操作 | 是否调用 AI |
|---|---|---|
| 从想法开始 | 在首页输入需求，点击 **Build my app** | 提交后调用 |
| 试用示例提示词 | 在 **Résumé Builder**、**Calculator**、**Snake** 中任选一个快捷按钮，再编辑输入框中的文字 | 只填入文字，不调用 |
| 体验现成应用 | 在 **Prebuilt apps** 中选择任意卡片点击 **Preview**（从左到右依次显示 Draftline Résumé Builder、Calculator、Snake），可全屏或在新标签页打开 | 打开示例不调用 |
| 复制现成应用 | 在预览侧栏点击 **Open in editor**，按提示登录 | 导入源码不调用 |

首页首屏随导航、输入框和快捷按钮的内容定高，港口背景在首屏结束处淡出。桌面端的 **Prebuilt apps** 舞台随卡片内容定高，不再占满一屏。轮播使用 **220–300 CSS 像素**的滚动行程；舞台在视口内保持可见，轨道横移，卡片连续抬升、倾斜和缩放，居中卡片用视觉变换放大至约 1.12 倍并带有聚光，不改变视口、舞台或卡片槽位尺寸。舞台进入视口时轮播就开始移动，抵达固定位置时也正好到页底，不留额外滚动行程。舞台不会向下跳，Snake 在原来的展示位置居中；反向滚动会回到 Résumé Builder。窄屏、矮屏或启用“减少动态效果”时，卡片按相同顺序静态堆叠，不预留固定的页底留白。点击卡片打开示例，关闭后恢复焦点和滚动位置；键盘聚焦时会居中对应卡片。

例如，可以输入：“做一个种子发芽记录工具，保存批次名、播种数和发芽数，计算发芽率，并拒绝播种数为零的记录。”生成后，再要求“给刚才的每个批次增加达标标记，发芽率达到 73% 就算达标”。

私人项目需要登录，可在 **My projects** 中重新打开。示例提示词与现成应用是两条不同路径：前者只填入输入框、提交后生成新代码，后者直接导入版本固定的源码，不复制公开示例中的历史记录、最高分或简历草稿。

## 工作区

- **Agent conversation**：模型结合当前请求、已有源码、已确认需求和近期对话生成公开计划。明确的请求会继续生成；缺少关键决定时先提问；超出运行环境能力时说明原因。回答澄清问题会继续当前项目。
- **Preview**：默认打开。新代码通过后端校验后，先在禁止写入记录的隔离环境中尝试启动。校验或启动失败时保留上一个已保存版本。`Preview loaded` 只表示预览已加载，不代表功能已经过测试。
- **Code**：左侧按真实路径展示文件树，右侧显示所选文件的完整路径和只读内容。文件夹默认全部展开，排在文件之前；可点击或用键盘切换。优先打开 `index.html`，否则选择可读文件。二进制文件只显示标识，不按源码展示。

切换标签页会保留当前工作区的文件选择和文件夹展开状态，不会触发生成或重启预览。文件树不虚构目录：旧版项目生成 `index.html`、`styles.css`、`app.js` 三个文件，内置 ZIP 也使用扁平路径；`app-sandbox` 项目另有 `server.js` 和 `manifest.json`，Code 会显示全部五个根目录文件，Preview 与浏览器隔离运行器只使用前三个文件（`server.js` 剥离后交给后端动作桥），导出仍包含五个文件和 artifact。内置示例（pinned starters）继续使用各自固定的源码包，不经过沙箱槽位。

## 简历示例与 PDF

1. 在 **Draftline Résumé Builder** 中输入经历，或用 **Try an example** 填入虚构资料。只有提交生成时才会把相关内容发送给服务端 AI。
2. 如有追问，先补充信息。可以只展示一个版式，也可以用同一份内容对比 Classic、Modern 和 Editorial。内联编辑会同步到各个版式。
3. 在目标卡片右上角点击 **Download**。桌面端悬停或键盘聚焦时显示按钮，触屏上直接显示。系统先保存最新修改，再按所点版式生成单页、可选中文字的 PDF。内容过长时需缩短后重试。

**公开简历示例中自行生成的草稿及其私人项目副本均可不限次数免费导出**，无需 Stripe。首页卡片、只读样本和未完成的草稿不提供下载。原有独立付费流程仍单独校验付款状态，不适用于上述示例。

公开示例依赖浏览器保存的草稿访问凭据，只有草稿编号不能读取内容。私人副本通过服务端校验项目归属和草稿绑定。草稿默认 24 小时后过期；测试请使用虚构资料。

## 源码与运行边界

| 路径 | 内容 |
|---|---|
| [前端页面](app/frontend/src/pages/) | React、TypeScript、Vite、Tailwind CSS；首页、工作区、代码树和预览容器 |
| [生成服务](app/backend/services/builder_ai.py) | 服务端模型调用、需求理解、公开计划和源码生成 |
| [项目接口](app/backend/routers/builder.py) | FastAPI、SQLAlchemy；项目归属、版本、对话、应用记录和示例服务桥接 |
| [源码校验](app/backend/services/builder_rules.py) | HTML、CSS、JavaScript 和记录操作的校验规则 |
| [前端脚本](app/frontend/scripts/) | QuickJS/WASM 运行器、示例打包和本地检查 |
| [内置示例](app/backend/services/starters/) | `calculator.zip`、`draftline-resume.zip`、`snake.zip` 及校验清单 |
| [简历接口](app/backend/routers/resume.py) | 草稿生成、追问、编辑、访问校验和 PDF 导出 |
| [PDF 渲染器](app/backend/services/resume_pdf.py) | 使用 PyMuPDF 排版并检查单页容量 |

生成代码在受限的 QuickJS/WASM 环境中运行，通过项目限定的数据接口读写记录，不具备任意联网、安装依赖或执行服务端命令的能力。模型上下文不需要应用原始业务记录。项目源码、需求和运行数据分开管理。

### 运行模式

- **`app-sandbox`（新项目的后端 Wasm 沙箱）**：新生成项目必须使用后端沙箱，没有关闭或回退选项。不满足部署条件时，后端拒绝创建或执行，返回 `409`；已保存源码、历史和导出仍可读取，租约仍可释放。项目生成 `index.html`、`styles.css`、`app.js`、`server.js`、`manifest.json` 五个文件。`server.js` 在 Wasmtime 49.0.0 的 Store 中由固定 QuickJS-to-Wasm 解释器执行，浏览器 Preview 负责界面并通过 `appApi.call(action, input)` 调用后端动作。
- **`isolated-vm`（已有浏览器预览项目）**：已保存的三文件项目在浏览器的隔离 QuickJS 环境中执行应用代码，后端负责授权和数据读写。它不是新项目的选项，也不是后端沙箱的回退路径。内置示例继续使用固定源码包。
- **单一活动 Store（本地已验证）**：设计上整个后端进程在任何时刻最多只持有一个生成应用的 Wasmtime Store / QuickJS 上下文，这个限制是全局的（跨 App、用户、标签页和请求），不是每个 App 一份。打开、续租、关闭由工作区的 `runtime/open`、`runtime/renew`、`runtime/close` 完成，并绑定所有者、环境、工作区会话与租约代次。排空、保留 `opening`、构造、发布和释放由同一把独占的生命周期转换锁串行化：构造期间并发的打开/探测/关闭返回 `busy`（503），构造失败会先释放已创建的 Store 再把状态清为空闲。本地回归中 `live_stores` 与 `peak_active_stores` 始终不超过 1（见 `test_builder_v7.py`）；托管部署上的全局限制仍未验证。
- **租约栅栏与写入**：只有 2xx 动作结果才进入数据库比较交换（CAS）写入路径。最终租约检查与数据库提交或回滚共用同一个进程内切换锁；即使请求取消，已进入的事务也要先结清，才能切换 App。旧打开结果不能覆盖更新的租约；`runtime/close` 和 `runtime/renew` 也必须匹配所属 App。已用本地并发夹具回归验证，不代表跨进程或托管部署已经验收。
- **工作区会话、关闭与空闲兜底**：生成和恢复沙箱候选需要真实的工作区会话；缺少或错误的会话会在排空任何活动 Store 之前被拒绝，活动租约保持可用。前端在正常导航离开时通过已认证的 API 客户端发送 `runtime/close`（不把凭据放进 URL，也不使用未认证的裸 `fetch`）；关闭请求失败或页面直接关闭时，由服务端空闲计时器兜底释放（默认 60 秒，可用 `BUILDER_SANDBOX_IDLE_SECONDS` 调整开发环境值）。这里不保证关闭请求在导航瞬间一定完成，只保证成功时立即释放、失败时有界兜底。
- **Preview 租约状态**：沙箱 Preview 只在当前租约打开后才挂载动作桥；打开中、被其他工作区占用（busy）或租约过期时显示对应状态和重试按钮，而不是显示无法操作的预览。心跳续租使用最新一次成功的租约代次，重复重开会去重，组件卸载后迟到的租约会被立即释放。切换 Preview/Code 标签不会再次打开 Store。
- **历史 V5 修订**：V5 修订的摘要包含当时的完整策略（`max_concurrency=4`、`queue_timeout_s=1.0`，不含 `mount`），已按真实 V5 实现独立计算并在回归中验证。这类修订的源码、历史和导出保持可读，但因运行配置不同，执行会以 `409` 明确拒绝，需要基于它生成一个通过探测的新修订（经验证的重建）后才能运行；不会改写历史摘要。
- **隔离边界**：这是共享主机进程内的**应用级** Wasm 隔离，不是独立的操作系统、容器或 KVM，也不是每 App 一个网络端口。要求单 worker 开发后端；`WEB_CONCURRENCY=1` 本身不保证托管平台只有一个副本。部署不满足运行条件时，`runtime/close` 仍可释放已有租约。
- **运行配置**：`ENVIRONMENT` 决定项目绑定的环境标识；同一数据库中其他环境的请求无法读取、打开或调用该环境的沙箱项目。`GET /api/v1/builder/diagnostics/runtime` 仅向符合沙箱运行条件的管理员请求返回 `live_stores`、`peak_active_stores`、`stores_created`、`stores_disposed`、`teardown_ok`、`teardown_failed`、`rejected_busy`、`rejected_stale` 等计数器。

内置示例只接受服务端预设 ID。导入时检查 ZIP 和文件摘要、路径与解压大小，前端再次校验文件后在隔离框架中加载。简历服务保留在服务端，不随 ZIP 分发。私人简历副本支持编辑简历内容，但不允许 AI 改写受信任的应用源码，以免生成代码继承简历服务和下载权限。

## 本地开发

建议使用 Node.js 22、pnpm 和 Python 3.12。以下命令从仓库根目录开始，前后端分别在两个终端运行。

### 前端

```bash
cd app/frontend
pnpm install
pnpm dev --host 127.0.0.1
```

打开 Vite 输出的地址，默认是 <http://127.0.0.1:3000/>。开发环境默认将 `/api` 转发到本机 `8000` 端口；可通过 `BACKEND_PORT` 调整。仅启动前端不能完成登录、私人项目导入、生成或 PDF 导出。

### 后端

```bash
cd app/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -c ci-constraints.txt
# 先配置独立开发环境的数据库、身份认证和模型服务
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

`requirements.txt` 已包含 `wasmtime==49.0.0`（`ci-constraints.txt` 固定同一版本），沙箱解释器产物在 `app/backend/artifacts/quickjs-0.32.0.wasm`（附带 `interpreter.json` 的 SHA-256）。`wasmtime` 只在 Runner 首次加载时惰性导入，因此未启用沙箱的旧部署仍可启动。

[健康检查](http://127.0.0.1:8000/health) · [接口文档](http://127.0.0.1:8000/docs)。健康检查成功不代表登录、数据库或 AI 服务已配置完成。

| 配置项 | 用途 |
|---|---|
| `DATABASE_URL` | 开发用 PostgreSQL。需准备 `builder_projects`、`builder_records` 和简历相关表。使用 Alembic 时需单独配置迁移连接，不要对生产库运行本地迁移。 |
| `APP_AI_BASE_URL`、`APP_AI_KEY` | 服务端 AI 接口和凭据。应用生成使用 `deepseek-v4-pro`，简历模型可通过 `RESUME_AI_MODEL` 设置。 |
| `ENVIRONMENT` | 项目环境标识。新建或执行沙箱项目要求 `dev` 或 `development`。 |
| `WEB_CONCURRENCY` | 沙箱运行要求 1 个 worker；未设置时按 1 检查。Lambda、生产和多 worker 部署拒绝新建生成项目。 |
| `BUILDER_SANDBOX_IDLE_SECONDS` | 沙箱 Store 的空闲释放时间，默认 `60`。 |
| `RESUME_DRAFT_TTL_HOURS` | 草稿有效期，默认 `24` 小时。 |
| `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET` | 仅用于原有独立付费流程。回调地址为 `POST /api/v1/resume/webhook`。 |
| `RESUME_PRICE_CENTS`、`RESUME_CURRENCY` | 仅用于原有付费流程，默认 `500` 和 `usd`。 |

身份认证和后端配置见[后端开发指南](app/backend/README.md)。密钥只放在服务端环境或密钥管理中，不要提交 `.env`、凭据、真实简历或付款数据。

## 验证与维护

在 `app/frontend/` 中运行：

```bash
pnpm exec tsc -p tsconfig.app.json --noEmit
pnpm run lint
pnpm run build
node scripts/runner-check.mjs
node scripts/code-pane-check.mjs
node scripts/react-proof.mjs
tmp=$(mktemp -d) && node scripts/home-check.mjs "$tmp" && node scripts/lease-check.mjs "$tmp"
```

运行器检查使用模拟 DOM 和固定测试样例。代码树检查使用多层目录样例以及三个内置 ZIP 的实际文件，覆盖折叠状态、标签切换、源码一致性、二进制标识和版本变化。`home-check.mjs` 使用真实 Chromium：在同一个 1440×900 视口下用真实鼠标滚轮在吸附点之间逐步采样（正向与反向），从完整变换矩阵计算缩放幅度与旋转角，断言轨道连续横移、离开的卡片持续倾斜/下沉/缩小、进入的卡片抬升/回正/放大、主卡片始终唯一并跟随最近位置，并把 `f43996f` 的旧版 Gallery 与当前版本做同视口对比；同时覆盖起止端点、反向滚动、窗口缩放、键盘聚焦居中实际聚焦的卡片、点击每张卡片打开对应示例、Escape 后焦点恢复、窄屏与减少动态效果回退，以及提示词快捷按钮的顺序、只填入不提交和替换确认。旧版对比需要 Git 历史中的 `f43996f`（CI 使用 `fetch-depth: 0`），缺失时脚本会跳过并在输出中说明。`lease-check.mjs` 用可编程的客户端替身覆盖 Preview 租约状态：延迟打开（打开中不挂载动作桥）、初始 busy 后重试、过期恢复、打开期间切换项目只释放被放弃的租约、Preview/Code 切换不重复打开 Store、导航离开时通过已认证客户端发送关闭，以及卸载后迟到租约的释放。这些脚本不替代登录后的真实浏览器验证。

修改示例源组件后，在 `app/frontend/` 运行 `node scripts/package-starters.mjs` 可重新打包三个 ZIP，并同步前后端校验清单。该命令会覆盖现有归档；发布新版本前需考虑旧项目的校验兼容性。

在 `app/backend/` 中运行确定性、一次性的本地回归套件（临时 SQLite，不调用真实模型；需要已安装的 `wasmtime==49.0.0` 与 Node/Playwright）：

```bash
python test_builder_http.py   # 旧版 V2–V4 回归（浏览器隔离预览）
python test_builder_v5.py     # V5 沙箱契约与 Preview 交互（真实 Runner/Wasmtime/QuickJS）
python test_builder_v6.py     # V6 单一 Store 生命周期、V6-B01–B10 加固、提示词契约
python test_builder_v7.py     # V7 运行期回归：R01–R05、R08（生命周期转换、租约栅栏、会话、执行检查、真实 V5 摘要）
```

三个沙箱套件使用本地开发环境，覆盖强制沙箱新建、部署条件拒绝、切换和释放、租约写入以及历史版本读取。`test_builder_http.py` 使用专用夹具来测试已保存的浏览器模式项目，不代表产品允许新建这种项目。

以下集成检查会调用真实 AI 服务，可能产生用量：

```bash
python test_builder_local.py
python test_demo_pdf_local.py
```

前者检查生成、澄清、修改和失败恢复，浏览器启动回调由测试模拟。后者检查示例导入、草稿隔离和重复 PDF 导出。前端构建产物不包含后端、数据库及模型服务；本地构建与发布是独立操作。

[GitHub Actions 工作流](.github/workflows/builder.yml)运行上述确定性回归。本地沙箱测试使用单进程和一次性数据库，不应向生产数据库写入测试记录。
