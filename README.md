# AllegroScore

A web-based music notation editor with an AI co-composer built into the editing loop. The AI proposes changes that
appear live in the score, colour-coded and playable, so you can audition alternatives and keep the ones you like.
Every suggestion cites the documented technique it used.

**Status: early development.** The previous Qt/C++ prototype is archived on branch `archive/qt-prototype`.
Currently this repo contains the plan, the spec, a latency spike for the Verovio renderer, and a TypeScript scaffold.
There is no editor yet (milestone M1).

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
