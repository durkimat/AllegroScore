# AllegroScore Repo Rules

## Stack and layout
- TypeScript monorepo (npm workspaces): `packages/core` (UI-free), `packages/app` (React + Vite web UI).
  Further packages (`render`, `audio`, `ai`, `techniques`) and `server/` are created when their milestone starts. See PLAN.md.
- `packages/core` must not import the DOM, React or any UI/browser-only API. It runs in the browser, Workers, Node and the server.
- The original Qt/C++ prototype lives on branch `archive/qt-prototype`. Do not resurrect it on `main`.
- Node is installed at `~/.local/opt/node` (add `~/.local/opt/node/bin` to `PATH`).

## Commands (run from the repo root)
- `npm ci` / `npm install`
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
- `npm run dev` starts the web app.
- `e2e/` holds browser tests (Playwright, not in the workspaces); see `e2e/README.md`.
- After adding a new workspace package, run a plain `npm install` once before `npm install <dep> -w <pkg>` (otherwise the dependency may not be recorded).

## Definition of done (every change)
1. `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` all pass.
2. New behaviour has tests (unit tests for `core`; rendering/UI behaviour verified in a real browser with `e2e/`, not just by compiling).
3. Commit small, focused changes. CI (`.github/workflows/ci.yml`) runs the same four commands on push and pull request.

## Architecture rules (see PLAN.md for the reasons)
- Every note/rest/measure/part has a stable ID; IDs are written into MusicXML so they survive Verovio round trips.
- Every change to the score is a command (user edits, AI edits, imports). No direct mutation outside commands.
- AI output is a **proposal**, never a direct edit, and is validated before it is shown.
- The renderer, audio engine and AI provider are interfaces. Do not leak Verovio or a specific LLM provider into `core`.
- AI providers must stay OpenAI-compatible-configurable (`baseUrl`, `model`, `apiKey`) and never ship API keys in the client.
- Only depend on permissively licensed libraries (MIT/BSD/Apache). Verovio (LGPL-3.0) stays a separate, replaceable module.
  Record the licence of every new dependency, soundfont and technique source.

- Theory rules are registered definitions: metadata as data in `packages/core/src/rules/meta/*.json` (evidence, reviews, style applicability, parameters) plus one check function. Never hard-code trust or style in code; see `docs/RULES-AND-CERTAINTY.md`.

## Strict engineering rules
- **No silent fallbacks:** never mask failures (`|| true`, empty `catch`, swallowed promise errors) in code, scripts or CI.
- **Verify, don't assume:** never claim a file, build or behaviour works without running it and checking the output.
- **Gate commits on real exit codes**, not on `grep` output: run `npm run lint && npm run typecheck && npm test` and commit only if that command itself succeeds.
- **Small, incremental edits:** one feature or fix at a time; run the checks and commit before moving on.
- **Read before editing:** inspect existing files before changing them.
- **Measure before optimising:** performance claims need numbers (see `spikes/verovio-latency`).
