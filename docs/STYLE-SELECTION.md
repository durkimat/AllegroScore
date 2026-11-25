# How a style is chosen (design and first version, 2026-11-25)

**The composer chooses. Prof offers.** Given a melody, Prof reads it, scores a set of styles against what it finds, and offers two or three contrasting styles with the reasons in plain words. The composer picks one (or asks for each in turn); nothing is chosen silently.

## What is measured (`melodyProfile` in `packages/core/src/analysis/style-suggest.ts`)
Taken from one line (the top singing part by default): the key's mode, the range in semitones, how much moves by step or by leap, how many notes are outside the key (chromatic), whether it uses five notes or fewer (pentatonic-like), triple or compound metre, how many notes are dotted, start between the beats, or last a half note or longer, how busy it is (notes per beat), and whether the leading note ever appears (a tune without it can be modal).

## How a style scores (`suggestStyles`)
Nine styles, each a few plain rules with points: Renaissance polyphony, Baroque, Classical, Romantic, folk or hymn, lullaby or barcarolle, march, jazz or pop, minimalist process music. Each rule that fires adds its points and its reason ("in a rocking compound metre", "no leading note, so it can be modal"). The three best are offered, best first. Each style names its library entry and a few characteristic techniques, which go in front of Prof.

## Honest limits
- The rules are simple and hand-set. They are a sensible start, not measured against listeners. As the corpus statistics grow (`docs/coverage/corpus-gap-report.md`) the rules can be replaced by distances to measured profiles of each repertoire.
- A melody alone does not decide a style: a plain stepwise tune can be a hymn, a folk song, a Renaissance motet line or a lullaby. That is why several contrasting suggestions are offered, and why the reasons are shown.
- Not yet in the app: the function exists and is tested, but the Prof panel does not show the suggestions, and the pilot benchmark does not yet use them.

## How it fits the pilot
For each well-known tune the pilot can compare (a) no style given, (b) Prof's top suggestion, and (c) the other two, to see whether a melody-aware style choice helps and which style listeners prefer.
