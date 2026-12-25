# Draftline V7 — sandbox evidence, 2026-12-24

**Release blocked.** No publication, production configuration change, production inspection of records, migration or real payment. The project runtime reports `db_mode=single`. No claim of environment or cross-browser draft isolation is supported by this run.

## Test environments

V7 frontend build `index-CZd5m9g9`, studio `ResumeStudio-Dd_OpZHd`. Preview was visually inspected read-only. The separate functional run used this revision's FastAPI router, models, real PDF renderer and disposable file-backed SQLite with two independent HTTPS ASGI client cookie jars. This is a local test, **not** Atoms Development, staging or Production. Run from `app/backend` with `PYTHONPATH=. python ../docs/check_demo.py` in the project test environment with aiosqlite, HTTPX and backend dependencies installed. The test creates only temporary synthetic rows and discards the database. No raw credentials are included. API paths below are relative to `/api/v1/resume`.

## Environment boundary

| Environment / action | Expected | Actual | Verdict |
|---|---|---|---|
| Project V7: check reported database mode | Separate visitor data | Runtime: One database (single), **not isolated**. No independent console view available. | Fail |
| Preview/Production: compare actual server resource bindings | Distinct development and production targets | Backend reported ready; no separate deployment bindings available. Readiness is not proof. | Not verified |
| Preview: create uniquely labeled fixture and export once; inspect Development rows | Draft present, 10→9 | Not attempted against shared storage to avoid production writes. No Development marker or quota evidence. | Not verified |
| Production: read-only lookup for same fixture and quota | Both absent | No independent production read access; absence not established. | Not verified |
| Keys: compare environment binding metadata without values | Distinct credentials, no fallback | Binding metadata unavailable. No secret values requested, viewed or logged. | Not verified |
| Container, host, network and cross-tenant isolation | Official independent evidence | No such evidence reviewed. | Not verified |

## Application and export checks

| Environment / action | Expected | Actual | Verdict |
|---|---|---|---|
| Preview: visually inspect home without submitting | Existing editor entry and gallery, no paid claim | Hero, input, example, layouts and gallery visible; no paid claim | Pass |
| Preview: generate, edit, download automatically and use Download again | No redirect; current one-page PDF; 10→9→9 | No disposable isolated Preview database; browser save, progress state, displayed count and fallback not observed | Not verified |
| Preview: reload, second tab, separate browser profiles, last-use race | Same browser shares quota, separate browser starts at 10, only one final grant | Not exercised in real browsers or deployed PostgreSQL | Not verified |
| Local: POST demo-session, GET config in A/B, POST draft for own fixtures | 200, 10 each, authorized reads | 200; secure, HttpOnly, SameSite=Lax; A=10, B=10; both reads 200 | Pass |
| Local: PUT draft and POST export A; inspect actual response with PyMuPDF | One page with updated name, A=9 B=10 | 200/200, PDF signature, one page, edited name present; 10→9 and 10→10 | Pass |
| Local: same successful export ID again, then B exports own draft | A unchanged, B decremented | 200, 9→9; 200, 10→9 | Pass |
| Local: expired fixture, unavailable layout, simulated renderer overflow | Reject without consumption | 410, 422, 422; A remained 9. Overflow exception injected, not natural overflow. | Pass |
| Local: eight new POST exports alternating A drafts | 9→1 | Eight 200 responses, 9→1 | Pass |
| Local: two concurrent new attempts with one remaining, then another new attempt | One PDF only; further attempts blocked | 200/429, 1→0; next 429 with exhaustion message; replay of first ID 200, 0→0 | Pass |
| Local: edit and retrieve after exhaustion | Remain editable | PUT 200, POST 200; updated location retained | Pass |
| Local: query test ledger, paid flags and orders; restore paid gate in test process | 11 combined uses, no payment changes, unpaid denied | 11 uses, zero paid rows, zero orders, paid-mode export 402; free path uses no Stripe service or key. Browser network not captured. | Pass |
| Preview: independent assessment of cross-profile draft read, edit, delete and export rejection | No disclosure, mutation or quota change | No cross-profile authorization probes performed. No HTTP or before/after evidence for that boundary. | Not verified |

**Scope:** Local positive ownership, expiry, layout checks, storage, idempotency and quota enforcement were demonstrated. Successful HTTP PDF delivery does not prove browser file saving, isolation of user drafts or infrastructure isolation. The cookie is an anonymous allowance, not proof of identity. The editor retains the last successful file in memory; server replay is bound to the same saved content and layout.

## Release prerequisites

Obtain owner-confirmed separate Development and Production database bindings, and verify separate environment key bindings by metadata only; missing production overrides or test fallback do not qualify. Obtain approved independent authorization evidence and repeat the browser acceptance checks on isolated Development. Confirm fixture presence there and absence via authorized read-only Production access. Record results without secrets before reconsidering release. No staging result substitutes for Production proof. Owner-supplied references: [Database](https://help.atoms.dev/en/articles/12129562-database), [Keys and secrets](https://help.atoms.dev/en/articles/12129564-keys-and-secrets); these links are not evidence of this project's settings.
