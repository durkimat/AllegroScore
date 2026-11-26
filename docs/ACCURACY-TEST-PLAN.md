# Measuring how accurate Prof is (proposal, 2026-11-26; not built yet)

## What to test, and where the right answers come from
| Kind of task | Where the answer key comes from | How it is marked |
|---|---|---|
| Name the chord, key or cadence at a place in a score | Human analyses of real scores | automatically |
| Spot the rule error in a short passage | We plant a known error in a clean passage | automatically |
| Write a passage that uses a named technique | The engine's detectors, where one exists | automatically where possible, else by ear |
| Explain a technique | A checklist of points from a source-checked library entry | a person, or a model whose marking a person spot-checks |
| Exam-style theory questions | Questions we write from the above | automatically (multiple choice) |

Making questions from marked-up scores avoids copying anyone's exam paper, gives as many questions as we like, and lets us hold some back so the library is never tuned to them. Every question set needs a held-out part that is never used to improve entries or wording (as the retrieval "fresh set" is).

## Sources, with the licences as read on 2026-11-26 (from each project's own README or dataset card)
| Source | What it holds | Licence | Use here |
|---|---|---|---|
| [When in Rome](https://github.com/MarkGotham/When-in-Rome) | Roman-numeral analyses of many pieces | CC BY-SA 4.0 for the project. It gathers work from several places, so check each part's own terms. Scores have separate licences | Already used to check the chord detector (figures only kept) |
| [OpenScore Lieder](https://github.com/OpenScore/Lieder) | About 1,300 songs (scores) | CC0 | Free to use, including as test scores |
| [DCML corpora](https://github.com/DCMLab/distant_listening_corpus), including the [Mozart sonatas](https://github.com/DCMLab/mozart_piano_sonatas) and [Beethoven quartets](https://github.com/DCMLab/ABC) | Expert harmony, phrase and cadence labels | CC BY-**NC**-SA 4.0 (non-commercial). A search summary called the Mozart set CC BY; the repository says NC, which we follow | Not without permission if AllegroScore may ever be commercial |
| [MusicTheoryBench](https://huggingface.co/datasets/m-a-p/MusicTheoryBench) | 367 college-level questions with answers | the card says only "cc": which Creative Commons licence is not stated, and we have not checked where the questions came from | Ask the authors before using. Models may also have seen it in training, which would flatter scores |
| Algomus data (fugue analyses) | Subjects, countersubjects and more | licence not confirmed | Check at algomus.fr/data |
| Exam boards (ABRSM, Trinity, AP) | Past papers | papers are sold or posted for study; we found no open licence | The owner may use them privately to judge answers. Do not put them in the repository |

Not searched yet: Open Music Theory's worksheets and answer keys, and openly licensed university quiz banks.

## First version (about 40 items)
10 chord/cadence reading, 10 planted errors, 10 "use this technique", 10 explanations. Report each kind separately: one combined score would hide where Prof is weak. Run each item more than once, since answers vary between runs. Record every real wrong answer the owner meets as a new item.
