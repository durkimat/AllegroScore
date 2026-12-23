# Fresh-start rehearsal

Run this before handing AllegroScore to anyone else: a new Cloudflare account, a computer that has never run it, and a person who is not a technologist. Watch without helping. Every place they stop is something to fix.

Use the test copy. Nothing here has been run for real yet.

## You (once)

1. Follow [DEPLOY.md](DEPLOY.md) steps 1 to 4 in an empty Cloudflare account. Write down anything that did not match the words on screen.
2. Open `/healthz`: every part says true.
3. Invite the tester (**File ▾ → Invite people…**).

## The tester (say only "here is the address")

| Step | It passes when |
|---|---|
| Sign in with Google | The editor opens. |
| Write two bars, play them | They hear sound. |
| **Help → Check my setup** | Every line makes sense to them. |
| Connect Claude (**Settings → Assistant**) | The panel turns green without help. |
| Ask Claude for an idea about some bars | An option appears in the app; they can hear it and accept it. |
| Close the browser, open it next day | Still signed in, score still there, Claude still connected. |

## Break it on purpose

| Do this | They should be told |
|---|---|
| Turn off the internet | That they are offline and can keep writing. |
| Close AllegroScore, then ask Claude about the score | Claude says to open it. |
| Open AllegroScore in a second tab | The first says Claude moved to the other. |
| **Remove Claude's access**, then ask Claude | Claude asks to connect again. |
| You remove them from the invitation list | They are signed out, and Claude is refused. |

## Also note

- Exactly where Claude's screens differ from the words in **Settings → Assistant**.
- Whether a free Claude account can do it.
- How long from opening the address to the first idea.
