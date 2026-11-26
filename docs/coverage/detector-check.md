# Does the analysis engine agree with human analysts? (2026-11-26)

The engine's chord at each human Roman-numeral label, compared by **root note** (the key and Roman numeral give the human root). 176 songs from the OpenScore Lieder Corpus with the When in Rome human analyses (read for checking only); 3 could not be used.

| | Count | Share |
|---|---|---|
| Human chord labels | 13772 | |
| Labels with a single root we could compare (augmented sixths and similar left out) | 13277 | 96.4% of labels |
| Engine found a chord at that moment | 13242 | 99.7% |
| **Engine's chord has the same root as the human's** | 9839 | **74.1%** of comparable labels |
| Engine has the human's root somewhere in the same span | 11180 | 84.2% |

## By kind of chord
| Kind of human label | Count | Same root as the engine |
|---|---|---|
| triad, root position | 5877 | 83.5% |
| seventh chord | 3359 | 68.5% |
| triad in inversion | 2812 | 67.4% |
| applied (secondary) chord | 1105 | 59.5% |
| chromatic root (flat or sharp) | 124 | 61.3% |

## When they differ, how
| The engine's root is | Count |
|---|---|
| a minor third above | 659 |
| a major third above | 524 |
| a fifth above | 468 |
| a major sixth above | 438 |
| a fourth above | 410 |
| a tritone away | 212 |

## Can the engine tell when it is unsure?
A label is marked doubtful when another reading fits nearly as well, when it is a chord type the engine is weak on, or when the bass does not fit (`doubtfulChord`). Prof is told which is which.
| Label | Count | Same root as the human |
|---|---|---|
| Not marked | 8454 (63.8%) | **85.9%** |
| Marked doubtful | 4788 (36.2%) | 53.9% |

The rule's thresholds were picked from these songs; split into two halves of the songs, both halves gave about the same figures.

## What was tried, and what it showed (2026-11-26, 176 usable songs)
| Version | Agreement |
|---|---|
| One chord per beat, best single chord for the notes (the original) | 70.4% |
| + choose the run of chords at once, with a prior for the key and common progressions | 71.5% |
| Half-beat steps without that | 73.4% |
| Both (in use) | **74.1%** (this report) |
| Both, with quarter-beat steps | 72.0% |

- **Correction:** an earlier version of this report gave a gain from 68.0% to 74.4%. That was on the 57 songs the settings were chosen on. On all 176 the gain is about 3.7 points: the level held, but the original method does better on the wider set than on those 57.
- **The size of the time step matters most.** The key prior and progression bonuses are worth about 1 point.
- **Still weak:** chords that need the next chord to be understood, chromatic chords, sevenths with decoration, and diminished chords. Passing and decorative notes are the main cause. A model that first removes non-chord notes, or one trained on the human analyses, is the next step; the second needs the analyses used as training data, which their licence has not been checked for.
- Set `CHORD_WEIGHTS` (a JSON object over the defaults, or `off`), `CHORD_DIVIDE` and `CHORD_COMPOUND` to try other settings; the run then appends one line to /tmp/sweep.txt and leaves this report alone.

## Reading this
The engine labels each half-beat from the notes sounding in it, so it sees passing notes, decoration and thin textures that a human analyst reads through. Songs for voice and piano are full of arpeggios, passing notes and pedals, which makes the comparison harder than for plain chorales. The root is a lenient test (it ignores quality and inversion), so the real agreement on the full label is lower. A human label can also cover several beats where the engine changes chord. Treat the figures as a baseline to improve on, and the list of kinds as where to look first.
