# Prof benchmark on Gemini, 2026-11-23

10 tasks, one run each, 4 models, through the real pipeline (parse, bar lengths, range, theory checks, one retry). 60 requests in total (the cap), 104,146 prompt tokens and 18,994 completion tokens as reported by the service (thinking tokens may be billed separately; read spend from Google's usage page).

| model | worked | first try | seconds per ask (median / worst) | requests per ask | tokens per ask | options per ask |
|---|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 10/10 | 6/10 | 1.5 / 3 | 1.5 | 3.0k | 1.2 |
| gemini-3.5-flash | 9/10 | 4/10 | 25 / 53 | 1.5 | 7.0k | 2.2 |
| gemini-3.8-flash | 8/10 | 5/10 | 82 / 153 | 1.3 | 7.8k | 2.1 |
| gemini-3.1-pro-preview | 8/10 | 5/10 | 46 / 99 | 1.3 | 5.6k | 1.5 |

Failures: 3.5-flash one malformed reply; 3.8-flash two cut-off replies (harmonise, suspension; each after 150 s); 3.1-pro-preview a cut-off reply (harmonise) and an error (continue the line).

## What it shows
- **Latency is set by the model's thinking, not by how much music is selected.** A 1-bar task took 29 s on 3.5-flash and a 12-cell task 53 s; on flash-lite both took 1-2 s. The prompt is about 1.7k tokens per call whatever the selection (almost all of it the fixed instructions and notation guide), so the input hardly grows with the selection.
- **"Worked" means the options passed the automatic checks, not that they are good music.** Quality still needs a musician's eye and ear. Flash-lite returned fewer options per ask (1.2 against 2.2).
- Extra requests per ask are mostly the retry after a failed check; the hard task (harmonise three voices) is where the slower models were cut off.
