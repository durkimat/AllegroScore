# Browser end-to-end checks

Drives the real built app in headless Chromium: layout in the Web Worker, click-to-select, Prof proposals previewed in colour,
accept/undo, and the phone layout (focus view, bottom sheet).

```bash
npm run build                                   # from the repo root
(cd packages/app && npx vite preview --port 4173 --strictPort &)
cd e2e && npm install && npx playwright install chromium
npm test                                        # prints PASS/FAIL per check, saves screenshots to $SHOT_DIR (default /tmp)
```

Set `APP_URL` to test another address, and `FIXTURE` to the path of `packages/core/fixtures/choir-gloria.musicxml` if you run the script from another folder. On a minimal Linux image Chromium may need system libraries (`npx playwright install-deps`).
Not part of `npm test` at the root (it needs a browser); run it before milestone sign-off.
