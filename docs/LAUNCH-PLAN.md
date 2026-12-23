# Launch plan: a new Cloudflare account and the companion app

Written 2026-12-23. This is a plan; nothing in it is built yet. It goes as far as **a new person can sign in, connect their AI and install the companion on a fresh computer without help**. Charging money comes after that.

**Decided 2026-12-23:** Claude and Gemini only; no ChatGPT for now. Claude is built first. The owner checks the vendors' rules before any release.

## The rules everything follows

1. **Plain English.** No error codes on their own, no terminal, no copying and pasting, no creating files.
2. **Every problem says three things:** what happened, what it means for you, and one button or step that fixes it.
3. **If we can check it, we check it,** and every check has an automated test that breaks the thing on purpose.
4. **We never see anyone's AI password or sign-in.** People sign in to Claude or Google in those companies' own screens.
5. **Built for many users from the first day,** even while there are three.
6. **The editor works without any AI.** A broken AI link never blocks writing music.

**Progress:** stages 1 to 3 are built and work on one computer (2026-12-23); nothing has been published, and the connector has not yet been tried with Claude itself. Of stage 4, only chat through the existing terminal-installed helper works on the hosted site; there is no tray app or installer yet. The list for stage 5 is in [REHEARSAL.md](REHEARSAL.md). See [DEPLOY.md](DEPLOY.md). A domain is not needed to start.

## Using people's own AI subscriptions: what the two vendors allow

Read on their own pages, 2026-12-23. This is my reading, not legal advice, and it can change.

| | Connector (chat happens in the AI's own app) | Companion (chat inside AllegroScore) |
|---|---|---|
| **Claude** | Fits. Anyone can [add a custom connector](https://claude.com/docs/connectors/building) with no review by Anthropic. | **Unclear.** A user may sign in to the unmodified Claude Code with their own plan, but products running it must accept the Commercial Terms, and Anthropic [does not permit routing requests through plan credentials for users](https://code.claude.com/docs/en/legal-and-compliance). Ask Anthropic in writing before selling this. |
| **Gemini** | Antigravity accepts custom servers. The Gemini app: not checked. | Fits for Antigravity: [wrapping the unmodified tool in another interface is allowed](https://antigravity.google/terms). Never use its sign-in outside it, or share one plan between people. |

**What this means for the design:** the connector is the base that every user gets (nothing to install, works on tablets and phones). The companion adds chat inside the editor, switched on per AI company only where their rules allow it. Each company sits behind the same small interface, so one saying no removes one option and nothing else.

## How it fits together

| Piece | What it does | Ready for many users because |
|---|---|---|
| Web app | The editor, served by a Cloudflare Worker | Static files, no per-user server |
| Sign-in | Google first, Apple later, handled by our own server code | Every person gets our own ID; Google and Apple are just ways of proving it is them |
| Accounts database (Cloudflare D1) | People, invitations, what each may use | "May this person do this?" is answered in one place. Today: invited testers. Later: paid plans |
| One "switchboard" per person (Durable Object) | Passes messages between their editor, their AI and their companion | One person's traffic cannot reach or slow another's |
| File storage (R2) | Sound bank now; saved scores later | Every file is filed under the owner's ID |
| Connector | The address people add to Claude or Antigravity | Each connection is signed in and tied to one person |
| Companion | Small desktop app for chat inside the editor | Signs in to the same account; nothing to configure |

We do **not** use Cloudflare Access (suggested on 22 December): it is free for only 50 people and would have to be replaced.

Also from the start: a **test copy and a live copy**, deployed by one command; a **version number** on the messages between app, server and companion, so an old companion says "please update" instead of failing strangely; limits on how fast one account can call us; and a record of failures that contains no music and no chat.

## Setting up: what a new user sees

1. Go to the website. **Continue with Google.**
2. "Which AI do you have?" Claude, Gemini, or none for now.
3. **Connect.** One button opens their AI's own settings page, with a picture showing where to click. The page waits and turns green by itself when the connection arrives.
4. Optional: "Chat inside AllegroScore" downloads the companion. They double-click, click **Sign in**, and it links itself.
5. A test message is sent and answered. "You're ready."

The AI companies do not let us add a connector for someone, so step 3 will always need a few clicks. We can copy the address for them with one button.

## The companion

- An icon by the clock (Windows) or in the menu bar (Mac). **Green** working, **amber** needs you, **red** not working, with one sentence on hover.
- A small window: status, "Check again", "Fix this", "Turn off", and "Send a report" (shows exactly what will be sent first).
- Starts with the computer, updates itself, uninstalls cleanly.
- Installs or finds the AI company's own tool, and opens that company's sign-in. It never reads the sign-in.
- Proposed build: Tauri (small desktop apps), reusing the existing helper code. To be proved early on all three systems.

## Built-in checks

The same list runs in the website ("Check my setup") and in the companion.

| Problem | What the user is told (draft) |
|---|---|
| No internet | "You're offline. You can keep writing; chat will return when you're back." |
| Signed out of AllegroScore | "Please sign in again." [Sign in] |
| AI never connected | "Your AI isn't connected yet." [Connect] |
| Companion not running | "The companion app isn't running." [How to open it] |
| Companion out of date | "An update is ready." [Update] |
| AI tool missing | "Claude isn't installed on this computer." [Install it] |
| AI tool signed out | "Please sign in to Claude." [Sign in] |
| Plan limit reached | "You've used your Claude allowance for now. It resets at (time)." |
| Work or school computer blocks us | "This network is blocking the connection." [What to tell your IT person] |
| Fault at our end | "Something's wrong on our side. Your music is safe on this computer." |
| Browser blocks sound | "Click here to turn sound on." |

## The stages

Each stage ends with something you can try.

| Stage | What gets built | You can then |
|---|---|---|
| **0. Decisions and accounts** | Nothing to build (list below) | |
| **1. Online and signed in** | Deploy command for test and live; editor and sound bank on Cloudflare; Google sign-in; invitation list; user IDs and database | Use it from any computer or tablet |
| **2. Checks and messages** | The checking system, plain-English messages, "Check my setup", failure records | Unplug things and read what it says |
| **3. Connector** | Remote server with its own sign-in; per-person switchboard; setup steps 1 to 3 and 5 | Ask your Claude about the score open in your browser |
| **4. Companion** | Tray app, chat in the editor, installers, updates, Claude first, then Antigravity | Chat inside AllegroScore with no terminal |
| **5. Fresh-start rehearsal** | A written and scripted install into an empty Cloudflare account; a clean Windows PC and Mac; fix everything that needed help | Hand it to a musician and watch without speaking |

**Proving it scales, cheaply:** tests with many pretend users at once, including one trying to read another's score or chat.

**What I can and cannot test:** I can test the server and website here, and automated builds on GitHub can test the companion on Windows and Mac machines. How the icon looks, the install warnings and the sign-in screens need a person on a real Windows PC and Mac.

## Before anyone pays (not in this plan's stages)

Keeping each account's scores apart in a shared browser; cloud saving (today a score lives in one browser, which is too fragile to charge for); Apple sign-in; payments, probably through a service that handles VAT for you (not researched); terms and a privacy notice; a security test by someone independent; licence notices for Verovio and the sounds, and a source for every technique entry; written answers from the AI companies; a support route.

## Stage 0: what only you can do

1. **New Cloudflare account** with a separate email, two-step sign-in on, and R2 turned on (it may ask for a card).
2. **A name and a domain.** Get it before testers connect: the address goes into their AI settings and into Google's sign-in screen, so changing it later means everyone sets up again.
3. **Google sign-in:** a Google Cloud project (free). I will give you the clicks one at a time.
4. **Ask Anthropic** about the companion (contact sales) before any release. I can draft it. It can take a long time, so send it early.
5. **Decide whether the code stays public.** It is public on GitHub now, so anyone can copy an app you mean to sell.
6. **Which computers your users have.** The plan assumes Windows and Mac.

**Costs I know of:** a domain (yearly); Apple's developer programme (US$99 a year, needed for Apple sign-in and a Mac app that opens without warnings); signing the Windows app (price not checked). Cloudflare's free plan should cover testing; expect its paid plan once there are real customers.
