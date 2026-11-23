# Building the library (plan, 2026-11-23)

The value of Prof is the library. This note records how it is built, tested and grown. Choral composition comes first.

## Three layers
1. **Rules** (checkable): what the engine can verify. 10 so far.
2. **Techniques** (recipes): what to do, with steps, examples (good, bad, before/after), checks and levels. 15 so far, all drafts.
3. **Effects** (why and how it feels): for each technique, the mechanism, the emotions it tends to create (valence and arousal), what changes the effect, and how sure we are. Added as a structured `effect` block (schema in `packages/techniques/src/schema.ts`). Evidence basis, from weakest to strongest: `draft` (our reading), `practice` (widely taught), `research` (published studies, cited), `survey` (our own listening surveys, with response counts).

## Testing the library (offline, no credits)
- **Executable examples** (`packages/techniques/src/examples.test.ts`): every example applies cleanly; "good" and "after" examples pass the technique's own checks; "bad" examples break at least one; an example's `detects` list names what the analysis engine must find (for example `nct:suspension`, `cadence:authentic`, `chord:V`). The library and the engine cannot drift apart. This also found two flawed drafts (a 7-6 example that was really a 9-8, and examples too thin for chord analysis) which are now fixed.
- **Retrieval** (`retrieval.test.ts`, cases in `retrieval-set.ts`): 45 realistic requests; 27 the library covers, 18 it does not. Baseline: right technique first for 19 of 27 (70%), in the top three for 25 of 27 (93%). The 18 uncovered topics are the build list below.
- Later: harmoniser rule errors over a corpus (done for 60 melodies), analysis accuracy against labelled chorales, and small capped live runs with the library on and off.

## Status after the first build-out
41 techniques (15 hand-checked seed entries plus 26 model-drafted and engine-checked ones), retrieval right-first 87% and top-three 98% on 45 covered requests. See `LIBRARY-COVERAGE.md`. The drafting pipeline is `tools/technique-specs.json` (the build list) -> `tools/draft-effects.mjs --specs` (drafting, with a request cap) -> `packages/techniques/src/ingest.test.ts` (the gate) -> `tools/update-library-index.mjs`.

## What to build first (choral piece), from the retrieval gaps (original list; now mostly done)
modulation; secondary dominants; sequences; imitation and canon; pedal point; word setting (stress on strong beats, melismas); divisi and eight-part writing (double choir, antiphony, doubling and spacing); climax and dynamics; Picardy third; cadential 6-4; appoggiatura; chromatic voice leading; common progressions (circle of fifths); texture contrast (unison to harmony); seventh chords.

## Sources
- **Our own wording always.** Share-alike and non-commercial texts are for reading only (see `PROF-SOURCES-SURVEY.md`).
- **Public-domain treatises** for ideas and examples: Fux, Rameau, Rimsky-Korsakov's *Principles of Orchestration* (public domain in the USA per Project Gutenberg; the Steinberg-edited 1946 text and non-US status unchecked), Berlioz (unchecked). Twentieth-century treatises (Schoenberg, Hindemith, Messiaen, Piston) are probably still in copyright: references only.
- **Shostakovich:** I searched and found no treatise or composition textbook by him; only a short 1947 article on his teaching principles and scholarship on his polyphonic technique from his student manuscripts. Tentative; a bibliography search would settle it.
- **Emotion research (open access, cited not copied):** Smit et al. 2020 (cadences, arousal and valence); Lahdelma and Eerola 2016 (single chords, seventh chords and nostalgia); Arthurs, Sheffield thesis (consonance, tension and relaxation). No open review of suspensions or tension-resolution was found: the survey fills that gap.
- **Corpora:** DCML Bach chorales are CC0 but have no chord labels and the README admits many wrong accidentals, so they need correcting before statistics. UCI Bach Choral Harmony (60 chorales with chord labels, CC BY 4.0) suits analysis accuracy tests (pitch classes only). The BCMCL (120 chorales, four label tracks) and Condit-Schultz encodings (371 chorales): licences unconfirmed, because Zenodo blocked automated access (HTTP 403); check the two Zenodo pages by hand. DCML Mozart sonatas are CC BY. Chopin mazurkas are CC BY-SA (reference only). Distant Listening is non-commercial (not usable).

## Learning from scores: ingest, analyse, flag, ask
The system ingests a score, runs the analysis engine against the library, and marks anything that matches no known technique or breaks a rule without a recognised reason. Each flagged passage becomes a question set for listeners (feelings, effects) and, where useful, an expert (name it, explain it). Answers feed a new draft entry. This needs the library to be extensive first, so it follows the choral build.

## Listening surveys (design; to build after the library has body)
- **Matched pairs:** the same melody with its original harmony and a version differing in one technique only, so a difference in response is attributable.
- **Questions:** emotion words (picked from a fixed list, with an "other" box), tension, preference, and a few forced choices.
- **Attention checks:** control items with known answers (an obvious major against minor pair, an identical pair, a repeated item). A failed check discards the session. Credits are awarded only for sessions that pass.
- **Evidence rule:** an effect moves from `draft` to `survey` only after enough independent responses agree; the library shows the number and agreement. Contradicting results lower the confidence rather than being hidden.
- **Staging:** (1) a listening-test mode inside the app with the composer as the first participant; (2) hosted, with accounts, consent, payment/credits and privacy (part of the hosted-product backlog); (3) feed results into entries automatically with reviewer sign-off.
- Needs: ethics and consent wording, no personal data beyond what is needed, a clear statement of how answers are used.
