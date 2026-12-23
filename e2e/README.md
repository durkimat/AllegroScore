# Browser end-to-end checks

Drives the real built app in headless Chromium: layout in the Web Worker, click-to-select, Prof proposals previewed in colour,
accept/undo, and the phone layout (focus view, bottom sheet).

Run them all with `npm run test:e2e` from the repo root (it builds, serves on a free port, runs each script and prints one summary), or name some: `npm run test:e2e -- layout midi`. On this kind of minimal Linux set `LD_LIBRARY_PATH` first if Chromium cannot find its libraries.

By hand:

```bash
npm run build                                   # from the repo root
(cd packages/app && npx vite preview --port 4173 --strictPort &)
cd e2e && npm install && npx playwright install chromium
npm test                                        # prints PASS/FAIL per check, saves screenshots to $SHOT_DIR (default /tmp)
```

`npm test` runs `app.e2e.mjs`. The others run one at a time, from the repo root (`node e2e/<name>.e2e.mjs`): arrange, assistant-link, hosted (the Cloudflare site run locally with a stand-in for Google; starts its own server), choir, chords, drums, grades, https (http and https on one port), jumps (D.C. and coda), keyboard (typing, right-click, Ctrl+K), layout (top bar, floating playback, Prof tabs, tablet shapes, long press), long (a long score is redrawn a line at a time), marks (8va, glissando, cue, stems, beams), midi, midi-grid, midi-triplets, midi-input (playing notes in), mixer (pan, metronome, WAV export), pad, soundfont, source. `assistant-link` fails if another AllegroScore tool server is already running on the machine.

Set `APP_URL` to test another address, and `FIXTURE` to the path of `packages/core/fixtures/choir-gloria.musicxml` if you run the script from another folder. On a minimal Linux image Chromium may need system libraries (`npx playwright install-deps`).
Not part of `npm test` at the root (it needs a browser); run it before milestone sign-off.

The scripts import `chromium` from `browser.mjs`, which starts each browser with the built-in demo answering Prof and the welcome already seen. Pass `firstRun: true` to `newContext` to test what a new composer sees.
