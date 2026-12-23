# Hosting for testing: Cloudflare's free tier (researched 2026-12-22)

Superseded in part by [LAUNCH-PLAN.md](LAUNCH-PLAN.md) (its own sign-in replaces Cloudflare Access).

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
- **Prof is the tester's own assistant.** Decided 2026-12-22: the hosted app concentrates on people connecting their own Claude (or Gemini) subscription, through a remote MCP server (below). A local model router is not carried over; a model API key in the app stays an optional extra.
- **https comes with it,** so a MIDI keyboard works, and the self-signed certificate becomes unnecessary.

## Connecting a tester's Claude: a remote MCP server

Viable, and the better design: nothing to install on the tester's computer. Checked 2026-12-22.

- **Claude** takes [custom remote connectors](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp) on Free (one connector), Pro, Max, Team and Enterprise, in claude.ai, the desktop and mobile apps, and [Claude Code](https://code.claude.com/docs/en/mcp). The server must be on the public internet on port 443, speak [Streamable HTTP](https://claude.com/docs/connectors/building), and normally use OAuth. A tool call may take up to 240 seconds. The connection comes from Anthropic's servers, so it cannot reach the home server.
- **Gemini:** [Gemini CLI supports remote servers with OAuth](https://geminicli.com/docs/tools/mcp-server/), but its documentation carries a notice that for some personal accounts it was replaced by Antigravity CLI in June 2026, while another page still describes subscription sign-in. I found nothing saying the Gemini chat app can connect to a custom server. Check this before promising Gemini.
- **Cloudflare:** [remote MCP servers run on Workers](https://developers.cloudflare.com/agents/guides/remote-mcp-server/), with an OAuth provider library and sign-in through email code or Google. To pass an option from Claude to the tester's open browser tab, a [Durable Object](https://developers.cloudflare.com/durable-objects/platform/pricing/) per tester would relay between them; these are on the free plan (100,000 requests a day).
- **Our terms stay as before:** the tester signs in to Claude in Claude. AllegroScore never sees that login or sends requests on their subscription.

The tools themselves already exist in `packages/mcp`; what is new is serving them over HTTPS with sign-in, and the relay to the browser. The MCP and sign-in addresses must sit outside the Access login that hides the rest of the test site, protected by their own OAuth.

## Risks and unknowns

- **Long Prof answers.** Cloudflare has a [125-second wait limit](https://developers.cloudflare.com/fundamentals/reference/connection-limits/) between its network and an origin server. Its documentation does not clearly say whether a Worker waiting on a model is affected, and our app does not stream replies. Needs a test with a slow request.
- **Terms.** The self-serve agreement forbids offering ["a virtual private network or other similar proxy services"](https://www.cloudflare.com/terms/). A Worker that only forwards our own app's model requests is, I believe, ordinary use, but that is not legal advice.
- **No guarantees.** Free services can be limited or withdrawn.
- **Sharing further** needs the licence check first: Verovio (LGPL) notice and source link, the sound credits, and the technique-library entries whose sources state no licence. A handful of invited testers is low risk; a public address is not the same thing.

## What it would take

Me: a Worker script and configuration, the sound bank served from R2, the remote MCP server with sign-in and the relay, a one-command deploy, and a local test of all of it before anything goes live. The MCP part is the larger half.

You: create a free Cloudflare account, turn on R2 (Cloudflare may ask for a payment card even on the free tier; I have not checked), and sign in once from your PC with `npx wrangler login`, so no password or token passes through this chat.

## Alternatives not researched

Other static hosts and small cloud servers would also work. Cloudflare is worth trying first because downloads are free and the access control needs no code.
