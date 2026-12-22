# Hosting for testing: Cloudflare's free tier (researched 2026-12-22)

Status: research only; nothing is deployed and no account exists. It answers "can we test a hosted copy for free?", not the full product in [HOSTED-OFFERING.md](HOSTED-OFFERING.md).

## Short answer

Yes. A private test copy fits the free plan with one change: the sound bank is too big to ship with the app and has to be stored separately. No domain name is needed.

## What we would put where

| Piece | Where | Why |
|---|---|---|
| The app (about 28 MB without the sound bank, under 200 files) | [Workers static assets](https://developers.cloudflare.com/workers/static-assets/) | Cloudflare now says to start new sites there rather than on [Pages](https://developers.cloudflare.com/pages/). Static requests are free and unlimited. |
| Sound bank (40 MB) | [R2 storage](https://developers.cloudflare.com/r2/pricing/), served by the same Worker | Single files are [capped at 25 MiB](https://developers.cloudflare.com/workers/platform/limits/). R2's free tier is 10 GB and it charges nothing for downloads. |
| Prof's requests to a model | The same Worker, forwarding `/gemini/…` | Free: 100,000 requests a day, 10 ms of processing each; [time spent waiting for the model does not count](https://developers.cloudflare.com/workers/platform/limits/). |
| Keeping it private | [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) on the `workers.dev` address | Free for up to 50 people; testers sign in with a [code sent to their email](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/). |

Serving large files through Cloudflare's CDN without one of their storage products is [against the free-plan terms](https://www.cloudflare.com/service-specific-terms-application-services/); putting the sound bank in R2 is the route they name.

## What changes for a tester

- **Scores stay in their own browser.** There are no accounts or cloud save yet. Nothing is uploaded, except what a Prof request sends to the model.
- **Prof needs a model reachable from the internet.** Your FreeLLMAPI router at home is not. The simple route: the built-in demo works with no model, and a tester who wants real answers enters their own Gemini key in the app. Exposing the home router through a Cloudflare Tunnel is possible but needs a domain of your own, and opens a way into your network; I would not do it for testing.
- **https comes with it,** so a MIDI keyboard works, and the self-signed certificate becomes unnecessary.
- **"Your Claude"** (the local tool server) will refuse a hosted address until that address is listed in `ALLEGROSCORE_APP_ORIGINS`. Browsers may also ask permission for a public page to reach your own computer. Neither is tested.

## Risks and unknowns

- **Long Prof answers.** Cloudflare has a [125-second wait limit](https://developers.cloudflare.com/fundamentals/reference/connection-limits/) between its network and an origin server. Its documentation does not clearly say whether a Worker waiting on a model is affected, and our app does not stream replies. Needs a test with a slow request.
- **Terms.** The self-serve agreement forbids offering ["a virtual private network or other similar proxy services"](https://www.cloudflare.com/terms/). A Worker that only forwards our own app's model requests is, I believe, ordinary use, but that is not legal advice.
- **No guarantees.** Free services can be limited or withdrawn.
- **Sharing further** needs the licence check first: Verovio (LGPL) notice and source link, the sound credits, and the technique-library entries whose sources state no licence. A handful of invited testers is low risk; a public address is not the same thing.

## What it would take

Me: a Worker script and configuration, the sound bank served from R2, a one-command deploy, and a local test of all of it before anything goes live.

You: create a free Cloudflare account, turn on R2 (Cloudflare may ask for a payment card even on the free tier; I have not checked), and sign in once from your PC with `npx wrangler login`, so no password or token passes through this chat.

## Alternatives not researched

Other static hosts and small cloud servers would also work. Cloudflare is worth trying first because downloads are free and the access control needs no code.
