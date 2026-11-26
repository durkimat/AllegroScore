# Learning from music (2026-11-26)

**Step 1 is built** (`packages/core/src/corpus/passages.ts`; five CC0 songs in `benchmarks/learning/`). It picks: a two-bar tune that comes back moved, or with at least a quarter of the notes under it changed; places where the accompaniment gets much busier, thinner, higher or lower; the stretch where the engine is least sure of the harmony; the highest sung note; and the ending. It assumes the first part is the voice, and compares only exact returns of a tune (a varied return is missed). Whether the picks are interesting is for a listener to say. Steps 2 to 4 are not built.

The owner's idea: read a score, name the techniques we know, make our best guess at what we cannot name, and put those in a list that an ordinary listener can comment on and that waits for later matching or a professional.

## Where we start from
The engine can name chords, four cadences (authentic, half, plagal, deceptive) and four non-chord tones (passing, neighbour, suspension, appoggiatura), and measures rhythm and texture. Only 47 of the 209 library entries have an example the engine must recognise, and those checks are of these features. So at first most of a piece will be "not yet named". New detectors are the main work, and the backlog will show which are worth building.

## The loop
1. **Read** a score that is public domain, CC0 or the owner's own.
2. **Name** what the detectors find, each with its place and how sure the engine is (doubtful chords are already marked).
3. **Pick out** passages worth asking about: something repeats or comes back changed; the texture, rhythm or register changes sharply; a run of doubtful chords or unclassified notes; the place is a high point or an ending.
4. **Guess**: a model describes what may be happening and which library entry might fit. It is stored as a guess, with the model's name.
5. **Ask a person**, with a card in plain words: play these bars; what do you notice; does it feel like it is building, resting, surprising; what seems to cause that? No theory terms needed. "I can't tell" is a good answer.
6. **Backlog**. Each item: piece and bars, engine facts, model guess, listener comments, status (`new`, `heard`, `matched`, `confirmed`, `rejected`, `for a professional`). A pattern seen in several pieces moves up.
7. **Match again** whenever a detector or entry is added.

## Guard rails
- A model's guess never becomes a library entry without a check against a source or review by a person who knows theory. A listener's comment is evidence about the **effect**, not proof of the technique's name.
- The library keeps descriptions of techniques, never passages copied from pieces. The backlog points to bars in a score; new library examples are written fresh. This follows the owner's rule: sequences of techniques are fine, copied bars are not.
- Scores under copyright stay out unless the owner has the right to use them.

## Steps
1. A command-line report over five CC0 songs that writes the backlog file (no model calls). The owner judges whether the picked passages are interesting.
2. Add the model's guess, within a stated request budget.
3. A "What's going on here?" screen in the app: play, comment, set status.
4. Build detectors in the order the backlog suggests.
