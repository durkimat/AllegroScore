# Pilot plan v2: does a structured brief make Prof's music better? (2026-11-25, agreed in outline with the project owner)

## Why a new plan
The first two rounds (59 pieces, then 26 more) showed three things: the starting piece was heard so often that familiarity may have lifted the ratings; the same method (a bare model, no brief) scored 1.8 in round one and 3.8 in round two, so rater drift and run-to-run variation are as big as any effect we are testing; and rule errors did not predict the ratings. The new plan fixes the measuring before it changes the method. Nothing here has been run yet.

## Starting points
- **Greensleeves** (modal, minor, 6/8), **Ode to Joy** (classical, stepwise major), **Habanera** (chromatic descending minor, dance rhythm), **Dies irae** (unmetered plainchant, modal, no harmony given), **Brahms's Lullaby** (lyrical, triple time). All public domain. Words: the traditional text, or "ah" (Latin for the chant).
- **Needed before the pilot:** each melody entered from a source that has been checked (the melodies were not typed from memory, to avoid a wrong note in a tune the listener knows well). Public-domain scores (IMSLP, or the music21 corpus) are the likely sources; the owner knows Greensleeves best and can check it.
- The old demo (plain block chords) stays as one start among several, and a short chord progression with no tune as another.
- **Gate before any rating:** the original melody must come back unchanged. A method that alters it fails automatically.

## Conditions (each aimed at one question)
1. **Bare:** the model asked directly with the request.
2. **Prof as shipped:** library, rule checks, one retry.
3. **Short brief:** three or four named techniques and the rhythm plan (the shortest brief that beat the control last time).
4. **Tune-aware brief:** the engine reads the melody (`melodyProfile`, `suggestStyles`), proposes a style and the techniques that suit it, and builds the brief from them.
5. **Draft then revise:** the model writes a first version; the engine reports texture notes (`textureNotes`) and rule errors; the model revises. Tests Prof as a second pass.
Dropped: the longer briefs (rules, engine facts) and the model-written brief, which scored below the control.

## Style
For each tune the pilot compares no style given, Prof's top suggested style, and the other two suggestions (`docs/STYLE-SELECTION.md`), so we learn whether a melody-aware style helps and which style listeners prefer.

## Measuring
- **Ratings** 1 to 5 for interest and musicality, plus keep or not, **and pairwise choices** ("which would you rather hear again?"), which drift far less.
- **Anchors in every session:** a floor (the plain starting piece) and a gold standard (a Bach chorale harmonisation of a tune, from the CC0 corpus, or another well-regarded arrangement), so the scale can be calibrated each time.
- **Hidden repeats:** two or three pieces played twice without saying so, to measure how much a listener disagrees with themselves.
- **Blind and shuffled:** method, model and brief hidden until after rating; order randomised; about 20 pieces per sitting; a second listener if possible.
- **Engine measures**, fixed in advance: tuplet use, ties, piano independence from the voices (`rhythmFacts`, `pieceFeatures`), rhythm spread, harmonic variety, with rule errors as a secondary figure only. The comparison with real music is `docs/coverage/corpus-gap-report.md`.

## Decision rule (set now)
A condition counts as better only if it wins on average over at least three runs per tune by more than the anchor and repeat noise.

## Size and cost
- **Pilot:** two tunes, four conditions, two runs each: 16 runs, about 40 requests, roughly 1.2 million tokens (about 30,000 per request for neon at medium thinking).
- **Full version:** four tunes, three runs: about three times that. Only if the pilot shows a signal.
- A per-run cap on requests and tokens is set in the harness (`QUALITY_MAX_REQUESTS`, `QUALITY_MAX_TOTAL_TOKENS`) and the key is never printed.

## Run on 2026-11-26
Tasks L1 (Brahms lullaby) and L2 (Greensleeves); conditions F0 (bare), F1 (short brief), F5 (tune-aware brief) and R (draft then revise); gemini-4-neon at medium thinking; two runs; the first usable option of each run. **16 pieces, none dropped, the melody unchanged in all 16.** 21 requests, 499,340 tokens (376,997 of them thinking), against the estimate of 1.2 million. Pieces and per-piece figures are in `benchmarks/pilot-2026-11/manifest.json`; figures by method are deliberately not written here until the listening is done, so the listener can read this page. Comparison pieces added: Brahms's own song and a published four-part hymn setting of Greensleeves (strong), and one held chord per bar (weak). The review screen offers this set first, with three hidden repeats and names withheld until everything is rated. Not done: the style comparison, and a second listener. The decision rule asked for at least three runs per tune: with two, treat any winner as a lead to test, not a result.

## Results (project owner's ratings, received 2026-11-26)
`benchmarks/pilot-2026-11/ratings-matthew.csv`: 20 pieces and 3 hidden repeats, rated blind. The sound bank cannot load when the app is opened at a plain http network address (found afterwards, from the owner's screen), as the owner's copy is; if it was opened that way for these ratings, the choir was the basic synthesiser throughout. Repeats: unchanged once, up one point on both scales twice.
| Method (4 pieces each) | Interest | Musicality | Kept |
|---|---|---|---|
| F0 bare | 4.0 | 4.25 | 3 of 4 |
| F1 short brief | 4.5 | 4.25 | 3 of 4 |
| F5 tune-aware brief | 4.5 | 4.25 | 3 of 4 |
| R draft then revise | 4.75 | 4.25 | 4 of 4 |
- **No winner under the decision rule:** the gaps are no larger than the listener's own wobble, with two runs. R is a lead to test. Greensleeves scored higher than the lullaby for every method on interest or equal.
- Rule errors again did not predict ratings (several Greensleeves pieces with 11 to 14 errors were rated 5).
- **The comparison pieces did not calibrate well.** Each lacks parts the others have, and the Brahms file gives the singer an oboe sound (MIDI program 69), heard as a trumpet. Next time, comparison pieces need the same forces.
- **Owner's main finding: the parts plod.** Little free, flowing movement or counterpoint, most obvious on Greensleeves; piano figures that never change.

### The plod, measured (one-off script, same measure on both)
| | 30 Bach chorales (music21 corpus, statistics only): quartiles | 16 pilot pieces: range |
|---|---|---|
| Lower-voice notes that start while the tune holds a note | 23% / 27% / 32% | 0% to 12% |
| Lower-voice bars with the same rhythm as the bar before | 2% / 4% / 10% | 13% to 44% |
Piano bars copying the previous rhythm: 32% to 100% (169 songs for voice and piano: median 53%, upper quarter 69% and above). The three pieces the listener called regular in the piano were at 86% to 100%. Chorales are one style, with four voices and no piano, so these are a direction, not a target. Causes not yet tested: nothing asked for counterpoint, and the texture plan used by F5 says the piano "supports with a steady figure" (F0, F1 and some R pieces have very regular pianos too, so that line is not the whole cause).

## What is ready
- The harness has the pilot conditions: `F5` (tune-aware brief; `QUALITY_STYLE=0|1|2` picks which suggested style) and `R` (draft then revise), plus a pilot task `L1` (Brahms Lullaby: write alto, tenor, bass and piano under the melody) and a gate that records whether the melody was left exactly as it was (`melodyIntact` in the manifest). Example, when credit is available: `QUALITY_BENCH=1 QUALITY_KEY_FILE=... QUALITY_ONLY=L1-P1 QUALITY_CONDITIONS=F0-neon:medium,F1-neon:medium,F5-neon:medium,R-neon:medium QUALITY_OUT=benchmarks/pilot-2026-11 npx vitest run packages/ai/src/quality-bench.test.ts`.
- Sound: a General MIDI sound bank (MuseScore General through SpessaSynth) so listening is not held back by the old synthesiser. Not yet heard by the owner.
- A library of 209 techniques covering every topic in four curricula, checked in part against Open Music Theory and Rubin's text (`docs/CURRICULUM-COVERAGE.md`).
- Retrieval measured honestly (`docs/RETRIEVAL-QUALITY.md`): 46% right first and 67% in the top three on fresh wording, so condition 4 should not rely on word matching alone.
- Engine facts: rhythm, texture notes, the melody profile, and a check of the chord detector against human analyses (65% root agreement, a baseline to improve).
- Brief builder, benchmark harness with blind review and repeat runs, and pairwise "which would you rather hear again?" with a win-share table and CSV export.

## What is not ready
- The project owner's check of the newer melodies by ear (sources in `benchmarks/pilot-2026-11/README.md`); the pilot used Greensleeves before that check.
- Model-assisted retrieval (the word ranker proposes candidates and the model picks), which should be measured on the fresh set first.

