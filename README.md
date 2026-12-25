# Draftline · AI Résumé Builder

**[Try the live demo →](https://jinqiu.pub.atoms.world/)**

Draftline is a full-stack web app built in Atoms from a series of prompts. Paste notes about work, projects, or education, and the app turns them into a one-page résumé. It only asks follow-up questions when it needs more information. Previewing and editing are free; PDF export uses a one-time payment per draft.

## Try the demo

1. Open [Draftline](https://jinqiu.pub.atoms.world/) and click **Try an example**. The button fills the text box with editable, fictional notes. Click again for a different example. Loading an example does not call the AI service.
2. Compare **Classic**, **Modern**, and **Editorial** using the six public-figure samples. **Preview** opens the full sample. **Select** applies only its layout, not the person's name, photo, or experience.
3. Click **Generate résumé**, answer any follow-up questions, and review or edit the draft. Choose a layout to see one preview, or leave the layout unset to compare all three using the same content.
4. **Download PDF** is unlocked after the server verifies payment for the draft. Checkout depends on the Stripe configuration of the deployed environment; a payment button does not mean live charges are enabled.

Use fictional information when testing the public demo. Notes submitted for generation are sent to the project's configured AI service.

## Stack and repository layout

| Path | Purpose |
|---|---|
| [`app/frontend/`](app/frontend/) | React, TypeScript, Vite, and Tailwind CSS; homepage, sample gallery, scroll effects, and résumé editor |
| [`app/backend/`](app/backend/) | FastAPI, SQLAlchemy, and Alembic; AI drafting, draft storage, Stripe payment verification, and PyMuPDF export |
| [`app/frontend/src/lib/resume/`](app/frontend/src/lib/resume/) | Ten fictional input examples, six gallery samples, and the résumé API and draft clients |
| [`app/backend/routers/resume.py`](app/backend/routers/resume.py) | Generation, follow-up questions, drafts, checkout, and export under `/api/v1/resume` |
| [`DESIGN.md`](DESIGN.md) | Visual direction and UI specifications |
| [`attachments/`](attachments/) | Project requirements and prompts from the Atoms iterations |

The AI produces one structured draft; the templates handle presentation. Switching layouts does not regenerate the content. A draft requires an access token; the draft ID alone is not enough. The server renders the PDF and asks the user to shorten content that cannot fit on one page rather than clipping it.

## Local development

Node.js 22, pnpm, and Python 3.12 are recommended. The frontend is enough to browse the homepage, layouts, and fictional examples. Generating, saving, and exporting a résumé require the backend and the relevant service configuration. Run these commands from the repository root.

**Frontend**

```bash
cd app/frontend
pnpm install
pnpm dev --host 127.0.0.1
```

Open <http://127.0.0.1:3000/> or the URL printed by Vite. Vite proxies `/api` to local port `8000` by default. If the backend runs on a different port, set `BACKEND_PORT` when starting the frontend.

**Backend** (in a separate terminal)

```bash
cd app/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
# Set the environment variables below using a development configuration.
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Health check: <http://127.0.0.1:8000/health>. API documentation: <http://127.0.0.1:8000/docs>. A passing health check does not verify database, AI, or payment configuration.

### Service configuration

| Environment variable | Purpose |
|---|---|
| `DATABASE_URL` | Development PostgreSQL connection for drafts, orders, and rate limits. Use a provisioned Atoms/FuncSea development database or apply the migrations in `app/backend/alembic/` to a separate local development database. The repository's `alembic.ini` does not contain a connection URL; supply the development URL to Alembic separately. Setting the app's environment variable alone does not configure migrations. |
| `APP_AI_BASE_URL`, `APP_AI_KEY` | Server-side AI endpoint and credentials. Set `RESUME_AI_MODEL` to override the default with a model supported by that endpoint. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Server-side Stripe test key and webhook signing secret. The webhook is `POST /api/v1/resume/webhook`. Checkout is unavailable without Stripe configuration. |
| `RESUME_PRICE_CENTS`, `RESUME_CURRENCY` | One-time export price and currency. The code defaults to `500` and `usd`. |
| `RESUME_DRAFT_TTL_HOURS` | Draft lifetime in hours. Defaults to `24`. |

Keep secrets in your local environment or the Atoms secrets configuration. Do not commit `.env` files, credentials, user résumés, or real payment data. Never point local migrations at the production database. See the [backend README](app/backend/README.md) for platform-specific details.

## Checks and deployment

```bash
cd app/frontend
pnpm run lint
pnpm run build
```

The build output in `app/frontend/dist/` contains the frontend only. Publishing static files or pushing the repository to GitHub does not deploy the database, AI, or Stripe services. When hosting on Atoms, verify generation, follow-up questions, and editing in **Preview** with fictional data. Use **Stripe Test** to check checkout and PDF export. Then, in the existing project, select **Publish → Update** and verify the published URL. Pushing to GitHub does not automatically update the live Atoms site.
