# Retrieval quality (2026-11-25, 193 entries)

How well does `selectTechniques` find the right technique for a composer's request? Measured on three sets of realistic requests (`packages/techniques/src/retrieval-set-natural.ts`; a request counts as found when any of its acceptable entries is ranked first, or in the top three).

| Set | What it is | First | Top three |
|---|---|---|---|
| Original library set | 70 requests written when the library had 65 entries | 90%+ | 98%+ (the older retrieval test) |
| Tuned set | 87 requests the ranker was developed against, and whose wording was copied into the asked-as phrases | 94% | 99% |
| Held-out set | 39 requests written after tuning, but later partly copied into asked-as (so contaminated) | 90% | 97% |
| **Fresh set** | 39 requests written after the asked-as phrases existed and never added to them; includes the composer's own early requests ("make this truly exciting", "the piano part needs to be far more complex") | **46%** | **67%** |

**The fresh set is the honest number.** The first two climbed because I wrote the phrases while looking at those requests; that proves the mechanism works for known wording, not that it copes with new wording. A test fails if a fresh request is ever added to the phrase list.

## What was done
1. Retrieval now also matches each entry's plain-language "when to use" and "impact" text.
2. A small table of everyday-to-technical bridges (for example "faster and louder" to acceleration, "upside down" to inversion). Each adds one or two discriminating words; generic words made things worse and were removed.
3. Common filler words are ignored ("music", "sound", "piece", "want").
4. Every entry has three or so "asked as" phrases in everyday language (`asked-as.ts`).
5. A bug found along the way: my first set of bridge patterns lost their word-boundary markers when written, so most never fired. Fixed; the numbers above are after the fix.

## Why word matching stops here
The fresh misses are abstract or figurative requests ("a feeling of waiting and anticipation", "something spacious and slightly eerie", "sing the same words over and over with small changes"). A person maps these to techniques by knowing what the techniques do; a word counter cannot. More phrases help only for requests close to the phrases.

## 2026-11-26: re-measured at 209 entries, and model-assisted picking built
On the fresh set the word ranker now puts an acceptable entry first for **16 of 39 (41%)** and in the top three for **24 (62%)**: down from 46% and 67% at 193 entries, as new and edited entries compete for the same words. But it is in the **top 15 for 36 (92%)** and the **top 20 for 37 (95%)**, so a model choosing from 20 could do much better. The two it still misses are "sing the same words over and over with small changes" (rank 26) and "something spacious and slightly eerie" (not matched at all).

`pickTechniques` (`packages/ai/src/pick.ts`) does this: a separate short request, the 20 candidates in alphabetical order so the ranker does not steer, and a fall-back to word matching if the call fails or names nothing on the list. `askProf` uses it only with `retrieval: 'model'`; the app does not turn it on yet. **It has not been measured with a real model.** `packages/ai/src/retrieval-live.test.ts` will do that (39 requests, about 58,000 input tokens in a rehearsal against a fake service). With 39 requests, and answer lists written by us, only a large difference will mean much; a good pick we did not list counts as a miss, so read the rows.

## 2026-11-26: measured live, and now on in the app
gemini-4-neon, one run over the 39 fresh requests, 39 extra requests, 71,294 tokens in all (about 1,800 a question, a quarter of it thinking). Results in `docs/coverage/retrieval-model.json`.
| An acceptable entry is… | Word matching | Model picks from 20 |
|---|---|---|
| first | 16 of 39 (41%) | **32 of 39 (82%)** |
| in the top three | 24 of 39 (62%) | **35 of 39 (90%)** |

It put a right entry first in 17 requests where word matching did not, and the reverse happened once. In two of its four top-three misses the right entry was not on the shortlist. Limits: one run, one model, 39 requests, and answer lists written by us. The app now uses it; a failed or unusable answer falls back to word matching. Anything above that says it is off or unmeasured is out of date.

## Earlier recommendation (the design above replaces it: a separate request lets the chosen entries be sent in full)
A two-stage retrieval: the word ranker proposes about 15 candidates, and the model that is already answering the request picks the best three to five from their one-line descriptions. The extra cost is a few hundred words in a prompt that is already being sent, and no extra request. This also fits "Prof as a brief builder". It should be measured on the fresh set before it is trusted: when the model-written brief was tried in the benchmark (condition FA) it chose cautious techniques and scored lowest, so the picking prompt needs to ask for variety and the engine's rhythm and texture facts should be part of it.
