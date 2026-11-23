# Spike: Verovio (WASM) latency and ID mapping

Question: is Verovio fast enough to re-render the score live as the user edits or toggles AI proposals,
and can rendered elements be mapped back to our own note IDs?

Run: `npm install && node bench.mjs && node bench2.mjs && node bench3.mjs` (Node, verovio 6.4.1, LGPL-3.0).

Caveats: Node on a desktop CPU, not a browser or a tablet. Synthetic scores (eighth-note lines, 4/4, no slurs,
dynamics, lyrics or multiple voices), so real scores will be heavier. Re-run in a browser and on a mid-range
tablet before treating any number as final.

## Results (desktop, Node)

| Score | Page count | Load + layout | Render one page | Naive "edit" (reload + render) |
|---|---|---|---|---|
| 1 part x 32 bars | 1 | ~45 ms | ~17 ms | ~24 ms |
| 4 parts x 64 bars | 6 | ~70-80 ms | ~12 ms | ~70-80 ms |
| 4 parts x 200 bars | 17 | ~220-310 ms | ~10 ms | ~220-310 ms |
| 12 parts x 100 bars | 25 | ~400 ms | ~13 ms | ~410 ms |

- Rendering a single page is cheap (10-17 ms). Load + layout dominates and grows with score size.
- Windowed layout via `select({measureRange})` + `redoLayout()` on an already-loaded score: ~85 ms for 4x200
  and ~195 ms for 12x100, roughly a third of a full reload. Useful, but not interactive-rate on big scores.
- `redoLayout()` after an edit is only ~25% cheaper than a full reload, so layout cost, not parsing, is the bottleneck.

## ID mapping

- Verovio assigns **random** element IDs on each load when the MusicXML has none (unstable).
- If `<note id="...">` is present in the MusicXML, the SVG `<g class="note" id="...">` keeps that exact ID.
  So our model can own stable note IDs and round-trip them through Verovio. This is the key finding for
  click-to-select and for rendering proposals in a different colour.
- `getElementAttr`, `getTimeForElement` and `getPageWithElement` work on those IDs.
- Verovio's own `edit()` API did not accept my attempted attribute edit (my usage may be wrong).
  Not needed: our model will be the source of truth and Verovio the renderer.

## Conclusions

1. IDs and rendering are viable: proceed with Verovio.
2. Live proposals are viable for small scores and for excerpts of larger ones (tens to ~200 ms per update).
3. Keystroke-rate editing on large scores is NOT free: plan on a Web Worker, debouncing, windowed layout,
   and cheap immediate feedback (cursor and ghost note drawn by us) while layout catches up.
4. Keep the renderer behind an interface. If large-score latency proves unacceptable on tablets,
   a custom incremental layout engine is a possible later replacement. Don't build it now.
