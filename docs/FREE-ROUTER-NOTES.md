# Trying the benchmark on the project's free router (2026-11-25)

The project owner's FreeLLMAPI router (http://192.168.1.138:3001/v1, a free-tier router over many providers) was approved for benchmark use ("use it whenever it makes sense"). This records what happened, so the next attempt starts from facts. **No usable benchmark pieces came out of this attempt.**

## What works
- The router is reachable from the development environment and answers small requests in about a second. Replies carry `_routed_via` (the provider and model that really answered), and `/v1/models` lists the models with an `available` flag.
- Named models are better than `auto` (which routed a tiny test to a small model, `poolside/laguna-xs-2.1`): a named model is the same model every time.
- Models that answered at the time: `gpt-oss-120b`, `nemotron-3-ultra-550b`, `qwen3.5-397b`. The Gemini and Gemma routes returned 502, `glm-5.3-flash` timed out.
- `gpt-oss-120b` produced a valid two-option reply for a four-bar version of the Brahms task (the notation was usable but plain, and it wrote part names in its own style).

## What did not
- **Size limits differ by model.** `gpt-oss-120b` accepted prompts up to about 4,000 tokens and answered the bigger brief requests with "413: request too large". `nemotron-3-ultra-550b` accepted 8,000 tokens in a test. `qwen3.5-397b` printed its reasoning into the reply text.
- **Rate limits.** The router has few keys behind it ("2 routes checked, all rate-limited, soonest reset about 47 seconds"). After a few real requests it answers 429, including for tiny requests.
- **Long requests hang.** A full brief request to `nemotron-3-ultra-550b` did not return for the 40-minute timeout, and a second attempt with a 4-minute timeout and patient retries still produced nothing in 90 minutes. Small requests to the same model were fine between those.
- Conclusion: the free router is good for small, quick requests (checking that a prompt is well formed, picking techniques from a short list, a harness dry run of the parsing) and is not reliable for whole-score composition. The results that matter for the pilot should stay on a paid model (Gemini), with the router as a cheap side check on small tasks.

## What was added to the harness (all off by default)
`QUALITY_BASE` (any OpenAI-compatible address, http or https), named router models in the model table (`free-gptoss`, `free-qwen`, `free-nemotron`, `free-gemini`, `free-gemma`, `free-auto`), `QUALITY_GAP_MS` (a pause between requests, with a patient retry on 429, 502, 503 and 504), and `QUALITY_TIMEOUT_MS` (so a hung request fails in minutes). The key was staged in a private temporary file outside the repository, never printed, and deleted afterwards.

## Next time
Use short requests: a four-bar task, a lower reply limit, one request at a time, and `nemotron-3-ultra-550b` or `gpt-oss-120b` with prompts under about 4,000 tokens. Or ask the owner to add more provider keys to the router so there is headroom.
