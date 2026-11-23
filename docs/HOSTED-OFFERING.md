# Hosted offering (backlog)

Status: **backlog, captured from discussion. Not scheduled.** The intended product is a hosted service: people use AllegroScore in a browser (desktop, tablet, phone)
with an account, and their scores and Prof usage live on our infrastructure. Today the app is local-first (a static web app that autosaves to the browser).

## What "hosted" implies
| Area | Needs |
|---|---|
| Hosting | Somewhere to run the web app (static assets, CDN), an API server, a database, file/object storage, and the AI proxy. Environments for development, staging and production. |
| Accounts | Sign-up and sign-in (email and social/SSO options), password reset, sessions, account deletion and data export. Prefer a mature identity provider over building our own. |
| Cloud save | Scores stored per user (MusicXML plus metadata), version history, conflict handling between devices, offline editing that syncs later (PWA), sharing links with view or edit rights later. |
| Prof service | The AI proxy: keys stay on the server, per-user rate limits and usage metering, model routing, caching, logging for quality review (with consent). See `docs/PROF-DESIGN-NOTES.md` for the open model/hosting question. |
| Billing | Plans and limits (for example free tier with capped Prof use), payment provider, invoices, trials. Metering must be accurate enough to bill on. |
| Privacy and legal | Users' compositions are personal data and creative work: terms of service, privacy policy, data-protection rules (for example GDPR), clear ownership of user scores, and a position on whether scores are ever used for training (default: no, unless opted in). Cookie and consent handling. |
| Operations | Monitoring, error reporting, backups and restore tests, security updates, incident process, cost dashboards (AI use will be the main cost). |
| Licences | Verovio (LGPL), soundfonts, technique-library sources and every dependency must allow commercial hosting. Record each licence (see AGENTS.md). Get legal review before launch. |
| Support | A way for users to report problems and get help; analytics that respect privacy. |

## Security testing (required before a public cloud release)
Backlog, but a hard gate for launch:
- **Independent penetration testing** of the application (web app, API, authentication and session handling, file upload/import paths, the AI proxy) and of the infrastructure, by a qualified third party, with fixes retested.
- **Code security review** and automated checks in CI (dependency and licence scanning, static analysis, secret scanning).
- Specific areas to cover from the start of design: untrusted file import (MusicXML/.mxl parsing already has size limits and loud failures; fuzz it), access control between users' scores, rate limiting and abuse of the AI endpoint (including prompt-injection through score content), account takeover and password reset flows, payment/webhook integrity, and data export/deletion.
- A vulnerability-reporting process, and a re-test cadence after major changes.
Until then: keep imports strict, never trust client data on the server, and treat all file content and AI replies as untrusted input (already how `applyNotation` and the importers behave).

## Design constraints to honour from now on
1. **Keep the core UI-free and storage-agnostic.** The score model, commands, MusicXML I/O and validator already run in a browser, a Worker and Node. Cloud save should plug in
   behind a small storage interface (local autosave today, server later), not be woven into the editor.
2. **Never put secrets in the client.** AI provider keys and billing secrets live on the server only (already a rule in AGENTS.md).
3. **Stable IDs and a command log make sync possible.** Every edit is a serialisable command with stable IDs, which is a good basis for syncing, history and (much later) collaboration.
4. **Treat the autosave format as the interchange format.** Files saved locally, in the cloud and exported are all MusicXML, so users are never locked in.
5. **Plan for a `server/` package** (auth, storage, AI proxy, metering) when this work starts; the placeholder is already in the architecture sketch in PLAN.md.

## Open questions for later
- Which platform to host on, and whether to use managed services (database, auth, object storage) or run our own.
- Pricing and plan structure, and what the free tier includes.
- Single-tenant simplicity versus organisation accounts (schools, choirs, teachers), which links to the mentored-learning idea.
- Whether an installable PWA and/or a desktop wrapper is offered alongside the website.
- How much of the editor works fully offline.

## When to schedule it
After the editor and Prof are good enough to be worth paying for (playback, Prof proposals with the technique library, a stable file format). A thin first step could be: accounts plus cloud save plus the AI proxy on one provider, with generous limits for a closed beta.


## Export tiers

Two export kinds exist: **standard** (plain MusicXML/.mxl, no AllegroScore data or IDs) and **full** (keeps style, passages, decision log, IDs). For now both are open to everyone. In the hosted product full export is expected to be restricted (plan or entitlement); the app already routes it through `AppModel.exportPolicy.full`, so the gate is one flag plus server-side entitlement. Note full files are the user's own data: restricting them needs a clear policy (e.g. cloud project storage remains complete; only file download is limited).


## Commercial model hosting (backlog, decided 2026-11-23 to schedule later)
Users do not bring their own model key. Outline to design when this is scheduled:
- **Own backend** holds the provider key(s); the app already sends Prof requests through its own `/llm` route, so the key never reaches the browser. The backend adds accounts, per-user rate limits, hard monthly caps and usage metering.
- **Pricing**: subscription tiers with an included monthly allowance of Prof requests, a small free tier, optional top-up packs; bring-your-own-key only as an optional power-user setting. Set prices from measured cost per request (about 2,000-6,000 tokens per request in the 2026-11-23 benchmark), not guesses.
- **Cost control**: route simple requests ("explain", "check") to a cheaper model and hard ones (harmonise, fill bars) to a stronger one; cap output length; cache the technique library prompt where the provider supports it; the compact notation already keeps requests small.
- **Not the free router**: free tiers usually restrict commercial use, have no reliability promises and can vanish.
- **Privacy and terms**: users' music goes to a third-party model provider. Choose one whose terms exclude training on customer data; privacy notice and terms of service; part of the pen-test and privacy launch gate.
- **Later option**: self-host an open-weight model if volume justifies renting GPUs (the app talks to one provider interface, so this is a swap).
