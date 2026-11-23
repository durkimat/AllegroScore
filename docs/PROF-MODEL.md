# Prof's model

Prof talks to any **OpenAI-compatible** chat-completions service (`POST {base}/chat/completions`): hosted APIs, routers such as FreeLLMAPI, or a local server. Choose it in the Prof panel (model name ▾): address, key, model name. Settings and key live in this browser only, never in a score file.

**Cross-origin:** a browser may refuse to call another address. The dev and preview servers therefore proxy `/llm/*` to `LLM_TARGET` (default `http://freellmapi:3001`), so use address `/llm/v1`. For a hosted product the proxy becomes the product's own server (which also keeps keys off the client).

**What is sent:** a system prompt with the notation guide, then the task, style, the composer's passage notes, offered techniques, the checks, the scope (which bars may change) and the selected staves with two bars of context. Replies are one JSON object; every option is parsed, bar-length checked, range checked, run through the theory checks and given one retry before the user sees it.

## Benchmark

`PROF_LIVE=1 PROF_BASE_URL=... PROF_API_KEY=... PROF_MODELS=auto,gemini-3.5-flash npx vitest run packages/ai/src/prof-live.test.ts` runs six tasks (rework, fill empty bars, harmonise, avoid parallels, explain, more interesting line) through the real pipeline and prints one result line per task (proposals, rejected, calls, seconds, tokens). Skipped in normal test runs.

First results on FreeLLMAPI (free tiers; small sample, one run each):
- Works end to end: tasks that need only a few notes usually pass first time in 1-30 s.
- The commonest failure is **bars that do not add up** (a voice with 5 beats in 4/4), worst on "harmonise" (three new voices). The retry fixes some.
- Free routes are frequently rate limited (429), so results vary run to run; the provider waits and retries.
- Models copy the technique reference format `[id@1]` into citations; ids are now normalised.

After the bar-length changes (per-bar length lines in the prompt, a running-total hint in the retry, and silent padding of bars that are only too short), `auto` passed the two hardest tasks (fill empty bars, harmonise) in 6 of 6 runs, against 0 of 2 for harmonise before. Small sample; the remaining rejections were genuine theory problems (parallel octaves) that the checks caught.

Ideas, not built: a larger sample per model; auto-repair of a bar that is too long; a stronger model for "harmonise".
