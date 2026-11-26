# Measuring how accurate Prof is (2026-11-26)

## First live run (2026-11-26, gemini-4-neon at low thinking, one run, word-matched library): version 1 is too easy
82 answers, no failed requests, 88 requests, 392,321 tokens (185,129 of them thinking). Results in `benchmarks/accuracy/`.
| Kind | prof | bare |
|---|---|---|
| Spot a planted fault | 10 of 11 as marked; 11 of 11 after the correction below | the same |
| Write a named cadence or non-chord tone | 10 of 10 | 10 of 10 |
| Name a chord | 10 of 10 | 10 of 10 |
| Explanations | not yet marked | not yet marked |
- **Correction:** the one "miss", err-09, was a fault in the test. Its "clean" passage had a tenor A4, above the usual C3-G4, and passed because the app's check allows two semitones. Both methods named it, correctly. Clean passages must now meet the strict range, so the fault items built today differ a little from the ones in that run; do not compare them item by item.
- **What it shows:** on short, basic tasks this model does not need Prof's grounding. The test cannot show a difference between methods, because both are at the top. It does not show that Prof is accurate on long pieces, full piano-and-choir writing, applied technique, or subtle faults.
- Five composed answers were read by hand (deceptive cadences and a 4-3 suspension) and were right.
- On the two chords where the engine disagrees with the human analyst, `prof` answered with the human's reading, so the engine's label did not lead it astray there.

## Version 2: harder items, first run 2026-11-26 (gemini-4-neon, low thinking, one run, model-picked library)
26 items (`packages/ai/src/accuracy-hard.ts`): 10 eight-bar passages with 0 to 2 hidden faults, 10 harder chords, 6 melodies to harmonise with demands at named bars. 78 requests, 469,512 tokens (272,283 thinking). One bare chord request timed out. Results: `benchmarks/accuracy/2026-11-26-gemini-4-neon-v2.json`.
| Kind | prof, as marked | bare, as marked | prof, after review | bare, after review |
|---|---|---|---|---|
| Hidden faults | 9/10 | 8/10 | 10/10 | 9/10 |
| Hard chords | 9/10 | 8/9 | 9/9 | 8/8 |
| Composing to demands | 4/6 | 5/6 | 6/6 | 5/6 |
| Total | 22/26 | 21/25 | 25/25 | 22/24 |

**The review was done after seeing the results, so read both sets of columns.** The changes:
- **hidden-03 was a faulty item.** Both methods reported a voice crossing and parallel octaves that the key did not have. The crossing is real (tenor A4 above alto G4); the checker missed it because another bar had split parts (see below). The octaves also fit the question's definition, between notes in an eight-part bar.
- **hardchord-06 is set aside.** The human analysis calls it a diminished seventh applied to ii (root A sharp). The score spells it from F double sharp and it returns to V, which supports the answer both methods gave. A diminished seventh's root cannot be settled by its sound.
- **compose-04 (prof) and compose-05 (prof) had deceptive cadences the engine missed:** the dominant passes through a diminished chord on its way to vi, and the detector wants the dominant immediately before. compose-04 (bare) never reached vi: a real miss, as was hidden-07 (bare, a missed parallel).
- **Still too close to the top** to show a reliable difference between the methods, from one run.
- Hidden items no longer use bars with split parts, so the set differs from the one in this run.

### Faults found in our own tools
1. **The rule checker silently skips a whole part that has any chord (divisi) in the stretch checked** (`usable` in `packages/core/src/rules/context.ts`, and three single-line rules in `builtin.ts`). Crossing, parallels and other checks vanished for that part, and the app showed no problem. None of the 20 pilot pieces has a sung part with chords. **Fixed 2026-11-26:** a sung part that splits is now checked along its highest and its lowest notes (crossing and spacing only between the facing notes; Tidy and automatic repair report chord problems and never move a chord). Instrument parts with chords, and middle notes of a three-way split, are still not checked, and the Problems panel now says so. The fix showed that the library's own eight-part example had four sets of parallel octaves while saying it had none; it has been rewritten.
2. **The deceptive-cadence detector missed a dominant that passes through a diminished chord to vi.** **Fixed 2026-11-26.** Re-marking the saved composed answers with the fixed engine gives the same results as the hand review above (the two `prof` answers now pass; the `bare` answer that never reached vi still fails).
3. A chord item whose root is a diminished seventh should not be asked as "name the root".

## Version 3 (not built)
At this size the model handles these. Next: whole-song questions, several techniques sustained over 16 bars or more with piano, judging which of two settings is better and why (against the owner's ratings), and repeats to measure variation.

## Version 1
41 items (`packages/ai/src/accuracy.ts`), the same every time. Every third item of each kind is held out.
| Kind | Items | How it is marked |
|---|---|---|
| Spot a planted fault | 11: two each of parallels, crossing, spacing and range, and 3 clean passages. Each is checked to have exactly that fault by the rule checker | automatically, from the final `ANSWER:` line |
| Write a named cadence or non-chord tone | 10 (four cadence types, a suspension, a passing note) | the engine's detectors on the first option Prof would show. A "not found" needs a person's look |
| Name a chord in a real song | 10 songs from the analysed set, one chord each | automatically against the human analysis; root first, quality second. Needs the local song copies (not in the repository) |
| Explain a technique | 10, with checklists from source-checked entries | a person, on a shuffled sheet that hides which method answered |

Each item is asked two ways: **prof** (as the app asks: library, engine analysis, rule list) and **bare** (the question alone). Reading the results:
- With about 10 items of a kind, one or two items' difference is noise. Use `ACCURACY_RUNS` to repeat.
- In `prof`, explanation questions can be helped by the very library entry the checklist came from: that shows whether Prof passes the library on correctly, not whether the library is right.
- In `prof`, spot-the-fault gets the list of rules checked, and library entries chosen partly from the faults the engine found: this is how the app behaves, but it is a hint.
- In `prof`, chord questions include the engine's own reading. The engine disagrees with the human on 2 of the 10, so these show whether Prof can overrule a wrong or doubtful label.
- A human analysis can be debatable; read any miss before believing it.

Run: see the top of `packages/ai/src/accuracy-live.test.ts`. A rehearsal with a stand-in sent 82 requests with about 160,000 input tokens; a real model adds its replies and thinking. Requests and tokens are capped (120 and 600,000 by default).

# Background and sources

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

## Keeping it useful
Report each kind separately: one combined score would hide where Prof is weak. Run each item more than once, since answers vary between runs. Record every real wrong answer the owner meets as a new item.
