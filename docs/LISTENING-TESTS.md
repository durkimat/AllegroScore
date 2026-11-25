# Quick listening tests

Purpose: check the library's emotional-effect claims (`effect` blocks) against what people actually hear, with a test that takes about five minutes and can be repeated.

## How a session works
- 7 trials: 5 pairs and 2 control trials, chosen and ordered from a seed (control trials are never first or last). Versions A and B of each pair are randomly swapped per session, and answers are un-swapped when counted.
- After each pair, the same five questions every time: more tense (A / B / no difference), more finished (A / B / no difference), preference (A / B / none), a word for B (a–e), strength of the feeling in B (1–5).
- Controls have one right answer: "are these the same?" (identical audio), "which is louder?" (pp against ff), "which has the higher top line?" (octave shift).
- A session counts only if every control is right. Failed sessions are kept but ignored in the totals.

## Stimuli
Four-voice choral phrases (SATB). Harmonised versions are written by the library's harmoniser with chords forced per beat, so the two versions of a pair differ only in harmony and both pass the chorale rules (tested). Pairs: authentic against deceptive ending, authentic against half cadence, authentic against plagal, triad against dominant seventh, major against minor, minor ending against Picardy third, plain resolution against a 4-3 suspension.

## Predictions
Each pair carries claims taken from the effect wording of the techniques involved (for example, a half cadence should sound less finished). `summarise` counts answers per pair and gives a verdict per claim: supports (the predicted answer is the most common and over half), contradicts (under 34%) or inconclusive (anything else, or fewer than 5 counted answers).

## Where it lives
- `packages/techniques/src/listening.ts` (data and pure functions) and `listening.test.ts`.
- App: File, Listening test. Results are kept in this browser's local storage and can be exported as JSON.

## Limits
- Synthesised or sampled sound, not a choir. Instrument timbre can affect emotion judgments.
- One person's answers are an anecdote. The verdicts mean something only with many listeners, and nothing here upgrades a technique's `effect.basis` to `survey` automatically.
- The "major against minor" claim comes from a summary of a study I did not read in full.

## Hosted version (backlog)
Consent and privacy notice, anonymous participant ids, rate limiting, attention checks as above, credits as incentive, server-side storage and aggregation, a minimum number of listeners per pair before a claim is upgraded.

## Reviewing benchmark pieces
Listening test, then **Compare Prof's pieces…** plays the pieces from `benchmarks/<run>/` one after another and takes ratings (interest and musicality 1 to 5, keep or not, notes), saved in the browser and exportable as CSV. One list of pieces: the big **Piece N of M** at the top left says where you are, the progress bar and percentage on the right say how many you have rated, and a row of numbered squares (green when rated, outlined for the current one, grouped and labelled by request) jumps to any piece. Previous and Next always walk the whole list in order (or skip rated pieces if you ask); the left and right arrows do the same. It opens at the first piece you have not rated. The method and model are hidden until you save a rating (switchable). The order within each request is shuffled once per listener and remembered.
