# Trying it out

## 1. Run it
On a computer with Node.js (current LTS) that can reach your model service (for FreeLLMAPI: the machine where `opencode` already works):

```bash
npm install
npm run dev -- --host -w @allegroscore/app      # development server, port 5173
# or a production build:
npm run build && npm run preview -w @allegroscore/app -- --host --port 4173
```

Open `http://localhost:5173` (or `:4173`) on that computer. For a phone or tablet on the same Wi-Fi, open `http://<that computer's address>:5173`.

Good to know on a phone over plain `http://` on your network:
- Playback and editing work. Some browser features are switched off on non-secure addresses: copying to the clipboard ("Copy as Markdown": use *Export journal* instead) and installing as an app. Both come with HTTPS when hosted.
- Sound only starts after you tap Play (phone browsers require it). The sampled piano (about 8 MB) is off by default on small screens; turn it on in File ▸ Score setup.
- The score reflows to a focus view with a bottom sheet for Prof. Large scores will be slower on a phone.

## 2. Connect Prof to a model
Nothing to install. In the app, click the model name under **Prof** (it says *Demo*), then:

| Field | Value |
|---|---|
| Model source | An OpenAI-compatible service |
| Address | `/llm/v1` (the app's own server forwards `/llm` to your model service, so the browser needs no cross-origin permission) |
| Key | your FreeLLMAPI key (the same one `opencode` uses) |
| Fast model | `auto` (or a model name from the service's model list) |
| Careful model | optional: a stronger model on the same service, for hard writing (see docs/PROF-MODEL.md) |

- The forwarding target comes from `LLM_TARGET`. Put it in `packages/app/.env.local` (not committed), for example `LLM_TARGET=http://192.168.1.138:3001`, or set it in the environment when starting the app. With neither set it defaults to `http://freellmapi:3001`, which only works where that name resolves; the IP address works from anywhere on your network.
- The key and model are saved in that browser only, never in a score file. Enter them once on each device.
- A phone does not need to reach the model service itself, only the computer running the app.
- Without a model Prof is a one-answer demo (Soprano 1, bars 5-6 of the Gloria example only).

## 3. What to expect from the free models
- Replies take 2-60 seconds. Free tiers are rate limited ("busy" / 429): Prof waits and retries a few times, then says so; try again shortly.
- Prof checks every option itself (bar lengths, range, theory rules) and retries once, so some requests return fewer options than asked for. A reply that is cut off mid-way ("ran out of room") is a known issue with some routes; ask again or pick another model.
- Quality varies by model and task. `docs/PROF-MODEL.md` has the benchmark and how to run it (`PROF_LIVE=1 ...`).

## 4. Things worth trying first
1. Select Soprano 1, bars 5-6 and press **Rework this**; compare the options on the score, hear them, accept one, undo it.
2. Select empty bars on one staff and press **Fill empty bars**; try **Harmonise** over a melody.
3. Mark a passage (Prof panel ▸ *Mark selection as passage*), give it its own style, add a note, then ask Prof again and read the journal.
4. Try touch entry (Notes tab), lyrics, tuplets, ties, cross-staff piano notes (Marks tab).
5. File ▸ **Print and parts…**: pick one instrument and print or save a PDF.
6. File ▸ **Save project** (keeps passages) versus **Export standard MusicXML** (plain file for other programs).

## 7. Using Gemini (or any other key) and where the key goes
- **In the app (daily use):** paste the key into the *Key* field of the model dialog. It is kept in that browser only. For Gemini, set the address to Google's OpenAI-compatible address (check Google's current documentation; it has been `https://generativelanguage.googleapis.com/v1beta/openai`) and give model names it lists. Because that address is on another site, either let the app's server forward it (set `LLM_TARGET` in `packages/app/.env.local` to that address without the `/v1beta/openai` part and keep `/llm/v1beta/openai` as the in-app address) or use it directly if the browser allows it.
- **For me to run the benchmark:** put the key, alone on one line, in `~/.config/allegroscore/gemini.key` (`mkdir -p ~/.config/allegroscore && chmod 700 ~/.config/allegroscore`, then create the file with `chmod 600`). Nothing reads it until you tell me to run the benchmark, and it never goes in the repository.
