# Putting AllegroScore on Cloudflare

One command publishes the site and checks it. The steps before it are things only you can do, and you do them once. Do steps 1 to 3 in order.

**Status:** tried end to end on one computer with Cloudflare's local runtime and a stand-in for Google (`node e2e/hosted.e2e.mjs`). Not yet run against a real Cloudflare account, so expect the first run to show up something.

## 1. A Cloudflare account

1. Go to <https://dash.cloudflare.com/sign-up> and create the new account. Turn on two-step sign-in in your profile.
2. In the left menu open **R2 Object Storage** and turn it on. It may ask for a payment card.
3. Open **Workers & Pages**. If it asks you to choose a `workers.dev` name, choose one: it becomes part of your site's address.

## 2. Publish

On this computer, in the AllegroScore folder:

```
npm run deploy:test
```

- A browser window opens. Sign in to the **new** account and press Allow. (If your personal account is already signed in there, use a private window.)
- It shows which account it found and asks you to type `yes`.
- It creates the database and storage, uploads the app, and prints your site's address.
- When it asks for your settings, you can press Enter to skip the Google ones for now.

## 3. Google sign-in

At <https://console.developers.google.com/auth/overview>, signed in with your Google account. Google changes this screen from time to time; these labels are from their help pages, read 2026-12-23.

1. Create a project if asked, then **Get started**. App name: AllegroScore. Audience: **External**.
2. Open **Clients**, then **Create client**. Application type: **Web application**.
3. Under **Authorised redirect URIs** add the address the publish command printed, exactly. It ends `/auth/google/callback`.
4. **Create**. Keep the window open: Google shows the Client secret in full **only once**.

## 4. Finish

Run `npm run deploy:test` again. Give it your Google email address, the Client ID and the Client secret when it asks (the secret does not show as you type). It finishes with a list; every line should say `OK`.

Open the address, press **Continue with Google**, and you are in. To let someone else in: **File ▾ → Invite people…**.

## 5. Connect your Claude

In AllegroScore open **Settings → Assistant** and follow the three steps there: copy the address, add it in Claude as a custom connector, press **Allow**. The panel turns green by itself. Then ask Claude about the score you have open. **Remove Claude's access** in the same place takes it back.

This has been tried with a stand-in that does what Claude does, **not yet with Claude itself**: it needs a published site, because Claude connects from Anthropic's computers.

## Later

- **New version:** run `npm run deploy:test` again. When you are happy, `npm run deploy:live` publishes the separate live copy (it needs its own redirect address added in step 3).
- **Is it working?** Open `/healthz` on your site. It lists each part as true or false.
- **Something wrong for a user?** **Help → Check my setup** says what is wrong in plain English. Problems they send you appear under **Invite people…**.
- **Home server:** unchanged. It has no accounts and needs none of this.

## Not there yet

- Your own domain name (get it before testers connect their AI: see [LAUNCH-PLAN.md](LAUNCH-PLAN.md)).
- The companion **app** (stage 4). Chat inside AllegroScore already works on the hosted site with the helper program (**Settings → Assistant → Chat inside AllegroScore instead**), but installing it needs a terminal. The home server's model routes are not available on the hosted site.
- Scores are kept in each browser, not per account: two people sharing a browser see the same score.

## For developers

The server is `packages/server` (Cloudflare Worker; accounts in D1, sound bank in R2, one Durable Object per person relaying between their browser and their Claude, connector sign-in in KV). Dependencies: `@cloudflare/workers-oauth-provider` and `@modelcontextprotocol/sdk` (both MIT) run in the Worker; `wrangler` and `@cloudflare/workers-types` (MIT or Apache-2.0) are development only.
