# AllegroScore

A web-based music notation editor with an AI co-composer built into the editing loop. The AI proposes changes that
appear live in the score, colour-coded and playable, so you can audition alternatives and keep the ones you like.
Every suggestion cites the documented technique it used.

**Status: working prototype.** A notation editor with Prof (the AI tutor) proposing colour-coded options on the score, passages with a decision journal, playback (synthesiser plus a sampled piano), part extraction and printing. Assistants you already use (Claude, Codex, Gemini CLI) can also work on your scores through a local tool server and skills: [docs/MCP.md](docs/MCP.md). See [docs/TRYING-IT-OUT.md](docs/TRYING-IT-OUT.md) to run it, and [PLAN.md](PLAN.md) for what is built and what is not.
The previous Qt/C++ prototype is archived on branch `archive/qt-prototype`.

- [SPEC.md](SPEC.md): what we are building and what we are not
- [PLAN.md](PLAN.md): architecture, milestones, risks
- [AGENTS.md](AGENTS.md): repo rules and definition of done
- [spikes/verovio-latency](spikes/verovio-latency/README.md): rendering performance findings

## Development

Requires Node.js (current LTS).

```bash
npm install
npm run dev        # web app (Vite)
npm test           # unit tests (Vitest)
npm run lint
npm run typecheck
npm run build
```

## Layout

```
packages/core   UI-free score model, commands, validation (no DOM imports)
packages/app    React + Vite web UI
spikes/         throwaway experiments with written findings
```
