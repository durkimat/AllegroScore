# AllegroScore Specification

## Vision
A high-quality music notation editor, built for the web, with an AI co-composer built into the editing loop.
The differentiator is not the AI chat box: it is that **the AI proposes changes that appear live in the score**,
colour-coded, playable and editable, so the composer can audition alternatives instantly and keep the ones they like.

The AI assistant is called **Prof** (the composer's professor of music). The UI is notation-centric: users work on
the score itself, select the passage they want help with (or select empty bars they want filled), and Prof responds
in the score, as proposals, with explanations. Users never see or write any intermediate text format.

First test piece: **an 8-part choral work (SSAATTBB) with piano accompaniment and lyrics**. That means 10 staves
(including the piano grand staff), divisi parts and text underlay from the start, so lyrics and large multi-staff scores are core
requirements, not extras.

Primary use: classical-style composition (melody, harmony, counterpoint, arranging), flexible for any genre.
Secondary use: learning, because every suggestion cites the technique it applied and explains why.

## Product principles
1. **The editor comes first.** AI features are only valuable if writing and hearing music is fast and pleasant.
2. **The score is the source of truth.** The AI never edits it silently. It proposes; the user accepts or rejects.
3. **Techniques over improvisation.** The AI applies documented techniques from a curated library and cites them.
4. **Check, don't trust.** Every AI proposal is validated by deterministic rules before it is shown.
5. **Small, extensible core.** A deliberately small feature set implemented cleanly beats a large one implemented badly.
6. **The score is the interface.** Selection on the notation drives everything. Chat is secondary: a place to
   refine a request, not the way in. Prof teaches as it helps: every suggestion says what it did and why.

## Platform
- **Intended as a hosted service** with user accounts, cloud save and a server-side AI proxy (see `docs/HOSTED-OFFERING.md`; backlog). Until then the app is local-first.
- Web app (PWA), TypeScript. Desktop browsers first, then tablets (iPad, Android).
- Later, if needed: wrap in Tauri/Electron (desktop) or Capacitor (app stores). No separate native codebase.
- Small backend for authentication, AI proxy (API keys never ship to the client), metering and heavy analysis.

## Core features (target)

### Editor
- **Pointer and touch note entry first**: choose a duration/rest/accidental from a palette, tap or click the staff to place a note (ghost-note preview;
  on touch, a cursor with pitch up/down buttons so the finger never hides the notation), tap to select, drag to change pitch.
  Pitch, duration, rest, accidental, tie, chord and voice are all covered.
- Optional accelerators on the same commands, added later: QWERTY typing (letters = pitch, numbers = duration) and a MIDI keyboard
  (Web MIDI; not available in Safari/iOS, so never required).
- Clef, key, time, tempo, dynamics, articulations, slurs, **lyrics (syllable entry, hyphens, melismas)**, repeats (v1 subset is defined in PLAN.md).
- Divisi and multi-voice staves, grand staff (piano), choir bracket grouping, show/hide staves.
- Multiple staves and instruments, with transposing instruments.
- Selection, copy/paste, transpose, undo/redo (unlimited, command-based).
- Import/export: MusicXML (including compressed MXL), MIDI export, PDF/SVG/PNG export. MEI optional.
- **Not planned:** Sibelius `.sib` import (proprietary, no public spec).

### Adaptive UI (desktop, tablet, phone)
- One responsive UI. On small screens it adapts rather than shrinks: a **focus view** shows only the selected staves plus a
  little context at a readable size, Prof appears as a bottom sheet (collapsing to a peek while you preview a proposal so the
  score stays visible), and note entry becomes a bottom bar. Slower rendering on phones is acceptable; unreadable or
  unusable layouts are not.
- Large scores are rendered in windows/sections (see PLAN risks). Interactive mockup: `docs/mockups/prof-selection-flow.html`.

### Playback
- Sampled instruments via Web Audio, per-staff instrument choice, tempo control, loop selection.
- Play the score with or without any chosen proposal, and compare A/B.

### Proposals (the signature feature)
- A proposal is a pending set of changes to a score range. Several can exist at once.
- Shown over the score in distinct colours, with a diff view (added, removed, changed notes).
- Previewable by sound, editable in place, then **accepted** (becomes one undoable step) or **rejected**.
- Proposals can come from the AI or from the user's own tools (for example "transpose a third up as a ghost layer").

### Prof (AI assistance)
- **Selection-driven.** The user selects a range of bars and parts on the score, or selects empty bars, and chooses what
  they want (or types a short request). Prof sees the selection plus the surrounding music for context.
- Typical requests: *fill these empty bars* (melody, bass line, accompaniment, countermelody), *rework this passage*,
  *harmonise this*, *make it sadder / more Baroque*, *what's wrong here?*, *explain this cadence*, *give me three options*.
- Results arrive as proposals on the score (see Proposals), with a short explanation card anchored to the selection.
- Prof's voice is a teacher's: it explains the technique, shows alternatives, and can be set to a learning level
  (student, composer) that changes how much it explains.
- Chat panel (secondary) aware of the selection and the surrounding score context, for follow-ups and refinement.
- Generates proposals for: harmonisation, counterpoint, style adaptation, reharmonisation, orchestration and instrumentation,
  rhythmic and melodic variation, mood changes, structure suggestions.
- Explains every suggestion, citing the technique used and the theory behind it.
- Configurable AI provider (cloud models and OpenAI-compatible endpoints) behind a single interface.

### Validation
- Deterministic rule checks: ranges, spacing, doubling, parallel and hidden fifths/octaves, leading-tone and
  seventh resolution, voice crossing, measure duration, and so on.
- Run live on the user's own writing (as a learning aid) and on every AI proposal before it is displayed.
- Rules are data-driven so a rule set can be selected per style (strict chorale, Palestrina, galant, etc.).

### Technique library
- A curated, versioned library of documented techniques (for example Alberti bass, 5-6 sequence, deceptive cadence,
  species counterpoint rules, Haydn-style cadential extension).
- Each entry: description, pattern in the compact notation, constraints (machine-checkable), worked example, source.
- Entries are written in-house or taken from public-domain treatises; licensing of every source is recorded.
- Used for retrieval into AI prompts, for validation, and for citations in explanations.

### Learning paths (later)
Structured, mentored learning tied to recognised theory levels and exams (graded theory, GCSE, A level), built on the technique library's level and prerequisite metadata.
See `docs/PROF-DESIGN-NOTES.md`.

## Non-goals (for now)
- Parity with Sibelius, Dorico or MuseScore. Professional layout control (manual spacing, full part extraction,
  large orchestral engraving) is a long-term goal, not a milestone.
- Native mobile or desktop apps, `.sib` import, VST plugin hosting, audio recording, real-time collaboration.
- Fully automatic composition of finished pieces. The AI is an assistant, not a replacement.

## Quality bar
- Engraving: good by default (Verovio, SMuFL fonts).
- Responsiveness: interactions feel immediate. Layout may lag a few hundred milliseconds on large scores, but
  entry, selection and cursor feedback never do (see spikes/verovio-latency).
- Correctness: round-trip MusicXML without losing information the editor supports; unit-tested model and validator.

## Licensing and commercial notes
- Intended to be commercialised, so avoid GPL dependencies. Verovio is LGPL-3.0: ship it as a separate, replaceable
  module and obtain a legal opinion before launch. VexFlow (MIT) is the fallback renderer if Verovio is unsuitable.
- Soundfonts and sample libraries need licences that allow commercial redistribution. Record each one.
- Technique-library sources must be public domain or original. No copied textbook material.
