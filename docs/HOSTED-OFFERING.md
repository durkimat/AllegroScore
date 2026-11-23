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
