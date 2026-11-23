# Prof benchmark, 2026-11-23 (FreeLLMAPI free tiers)

10 tasks x 2 runs x 5 models through the real pipeline (parse, bar lengths, range, theory checks, one retry). "Worked" = at least one valid option (or an answer, for the question task). Runs that failed with a busy/rate-limit error are counted as service errors and left out of the other columns.

**Read this with care:** free tiers ran out part-way. `gemini-3.5-flash` and `glm-5.3-flash` returned only rate-limit errors, so there is no data on them. `gpt-oss-120b` answered 11 of 20 and `qwen3.8-27b` 8 of 20 (3 of those were HTTP 413, a request-size limit on that route). Small samples; not a ranking.

| model | runs | worked | first try | service errors | proposals/run | seconds/run | tokens/run |
|---|---|---|---|---|---|---|---|
| auto | 20 | 15/20 | 4/20 | 0 | 1.4 | 14.1 | 5948.6 |
| gemini-3.5-flash | 20 | 0/0 | 0/0 | 20 | - | - | - |
| gpt-oss-120b | 20 | 11/11 | 8/11 | 9 | 2.2 | 23.8 | 4475.4 |
| glm-5.3-flash | 20 | 0/0 | 0/0 | 20 | - | - | - |
| qwen3.8-27b | 20 | 5/8 | 5/8 | 12 | 1.6 | 18.6 | 1443.3 |

| task | auto | gemini-3.5-flash | gpt-oss-120b | glm-5.3-flash | qwen3.8-27b |
|---|---|---|---|---|---|
| 1. Rework Gloria S1 bars 5-6 | 2/2 | n/a | 1/1 | n/a | 1/1 |
| 2. Fill empty alto bars 3-4 | 2/2 | n/a | 1/1 | n/a | 0/1 |
| 3. Harmonise a melody (A, T, B) | 1/2 | n/a | 1/1 | n/a | 0/1 |
| 4. Avoid parallel fifths A/B bar 2 | 2/2 | n/a | 1/1 | n/a | n/a |
| 5. Explain (question, no change) | 2/2 | n/a | 1/1 | n/a | 1/1 |
| 6. Make bar 2 more interesting (soprano) | 2/2 | n/a | 1/1 | n/a | n/a |
| 7. Add a suspension before the cadence | 1/2 | n/a | 1/1 | n/a | 1/1 |
| 8. Alberti bass for the left hand | 2/2 | n/a | 2/2 | n/a | 1/1 |
| 9. Rework Gloria S1 bars 1-2 keeping the words | 1/2 | n/a | 1/1 | n/a | 0/1 |
| 10. Continue the soprano line | 0/2 | n/a | 1/1 | n/a | 1/1 |

## What it shows
- `auto` (the router's choice): worked in 15 of 20; failures were replies cut off before the JSON ended (3, on the "harmonise" and "continue the line" tasks) and 2 options rejected for real theory or bar-length problems. First-try success was low (4 of 20) because the retry and silent bar-padding often fixed things.
- `gpt-oss-120b`: when the service answered it worked every time (11 of 11, 8 first try), about 24 s per run.
- `qwen3.8-27b`: 5 of 8, with 3 HTTP 413 errors and the lowest token use.
- Change made after this run: a cut-off or empty reply is asked again once, for at most 2 short options.

## Suggested default
`gpt-oss-120b` when it is available, `auto` otherwise. Re-run when quotas have reset (`PROF_LIVE=1 ... PROF_RUNS=3`, see `PROF-MODEL.md`).
