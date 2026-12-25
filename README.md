# Draftline · AI 应用构建器

Draftline 可以根据自然语言生成 HTML、CSS 和 JavaScript，也可以把现有示例复制为私人项目。在工作区里，你可以向 Agent 提出修改要求，在 **Preview** 中运行应用，在 **Code** 中查看同一版本的源文件。

[访问已发布站点](https://jinqiu.pub.atoms.world/) · [设计说明](DESIGN.md) · [后端开发指南](app/backend/README.md)

本文描述仓库中的实现，已发布站点可能仍是较早版本。

## 从哪里开始

| 目标 | 操作 | 是否调用 AI |
|---|---|---|
| 从想法开始 | 在首页输入需求，点击 **Build my app** | 提交后调用 |
| 试用示例提示词 | 点击 **Calculator**、**Résumé Builder** 或 **Snake**，再编辑输入框中的文字 | 只填入文字，不调用 |
| 体验现成应用 | 在 **Prebuilt apps** 中点击 **Preview**，可全屏或在新标签页打开 | 打开示例不调用 |
| 复制现成应用 | 在预览侧栏点击 **Open in editor**，按提示登录 | 导入源码不调用 |

例如，可以输入：“做一个种子发芽记录工具，保存批次名、播种数和发芽数，计算发芽率，并拒绝播种数为零的记录。”生成后，再要求“给刚才的每个批次增加达标标记，发芽率达到 73% 就算达标”。

私人项目需要登录，可在 **My projects** 中重新打开。示例提示词与现成应用是两条不同路径：前者提交后生成新代码，后者直接导入版本固定的源码，不复制公开示例中的历史记录、最高分或简历草稿。

## 工作区

- **Agent conversation**：模型结合当前请求、已有源码、已确认需求和近期对话生成公开计划。明确的请求会继续生成；缺少关键决定时先提问；超出运行环境能力时说明原因。回答澄清问题会继续当前项目。
- **Preview**：默认打开。新代码通过后端校验后，先在禁止写入记录的隔离环境中尝试启动。校验或启动失败时保留上一个已保存版本。`Preview loaded` 只表示预览已加载，不代表功能已经过测试。
- **Code**：左侧按真实路径展示文件树，右侧显示所选文件的完整路径和只读内容。文件夹默认全部展开，排在文件之前；可点击或用键盘切换。优先打开 `index.html`，否则选择可读文件。二进制文件只显示标识，不按源码展示。

切换标签页会保留当前工作区的文件选择和文件夹展开状态，不会触发生成或重启预览。文件树不虚构目录：目前生成器输出 `index.html`、`styles.css` 和 `app.js`，内置 ZIP 也使用扁平路径，因此这些项目通常只显示根目录文件。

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
python -m pip install -r requirements.txt
# 先配置独立开发环境的数据库、身份认证和模型服务
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

[健康检查](http://127.0.0.1:8000/health) · [接口文档](http://127.0.0.1:8000/docs)。健康检查成功不代表登录、数据库或 AI 服务已配置完成。

| 配置项 | 用途 |
|---|---|
| `DATABASE_URL` | 开发用 PostgreSQL。需准备 `builder_projects`、`builder_records` 和简历相关表。使用 Alembic 时需单独配置迁移连接，不要对生产库运行本地迁移。 |
| `APP_AI_BASE_URL`、`APP_AI_KEY` | 服务端 AI 接口和凭据。应用生成使用 `deepseek-v4-pro`，简历模型可通过 `RESUME_AI_MODEL` 设置。 |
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
```

运行器检查使用模拟 DOM 和固定测试样例。代码树检查使用多层目录样例以及三个内置 ZIP 的实际文件，覆盖折叠状态、标签切换、源码一致性、二进制标识和版本变化。它们不替代登录后的浏览器验证。

修改示例源组件后，在 `app/frontend/` 运行 `node scripts/package-starters.mjs` 可重新打包三个 ZIP，并同步前后端校验清单。该命令会覆盖现有归档；发布新版本前需考虑旧项目的校验兼容性。

在 `app/backend/` 中可按需运行以下集成检查。它们使用临时 SQLite 数据库，但会调用真实 AI 服务，可能产生用量：

```bash
python test_builder_local.py
python test_demo_pdf_local.py
```

前者检查生成、澄清、修改和失败恢复，浏览器启动回调由测试模拟。后者检查示例导入、草稿隔离和重复 PDF 导出。前端构建产物不包含后端、数据库及模型服务；本地构建与发布是独立操作。
