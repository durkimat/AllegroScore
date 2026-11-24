# Prof quality benchmark

Question: is the music Prof produces actually better than what it started with, and does the library, the theory checking, or the model make the difference? The earlier benchmarks (`PROF-BENCHMARK-*.md`) measured whether Prof returns a valid answer and cites real techniques. They did not measure musical quality. This one is for that.

Results from the first run are in `benchmarks/quality-2026-11/` (`README.md` there lists every file, its starting point, its prompt and its method, and `ratings.csv` is a sheet to rate them).

## What is compared
- **Tasks** (a starting score and a request): the whole 8-bar demo score; building up from its single soprano line; continuing a 4-bar phrase. The demo is plain on purpose: all eight voices move in parallel half-note block chords (it breaks the parallel rules 106 times itself).
- **Prompts:** a generic one ("make this more musically interesting...") and, for the whole score, the composer's own exact wording that gave the best result so far ("make this truly exciting... baroque embellishments... runs in thirds...").
- **Methods:**
  - **A** is Prof as shipped (library, theory checks, one retry, options still breaking a rule are dropped).
  - **B** is the same model asked bare (no library, no checks; only the notation must parse and the bars add up; rule problems are counted, nothing is dropped).
  - **D** is hand-written by Claude: melody, chords, texture and piano chosen by Claude, alto/tenor/bass written by the library harmoniser under those chords, bar 8 by hand. It is a reference for what a good writer can do with the same checks, and a test of "the model chooses the musical idea, the engine makes it correct".
- **Models:** gemini-4-hydrogen (fast), gemini-4-neon (deeper), gemini-4-carbon (deepest), each with a stated thinking effort.

- **Tidy first:** the whole-score starting point is also tidied by the rules engine first (Tidy voice leading, no AI), either with the app's rules (`TIDY-app`) or with doubling counted as parallel octaves (`TIDY-strict`, the harshest reading). The tidied scores themselves are pieces to listen to (`T1-P0`), and Prof is then asked the same requests about them (`TIDY-...+A-...`). This tests whether fixing the rule errors first improves Prof's results.

## What is measured
Objective, from `measure()` in the harness: rule errors (app rules, where a long unison or octave doubling is a warning), the strict count (doubling as an error, the engine's earlier behaviour) and warnings (this engine's voice-leading rules, whole score, to compare with the starting point), how many sung and piano notes there are, the share of notes shorter than a quarter note (a crude measure of movement), counts of dynamics and ornament marks, tokens (thinking included), seconds, and how many options were dropped and why. None of that says whether the music is good. **Human ratings are the real measure**: 1 to 5 for interest and musicality, plus keep or not, in `ratings.csv`.

## Things learned while setting it up
- **Thinking tokens are hidden.** Gemini's `completion_tokens` leaves them out; they appear only in `total_tokens` (about 14 times the visible reply on a trivial question) and are billed as output. They also count against `max_tokens`, so a big request can think its whole allowance away and return nothing. The usage meter and the Prof panel now count them, and `reasoning_effort` (the Thinking effort setting) limits them.
- **Node's fetch gives up after five minutes** waiting for response headers; the harness uses its own request to wait as long as needed.
- **The rules count doubling as parallel octaves.** In an eight-part choir, voices doubling each other is normal. The engine flags every unison or octave doubling that moves together, so a "rule-clean" eight-part texture needs genuinely independent lines or thinner writing.

## Running it
```
QUALITY_BENCH=1 QUALITY_KEY_FILE=~/.config/allegroscore/gemini.key \
  QUALITY_CONDITIONS=A-hydrogen:low,A-neon:medium,B-neon:medium,B-carbon:medium \
  QUALITY_ONLY=T3 npx vitest run packages/ai/src/quality-bench.test.ts
QUALITY_REFERENCE=1 npx vitest run packages/ai/src/quality-reference.test.ts   # rewrites the hand-written reference pieces
QUALITY_BENCH=1 QUALITY_CONDITIONS=D-claude npx vitest run packages/ai/src/quality-bench.test.ts   # measures them
node tools/bench-report.mjs benchmarks/quality-2026-11                            # README.md and ratings.csv
```
Hard caps: `QUALITY_MAX_REQUESTS` (default 45) and `QUALITY_MAX_TOTAL_TOKENS` (default 1,500,000, thinking included). The key is read from the file and never printed. `node tools/gemini-probe.mjs <key-file> <model>[:<effort>]` is a one-request check that a model name works and how much it thinks.
