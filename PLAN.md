# AllegroScore Development Plan

Status: pivoted from a Qt/C++ desktop prototype (archived on branch `archive/qt-prototype`) to a TypeScript web app.
Estimates below are rough (about +/-50%) for one focused developer working with AI assistance.

## Architecture

```
packages/
  core/        UI-free TypeScript: score model, commands/undo, proposals, MusicXML I/O, validator, technique schema.
               No DOM or framework imports, so it runs in the browser, a Worker, Node tests and the backend.
  render/      Renderer interface + Verovio implementation (WASM, in a Web Worker). Hit-testing via element IDs.
  audio/       Playback engine (Web Audio, soundfont/sample player), MIDI export.
  ai/          Provider interface, prompt/tool definitions, technique retrieval, proposal generation.
  techniques/  The technique library as data (JSON/YAML + schema + tests). Versioned and cited.
  app/         The web UI (editor, proposal panel, chat), PWA shell.
server/        Auth, AI proxy and metering, heavy analysis (music21, Python), later cloud save.
```

Key design rules:
1. **Stable IDs everywhere.** Every note/rest/measure has a stable ID in the model. IDs are written into the MusicXML
   (`<note id="...">`) so they survive a round trip through Verovio (confirmed in the spike). Selection, proposals,
   undo and AI edits all refer to IDs.
2. **Every change is a command.** User edits, AI edits and imports all go through the same command bus. Undo/redo
   falls out of this, and AI edits are just commands.
3. **Proposals are first-class.** A proposal is a pending change-set (list of commands) tied to a range. The view is
   composed as `score + visible proposals`, rendered with a colour per proposal. Accepting applies its commands
   as one undo step. Proposals are validated before being shown.
4. **The model is canonical, MusicXML is I/O.** The AI works on a compact representation (for example per-measure
   note lists), never raw MusicXML, and returns structured edit operations the app validates and converts.
5. **Renderer, audio and AI provider are interfaces.** Each can be swapped without touching the core.
6. **Validation is deterministic and data-driven.** Common rules in TypeScript (instant, offline); heavier analysis
   with music21 on the server. Rule sets selectable by style.
7. **Layout never blocks input.** Verovio runs in a Worker. Cursor and ghost-note feedback are drawn immediately by us,
   and the layout catches up. Re-layout is debounced and windowed on large scores.
8. **Render cache.** Rendered output is cached per system (key: hash of the system's content + layout options) in IndexedDB,
   including each proposal's render. System breaks are frozen until the user asks to re-flow, so an edit invalidates only
   the system it touches. Visible systems render first, in the Worker; the rest fill in behind. Caching speeds up open,
   scroll and proposal switching. It does not remove the cost of the first render or of re-laying out the edited system,
   so measure both on a real phone.

## Milestones

### M0 - Foundations (about 1-2 weeks)
- [x] Spike: Verovio WASM latency and ID mapping (`spikes/verovio-latency`). Viable; see its README.
- [ ] Browser/tablet re-run of the spike (real device numbers, real-world score).
- [x] Archive the Qt prototype; scaffold the TypeScript monorepo (Vite, Vitest, ESLint, CI). Packages other than `core` and `app` are created when their milestone starts.
- [x] UI framework: React.
- [x] Draft the compact AI score notation: `docs/AI-NOTATION.md` (prototype in `spikes/ai-notation`). Still to validate with a real LLM in M5.

### M1 - A usable melody editor (about 2-3 months)
- `core`: model, commands, undo, MusicXML import/export with stable IDs, unit tests.
  - [x] Model (parts, staves, voices, events, lyrics), immutable commands incl. atomic batch, undo/redo document, selection, measure-duration validation, 16 tests.
  - [x] MusicXML import/export (partwise; IDs, voices, chords, ties, lyrics, key/time/clef/tempo) with warnings for ignored content and errors for tuplets/odd rhythms. Verified: exported choir fixture renders in Verovio with IDs intact. Not yet: ornaments, repeats/endings/barlines, text and pedal directions, rehearsal marks, grace notes, multiple slur levels, multi-verse alignment tools.
  - [x] AI notation v0.2: serialiser, parser, `applyNotation` (range guards, ID-preserving diff, bar validation, one-batch result). See `docs/AI-NOTATION.md`.
  - [x] Proposals: `ProposalStore` (add/show/hide/edit/accept/reject, colour slots, diff via `diffScores`, staleness by structural-sharing check, accept = one undo step). 45 tests total.
- `render`: Verovio in a Worker, scrolling/zoom, click to select, cursor, colour overrides.
  - [x] `packages/render`: Verovio engine + Worker protocol (`WorkerBackend`, `worker.ts`), content-addressed LRU render cache with in-flight de-duplication, focus slices (`sliceScore`). Proposal previews are cached like any score. Scores over 32 bars are now redrawn a line at a time with frozen breaks (`lines.ts`); the cache is in memory, not IndexedDB. 12 tests.
  - [x] Browser side: render Worker wired into the app, hit-testing and selection overlay, proposal colouring by diff, focus view, phone bottom sheet. Verified by `e2e/` (15 checks in headless Chromium).
  - [x] Pointer/touch note entry: palette (select/note/rest, durations, dot, accidentals, up/down, delete), hover ghost with pitch name, click/tap to place, bars kept full with auto rests, overwrite-whole-notes rule with clear refusal messages, duration change, delete-to-rest, undoable. Core rules in `entry.ts` (107 unit tests); browser-verified (27 checks).
  - [x] Entry limits closed: beat-aware rest splitting (nothing straddles the middle of a 4-beat bar; dotted values start and end on a beat), notes across barlines (auto-split and tied, bars appended as needed), tie toggle, add bar, chords (add/remove pitches), second voice, tuplets (3, 5, 6: create group, fill slots, remove), lyric typing (Space or `-` moves on, `_` extends, Enter finishes, begin/middle/end worked out), dynamics, hairpins, slurs (single or shift-click range), articulations and fermata. Palette split into Notes and Marks tabs. 130 unit tests, 39 browser checks.
  - [x] Editing features: copy/cut/paste/clear of a region (fresh IDs, extends the score, length checks, dangling slurs/hairpins/ties cleaned), transpose (interval spelling, selected bars or whole score with key signatures), bar properties dialog (time, key, clef change, tempo + word, rehearsal mark, repeats, endings, double/final barline), insert/delete bars with time/key/clef carry-forward, text above notes, pedal marks, Ctrl+C/X/V/Z/Y. Edit tab in the palette. 159 unit tests, 52 browser checks.
  - [x] Files and setup: File menu (New from template, Open MusicXML/.mxl with a report of anything not imported, Save as MusicXML or .mxl, Print/PDF), score setup (title, add/rename/remove instruments from presets), zoom, autosave to the browser with a backup of the previous score and restore on reload. 166 unit tests, 67 browser checks.
  - [x] More notation: pick-up bars (bar length; entry, validation, copy/paste, MusicXML `implicit` bar 0, notation), ornaments (trill, mordent, inverted mordent, turn), grace notes (slashed and leaning; zero-length, kept in front of their note), verse selection (V1-V4), voices 1-4. 183 unit tests, 76 browser checks.
  - [x] System breaks: Bar dialog "Start a new line at this bar" (MusicXML `<print new-system>` in and out; Verovio smart breaks). Tremolo (1-3 slashes) and arpeggio (rolled chord) are in: palette, MusicXML, notation, playback, rendering. Cross-staff notes (piano) are in: palette button, MusicXML (own and other programs' files where one voice hops between staves), notation (`!staff1`/`!staff2`), rendering. Also in: nested slurs (two levels), part extraction, multi-bar rests, page breaks and print layout (File ▸ Print and parts…: paper, orientation, staff size, margin, chosen instruments, real pages with the title, PDF via the browser). Playback has a simple sampler with progressive loading and a sampled piano (Salamander, CC BY 3.0; see `docs/SAMPLES-AND-REALISM.md`). Prof is led by the theory library: a harmonic analysis engine (chords, Roman numerals, cadences, non-chord tones) feeds the prompt as fact, rule explanations and techniques chosen from the music go with it, cited techniques are checked with their own rules, the rules engine repairs small violations itself, and a four-part harmoniser builds rule-correct harmonisations without any model (`docs/PROF-MODEL.md`). Print also has page numbers, a running title, and optional bar numbers (continuing across page breaks). Still to do: collapsed multi-bar rests while editing, custom spacing and a real Android/iPad test.
  - Known: the Worker bundle is ~8 MB because Verovio's WASM is inlined (needs lazy/streamed loading); focus view is a first cut; no note entry yet.
  - [x] Notation gap 3: compressed `.mxl` (container.xml, fflate MIT, zip-bomb limit) and articulations/fermata (stacc, acc, ten, marc, ferm). 92 tests.
  - [x] Notation gap 2: tuplets (3:2, 5:4, 6:4, 2:3, 4:3; written duration + ratio, bar sums by sounding length; MusicXML time-modification; renders in Verovio). 83 tests.
  - [x] Notation gap 1: dynamics, hairpins and slurs (model, MusicXML in/out, notation, diff, renders in Verovio). 71 tests total.
- `ai`: [x] provider interface, `askProf` (validate, one retry with errors, report failures), scripted Gloria demo provider. Real LLM provider and technique retrieval are M4/M5.
- **First vertical slice (done):** open the choir score, select Soprano 1 bars 5-6, ask Prof, preview three options in colour on the real score, accept as one undo step, undo. Prof is scripted for now.
- `app`: pointer/touch note entry (palette, ghost-note preview, tap-to-select, drag to change pitch, touch cursor with pitch buttons; pitch, duration, rest, accidental, tie, chord, voices), copy/paste, transpose. QWERTY and MIDI entry are later accelerators on the same commands.
- **Selection model** in `core` (ranges of bars x parts, including empty bars) and in the UI. Prof is driven by it, so it
  is a first-class feature in M1, not an afterthought.
- Save/load MusicXML. Key, time and clef changes, dynamics, slurs.
- **Lyrics** (syllable entry, hyphens, melismas) and **multi-staff scores** (8 voices + piano grand staff, staff grouping, show/hide
  staves, focus view). These come from the first test piece, so they are in M1, not later.
- Phone-adaptive layout (focus view, bottom-sheet Prof, bottom note bar) from the first UI, not retrofitted.
- **Exit test:** enter a 16-bar melody with harmony staff using only mouse/touch, add lyrics, save it, reopen it unchanged. Then load the 8-voice + piano test score and confirm it renders and edits acceptably on desktop and on an Android phone (slow is fine).

### M2 - Playback (about 1 month) - first version built
Done (`packages/audio`): playback builder (repeats and numbered endings unrolled, ties merged, dynamics and hairpins to velocity, accents/staccato/slurs, ornaments, grace notes, fermata pauses, tempo changes, pick-up bars, tuplets, mute/solo by part), Standard MIDI File export, a built-in Web Audio synthesiser with 17 sounds, a transport (play, pause, stop, seek, loop, speed 50-150%), notes lighting up as they sound, Space to play, per-instrument sound choice saved in the file (GM program), Hear on Prof options, offline rendering for tests. 214 unit tests; 102 browser checks including the pitch and timing of every sound measured on rendered audio.
Known limits: the sounds are synthesised, not sampled (clear but not realistic; a licensed sample library can replace them behind the `Instrument` interface); no metronome or count-in; fermata pauses are not in the MIDI file; not tested on iPad Safari or a real Android device (audio start-up rules differ); a person has not yet listened to it for musical quality.
- Web Audio playback with sampled instruments, tempo, loop, per-staff instruments, MIDI export.
- **Exit test:** play any M1 score with correct pitch and timing on desktop and iPad Safari.

### M3 - Proposals without AI (about 1 month)
- Proposal layer: colour overlay, diff view, A/B playback, accept/reject, edit inside a proposal.
- Hand-written proposal generators (transpose third, invert, retrograde, change rhythm) to prove the mechanics.
- **Exit test:** create three alternative harmonisations by hand, audition them live, accept one, undo it.

### M4 - Validation and the technique library - groundwork built
Done: `core` rule engine (parallel and hidden fifths/octaves, voice ranges, awkward leaps, spacing, crossing; rule sets `chorale-strict`, `chorale-lenient`, `free`; reports per rule), `packages/techniques` (schema with provenance, review gating, level/prerequisite/exercise-ready metadata, constraints that point at rules; library validator; retrieval and learning paths; 10 original *draft* techniques, none yet reviewed by a music theorist), Prof integration (options are checked for the problems they *introduce*, retried once on errors, citations must exist in the library, retrieved techniques and the checks are given to the model; cards show computed checks and draft status). `docs/PROF-SOURCES-SURVEY.md` and `docs/SAMPLES-AND-REALISM.md` record what open sources and sample content exist and under what licence.
Also built: rules are a **registry** (metadata as data, code by id); each rule has a **certainty level derived from its evidence and reviews** (0 experimental to 4 approved), **per-style applicability and strength**, style-specific parameters, and the user chooses a **trust threshold and per-rule overrides** (Checks dialog); Prof is told the style and what applies; a rule is promoted by adding a review to its JSON (see `docs/RULES-AND-CERTAINTY.md`). 262 unit tests, 118 browser checks.

Also built: **passages**: marked stretches (bars × staves, anchored by stable bar IDs) that carry their own style, pinned techniques, Markdown notes, a status (open/decided/revisit) and a decision log. The narrowest passage's style wins, so style can change within a piece; checks run per style stretch and Prof is told the mix. Accepting/rejecting an option logs the request, reason, options, techniques (with versions and trust levels), checks and before/after music. Passages are not part of undo, are saved inside the MusicXML file, and export as Markdown per passage or as a whole-piece journal (`docs/PASSAGES.md`). 280 unit tests, 132 browser checks.
Still to do: literature review and expert review of the entries (and growing past 10); more rules (dissonance resolution, leading-tone handling, harmonic analysis); exercises-as-data; measuring Prof against a benchmark; a real model provider (model/hosting choice still open).
### M4 (original scope)
Library schema must include curriculum/level tags, prerequisites and exercises-as-data from the start (backlog: mentored learning for graded exams, GCSE, A level; see notes).
See `docs/PROF-DESIGN-NOTES.md` for the extensibility, provenance, expert-review and future-analysis constraints, and the open model/hosting question. (about 1.5-2 months)
- Rule engine in `core` (ranges, spacing, doubling, parallels, resolutions, measure duration) with style rule sets.
- Technique schema and the first 20-30 techniques with machine-checkable constraints, tests and sources.
- Live "problems" panel on the user's own writing.
- **Exit test:** known-bad chorale exercises flag the expected errors; known-good ones pass.

### M5 - AI proposals (about 2-3 months)
- Provider interface (OpenAI-compatible and others), backend proxy with auth and metering.
- Compact score notation, structured edit operations, retrieval of relevant techniques into the prompt.
- Generate proposals, validate them, retry once with validator feedback, then show them as proposals with explanations
  citing the technique.
- Selection-driven Prof UI: select a passage or empty bars, pick a request (or type one), see proposals and an explanation card
  on the score. Chat panel for follow-ups, with conversation memory.
- **Exit test:** on a fixed benchmark set of 20 tasks (harmonise a melody as a chorale, fix parallel fifths, add
  a countermelody, explain a cadence), at least 70% of proposals pass validation and are judged musically acceptable
  by the composer. Adjust the target once real numbers exist.

### M7 - Hosted offering (backlog; includes the commercial model-hosting plan in docs/HOSTED-OFFERING.md)
Accounts, cloud save, billing and metering, hosting and operations, privacy and legal. See `docs/HOSTED-OFFERING.md`. Not scheduled; early design keeps the core storage-agnostic and secrets server-side.

### M6 - Polish toward a product (ongoing)
- PWA/offline, accounts, cloud save, export (PDF, PNG), onboarding, performance on tablets, accessibility,
  legal review of Verovio/LGPL, soundfonts and technique sources.

## Risks and mitigations
| Risk | Mitigation |
|---|---|
| Verovio re-layout too slow on large scores or tablets | Worker, debounce, windowed layout, own immediate feedback; keep renderer behind an interface; custom layout only as a last resort. |
| LLMs write poor counterpoint or stylistically weak music | Techniques library, deterministic validator and retry loop; position the AI as assistant and tutor; measure with the M5 benchmark. |
| Editor scope creep | Fixed v1 notation subset (M1); features outside it need an explicit plan change. |
| Browser limits (Web MIDI on Safari, file access, audio latency) | Feature-detect with graceful fallbacks; Capacitor/Tauri wrapper if needed. |
| Licensing (Verovio LGPL, soundfonts, technique sources) | Record every licence; separate replaceable Verovio module; legal review before launch. |
| Competition (Flat.io, Noteflight, MuseScore Studio) | Differentiate on the live proposal workflow; reach a demo early (M3). |
| Free-tier LLM routing is inconsistent | Provider-agnostic interface; evaluate specific models on the benchmark; do not depend on "auto" routing. |

## Working rules
See `AGENTS.md`. In short: small incremental changes, tests with every change, verify artifacts on disk,
no silent fallbacks, and read the code before editing it.
