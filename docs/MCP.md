# Using AllegroScore from Claude, Codex or Gemini (tool server and skills)

The AllegroScore **tool server** lets an AI assistant you already use (Claude Desktop, Claude Code, Codex, Gemini CLI) work on your scores with the technique library and the engine's checks. You sign in to that assistant yourself with your own plan; AllegroScore never sees your login and is not a "sign in with Claude" feature. (Anthropic's terms do not allow an app to take a subscription login or route requests through it: see https://code.claude.com/docs/en/legal-and-compliance.) The assistant does the musical thinking; the server does the exact work: reading and writing notation, rule checks, analysis, the library.

Aimed at a computer or tablet with the assistant's app open beside AllegroScore. Phones are not supported: the server runs on your computer, and the web and phone Claude apps cannot reach a local server.

## Easiest setup: the steps are in the app
## Chat inside AllegroScore (the helper)

A small program on your computer starts your own Claude for the app, so you type to it in the Prof panel. You need Node and Claude Code, signed in (`claude`, once). **Settings > Assistant** shows the command for your app; it is:

```
curl -fsSL -o ~/allegroscore-mcp.mjs http://YOUR-APP/downloads/allegroscore-mcp.mjs && node ~/allegroscore-mcp.mjs autostart --allow http://YOUR-APP
```

`autostart` installs a systemd user service (Linux) that runs now and at each login; `helper --allow ...` runs it in the terminal instead. Stop it with `systemctl --user disable --now allegroscore-helper`. Run the command again to update.

How it is restricted: only the addresses given with `--allow` can connect; Claude is run with no built-in tools (no files, no command line), none of your settings, MCP servers or saved memory, and only AllegroScore's tools, served on this computer with a secret made each time the helper starts. It runs the unmodified `claude` program, which signs in as you set it up; an `ANTHROPIC_API_KEY` in the environment is not passed on, so it uses your subscription. It is for your own use: before offering it to other people, read Anthropic's [terms for Claude Code](https://code.claude.com/docs/en/legal-and-compliance) and confirm with them.

`ALLEGROSCORE_CHAT_MODEL` picks the model (for example `haiku` or `sonnet`); otherwise Claude Code's default is used.

## In Claude's own window

In AllegroScore, open **Settings > Assistant** (the welcome on first use, or the connection label at the top of the Prof panel, goes there too). Your own Claude is the default; the built-in demo and the model service are under **Settings > Advanced**. The screen shows its own steps, so you should not need this page:
1. **Install the connector (once).** On Linux (and for Claude Code anywhere) copy the one-line command from that screen into a terminal. On Mac or Windows with Claude Desktop, download the `.mcpb` file there and open it. Start a new Claude chat afterwards.
2. **Leave the app open.** It looks, quietly, for a running Claude with the connector.
3. **Talk to Claude about your score**, in its chat: for example "Look at the bars I have selected in AllegroScore and make the alto more flowing." The first time, Claude asks you to confirm that the app's address is yours: answer yes. That address is remembered (in `~/.config/allegroscore/trusted-apps.json`), and every later Claude chat links by itself.

Claude can see the bars you have selected, and its options arrive in the Prof panel as cards A, B, C to hear and accept. The Prof panel shows only whether Claude is connected, and wordings you can copy into the chat; **Disconnect**, **Stop looking** and **Look for Claude** are in Settings > Assistant.

Only an app on this computer or your home network can be confirmed (an address on the public internet is refused unless you list it in `ALLEGROSCORE_APP_ORIGINS`). If the automatic way does not work, there is a fallback: in the Prof panel press **Write a message to paste into Claude**, type a request and press **Ask Claude** (it copies a message to paste into Claude), or paste a link code in Settings.

While your own Claude is answering, nothing is sent to the model service. No API key or extra account is needed: it uses the Claude you are already signed in to, and the connector sends nothing over the internet. The `.mcpb` file passes the official `mcpb validate` check; the Claude Desktop double-click install has not been tried (it is for Mac and Windows).

## What it can do
| Tool | What for |
|---|---|
| `search_techniques`, `list_techniques`, `get_technique` | Find and read library entries (with their status, trust level and sources). |
| `list_workspace`, `open_score`, `new_score`, `get_score_info`, `get_notation` | Work on a MusicXML file from the workspace folder, or start a new score. |
| `analyse` | Key, chords (doubtful labels marked `?`), cadences, texture advice, and how independent the parts are compared with Bach chorales. |
| `check_rules` | Voice-leading and writing rules over some bars, and what could not be checked. |
| `apply_notation` | Test replacement notation **without changing the score**: reports exactly what is wrong and what problems it adds. |
| `commit_preview`, `undo`, `tidy_voice_leading`, `harmonise`, `suggest_styles` | Take a preview, step back, let the engine tidy or harmonise (as previews), suggest styles for a melody. |
| `save_score` | Save the score or a preview as MusicXML, MIDI or text, so you can open it in the app. Never overwrites unless asked. |

Resources: `allegro://notation-guide` (the notation format), `allegro://catalogue` (every technique, one line) and `allegro://technique/<id>`.

## How you use it with the app
1. In AllegroScore, **Export > MusicXML**, and put the file in the workspace folder (default `~/AllegroScore-workspace`, or set `ALLEGROSCORE_WORKSPACE`).
2. Ask the assistant, for example: "Open greensleeves.musicxml and give me two versions of bars 5 to 8 where the lower parts flow more, using counterpoint techniques from the library."
3. It saves options as files in the workspace (`greensleeves-bars5-8-a.musicxml`). In AllegroScore, **Open** the one you want to hear. (This file route always works. The live link below is quicker.)

## The live link (options straight into the Prof panel)
1. Ask the assistant to "link to AllegroScore". It calls `link_to_app` and gives you a code like `47321-2B5CD6BE`.
2. In AllegroScore, open **Settings > Assistant > Prefer a ready-made message, or a code?**. Paste the code, press **Connect**. The screen says "Linked". (The **Ask Claude** button above does this step for you.)
3. Now the assistant can see what you have selected (`get_live_selection`), take the score as it is on screen (`pull_live_score`), and send options with `propose_to_app`. Each arrives as a card (A, B, ...) marked "Sent by your assistant", with the same checks, Hear and Accept/Reject as Prof's own options. Nothing changes in your score until you press Accept. `get_decisions` tells the assistant what you accepted or rejected. If you have a second score open (for example a locked source from the Source button), `get_live_selection` lists it and `get_live_source` reads the bars you selected there (or any bars you ask for, 16 at a time), in sounding pitch, so the assistant can write your main score from it. It also lists what each instrument in your score can play. The source is only read, never changed.
4. **Disconnect** ends it. Closing the browser tab or the assistant also ends it.

How it is kept safe: the tool server listens only on your own computer (127.0.0.1, ports 47321-47340). The code is used once to pair; 5 wrong tries lock it for a minute. One app at a time. To allow only your app's address, set `ALLEGROSCORE_APP_ORIGINS` (comma-separated, for example `http://192.168.1.50:4173`). A broken option is refused with the reason and never reaches the panel.

Needs: your browser and the assistant run on the same computer (the browser connects to `ws://127.0.0.1`). If the app lives on a home server, that still works, because the connection is made by your browser. It was tested in headless Chromium from `localhost` and from a plain-http network address; your own Chrome may differ, so tell me if the panel says "failed".
The server also keeps `_autosave.musicxml` in the workspace after every committed change.

## Set up
You need Node.js 22 or newer and a built copy of the project on the computer where the assistant runs:
```
npm ci
npm run build          # builds everything, including packages/mcp/dist/server.mjs
node tools/mcp-smoke.mjs   # optional: starts the built server and plays a short session
```
Use the **absolute** path of that file below (`/path/to/AllegroScore/packages/mcp/dist/server.mjs`) and, for desktop apps, the absolute path of `node` (`which node`), because they do not read your shell's PATH.

### Claude Code
The project already has `.mcp.json`; start `claude` in the project folder and approve the `allegroscore` server when asked (Anthropic asks before using project-scoped servers). The project skills `allegro-composer` and `allegro-library-curator` in `.claude/skills/` load automatically. Or add it by hand anywhere: `claude mcp add --transport stdio allegroscore -- node /path/to/AllegroScore/packages/mcp/dist/server.mjs`.

### Claude Desktop
Settings > Developer > Edit Config opens `claude_desktop_config.json` (macOS `~/Library/Application Support/Claude/`, Windows `%APPDATA%\Claude\`, Linux `~/.config/Claude/`). Add:
```json
{
  "mcpServers": {
    "allegroscore": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/AllegroScore/packages/mcp/dist/server.mjs"],
      "env": { "ALLEGROSCORE_WORKSPACE": "/absolute/path/to/your/workspace" }
    }
  }
}
```
Quit Claude Desktop completely and restart it. Logs are in `Claude/logs/mcp-server-allegroscore.log` beside the config if it does not appear. The server speaks over standard input and output, so it must not print anything else there (it does not).

**The composer skill** (`.claude/skills/allegro-composer/SKILL.md`) is a plain-text instruction file. `node tools/pack-skill.mjs` makes `dist/allegro-composer-skill.zip` for uploading on Claude's Skills page (Anthropic's page gives claude.ai/customize/skills; **not yet tried here**). Without the skill the server still tells the assistant the main workflow in its built-in instructions, but the skill adds the lessons about counterpoint, honest reporting and small steps.

### Codex and Gemini CLI (from their documentation; not tried here)
Both read MCP servers from a configuration file: Codex `~/.codex/config.toml` (https://developers.openai.com/codex/mcp), Gemini CLI `~/.gemini/settings.json` under `mcpServers` (https://www.geminicli.com/docs/tools/mcp-server). Use the same command and argument as above. The repository's `AGENTS.md` is already read by Codex. Check each provider's current plan and sign-in terms yourself before relying on a subscription there.

### Server on another machine
If AllegroScore runs on a home server and the assistant on your desktop, the server can be started over `ssh` instead (`"command": "ssh", "args": ["you@server", "node", "/path/to/server.mjs"]`), with keys set up so it does not ask for a password. **Not tried.** The workspace folder is then on the server, so share it (a network folder) to get files to your browser.

## Safety and privacy
- The server runs as you, reads and writes **only inside the workspace folder** (links that lead outside it are refused), makes no network requests and holds no keys.
- Whatever the assistant reads from tools (notation of the bars you ask about, library text) goes to that assistant's provider under your account's terms. Text inside scores is passed as data.
- Claude Code asks permission before tools that change things, according to your settings.

## Using fewer tokens
Ask for 4 to 8 bars at a time and keep `analyse` ranges small. The tools return short replies on purpose. Previews do not change the score, so options cost one notation each.

## Not built yet
A web address so claude.ai on the web could use it (it needs a public https address and a login, and is not reachable from a phone app on your home network).

## Dependencies (licences)
`@modelcontextprotocol/sdk` (MIT), `zod` (MIT) and, for building only, `esbuild` (MIT) and `@types/node` (MIT). The server bundles the project's own packages and nothing with a share-alike licence. Library entries and their sources keep their own citations; see `docs/PROF-SOURCES-SURVEY.md`.
