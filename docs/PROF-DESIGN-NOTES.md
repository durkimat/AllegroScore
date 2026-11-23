# Prof: design notes for the technique library, analysis and model choice

Status: **notes captured from discussion, to be turned into a design when we reach M4/M5.** Nothing here is decided except the constraints.

## What Prof must be able to rely on
A library of documented musical structure, techniques and composer/style practices, so that Prof *applies named techniques* (and cites them)
instead of improvising. See SPEC.md "Technique library".

## Constraints that shape the design now
1. **Extensible data, not code.** Techniques live as versioned, schema-validated data (JSON/YAML in `packages/techniques`). Adding or revising one never needs a release of the app logic.
2. **Provenance on everything.** Each entry records its sources (citation, URL, licence, kind: treatise / open textbook / corpus / analysis), who wrote it, and its status
   (`draft` -> `reviewed` -> `approved`). Only licences that allow commercial use are accepted (see AGENTS.md); original wording or public domain.
3. **Human expert input is a first-class path.** An entry carries reviewer annotations (reviewer, qualification, date, comment), and a field for the *described musical
   impact* of the technique ("what it does to the listener and why"), which may be written by a highly qualified musician. Prof's explanations draw on that text.
4. **Machine-checkable constraints.** The same constraints used to guide generation are used by the validator (see `docs/AI-NOTATION.md`, M4). A technique should be
   expressible both as "how to produce it" and "how to recognise it".
5. **Generate and detect with one language (later capability).** Eventually the app should *read in* music, find known techniques in it, and flag passages it cannot explain
   for a human to describe, which can then become new library entries after review. This only works if techniques have a pattern/constraint form usable for matching, not just
   prose and prompt text. So the schema must separate: description, pattern/constraints, examples (as real score excerpts), impact (human text), sources, review status, and relations
   (prerequisites, alternatives, associated styles/composers/periods).
6. **Stable IDs and versions** so proposals, explanations and any later analysis results can cite `technique.id@version`.

## Where the content could come from (to investigate; verify every licence before use)
- Public-domain treatises (for example Fux on counterpoint, Rameau on harmony) and other pre-copyright sources, rewritten in our own words.
- Open-licensed textbooks such as Open Music Theory (believed to be CC-licensed; verify the exact licence and share-alike implications for a commercial product).
- Annotated corpora and research datasets (for example music21's bundled corpus, Humdrum collections, harmonic-annotation projects for Beethoven/Mozart), checking dataset licences.
- Published academic studies of composer style, used as *references and ideas*, never copied.
Expect to need a literature review step and, ideally, a qualified music-theory reviewer before anything is marked `approved`.

## Model and hosting: deliberately undecided
Options to evaluate and possibly offer side by side (provider interface in `packages/ai` already allows this):
| Option | Notes |
|---|---|
| Hosted frontier model through our backend proxy | Best expected quality; needs auth, metering and cost control; user scores leave the device. |
| User brings their own key (BYOK) | Cheap for us; more setup for users; key handling and privacy need care. |
| Open-weights model we host | Control and privacy; operations cost; quality must be measured on our benchmark. |
| Small on-device model for simple tasks | Offline and private; limited musical ability; useful for explanation or checks. |
Decision criteria: quality on the M5 benchmark, latency, cost per request, privacy of users' compositions, licensing, offline needs, and tablet/phone constraints.
Review this when we start M4/M5, with benchmark results in hand.
