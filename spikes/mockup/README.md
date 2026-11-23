# Mockup: notation-centric UI with Prof

An interactive, throwaway HTML mockup of the select-then-ask-Prof workflow. The notation is real (Verovio renders a generated
8-part choir + piano score with lyrics). Prof's answers are canned and exist for Soprano 1, bars 5-6 only; the "checks"
shown are illustrative, not computed.

Build: `npm install && node build.mjs` -> `dist/index.html` (a copy is kept at `docs/mockups/prof-selection-flow.html`).

What it demonstrates
- Click a cell (part x bar) to select; shift-click extends. Prof reacts to the selection.
- "Rework this" -> three options (A/B/C) shown on the score in distinct colours; show/hide original, accept (one undo step), reject.
- Prof explains with named techniques; Learn/Compose switch changes how much is explained.
- Desktop layout and a phone layout (use "Phone preview", or open the file on a phone-sized viewport):
  focus view of just the selected staves plus context, Prof as a bottom sheet that drops to a peek while previewing,
  note-entry bar at the bottom, floating "Ask Prof" button.

What it does not do
- Real editing, playback, or any AI. Part names scroll off in focus view (a real app needs sticky staff labels).
- Pinch-zoom and drag handles for resizing the selection on touch (handles are drawn but inert).
