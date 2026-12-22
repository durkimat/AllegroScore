# Prof's model

Prof talks to any **OpenAI-compatible** chat-completions service (`POST {base}/chat/completions`): hosted APIs, routers such as FreeLLMAPI, or a local server. Choose it in the Prof panel (model name ▾): address, key, model name. Settings and key live in this browser only, never in a score file.

**Gemini:** in the model dialog click the Gemini preset (address `/gemini/v1beta/openai`, model `gemini-3.5-flash`, which you can change) and paste your key. The app forwards `/gemini/*` to Google. Typing Google's address in directly, or ending it in `/v1`, shows up as "Failed to fetch": the error now says what to use instead.

**Cross-origin:** a browser may refuse to call another address. The dev and preview servers therefore proxy `/llm/*` to `LLM_TARGET` (default `http://freellmapi:3001`), so use address `/llm/v1`. For a hosted product the proxy becomes the product's own server (which also keeps keys off the client).

**What is sent:** a system prompt with the notation guide, then the task, style, the composer's passage notes, offered techniques, the checks, the scope (which bars may change) and the selected staves with two bars of context. Replies are one JSON object; every option is parsed, bar-length checked, range checked, run through the theory checks and given one retry before the user sees it.

## How Prof uses the theory library (guided)
Every request carries the library's knowledge, and every answer is held to it:
- **Rules:** each active rule is sent with its name, how firmly it applies in this style, and its explanation, and the model is told its options are checked against them (and to say so if it must break one).
- **Analysis:** AllegroScore's own engine (`packages/core/src/analysis`) works out the key, the chord on each beat (with Roman numerals and inversions, secondary dominants), the cadences, the non-chord tones (passing, neighbour, suspension, appoggiatura, with whether a suspension resolves down), and the range, scale degrees and leaps of each line, and sends it as fact.
- **Techniques:** chosen from the analysis (a cadence in the music, an unresolved suspension, a leap, a rule that failed) as well as from the words of the request, plus any pinned to the passage. The model applies the steps and cites the id; each cited technique's own checks are then run at the severity its entry names, even in a style where the rule is otherwise off.
- **Guided, not strict:** the model may add its own ideas, but must leave `techniques` empty and begin the explanation "My own idea:". The panel labels such options "Prof's own idea, not from the library", and shows the library entry beneath the explanation of any option that cites one.
- **The engine does the mechanical part:**
  - *Repair:* when an option breaks a rule, the rules engine first tries moving the offending notes (only ones the option wrote) a step or two in the key, keeping a change only if it leaves fewer errors. If that clears every error the option is accepted and the explanation says "The rules engine moved N notes to fix: ..."; otherwise the model is asked again as before. This saves a model call and puts correctness in our code (`packages/ai/src/repair.ts`; switch off with `repair: false`).
  - *Harmonising:* for "Harmonise" on three empty staves under a melody, the library's own harmoniser (`packages/core/src/harmonise.ts`) searches for a chord for each beat and a voicing for alto, tenor and bass that satisfies the rules (tonic start and end with a cadence, ranges, spacing, no parallels, no crossing, leading tone and sevenths resolve, smooth movement). It is offered as the first option (labelled "Built by the library's harmoniser, no AI model used"), works even with no model configured or when the model fails, and is given to the model as a draft to improve. Across 60 seeded melodies in four keys it produced no rule errors; it handles simple and compound time, flat and minor keys, and rests.
- **Measuring the difference:** `askProf({ grounding: false })` (benchmark: `PROF_GROUNDING=off`) asks the bare question with the same checking, to compare rule-violation rates with and without the library.

## Conversation and ambition
- **Memory:** Prof is asked about one selection at a time, and the conversation about it is remembered. Each new question carries the earlier questions, Prof's answers, the options it offered (lettered A, B, C as you saw them, with the music of the *latest* answer's options so "build on B" works; older answers are short summaries), and what you did with them (accepted, rejected, not chosen). The SCORE sent is always the music as it is now, so accepted changes are in it. The last 4 turns are sent.
- **When it resets:** when the selection changes (a different selection is a different conversation), on "Start fresh", or when a new score is opened. "Think harder" replaces the last answer rather than adding to the conversation.
- **Build on this:** each option card has a button that starts your next question ("Build on option B (Suspension): ") from that option.
- **Ambition:** Conservative (small, careful refinements), Balanced (the default: a modest refinement plus at least one clearly different idea), Adventurous (bold options that rework rhythm, texture, harmony or structure). It is sent with every question.
- **Cost:** history makes each question bigger; the usage line under the panel shows what it cost, and "Start fresh" resets it.

## Token limit and cost
- **Reply token limit** (model dialog; default 8000, 32768 with the Gemini preset): room for each reply *including the model's hidden thinking*. It is soft: a reply that runs out is asked again once, for less, with twice the room (up to 65536). The error, if it still fails, names the limit it ran out at.
- **Cost is shown, not capped:** under the Prof panel, "Last question: N tokens (sent, back, requests) · this session M" from the numbers the service reports, retries included. An API key cannot read its own spend; use the provider's usage page for money.
- Some services refuse a very large limit (they answer 400); lower it if you see that.

## Two models: fast and careful
Prof can use two models behind one address and key: a **fast** one for questions and small changes and a **careful** one for hard writing. Set both in the model dialog (the careful one is optional; leave it empty to use one model for everything).

How a request is routed (`packages/ai/src/router.ts`, plain rules, no model involved):
- **Fast:** questions and checks ("explain", "why", "check for problems"), and small focused changes (up to about 2 bars on one staff).
- **Careful:** writing new music into empty bars, large selections (bars x staves of 8 or more), composing words (harmonise, continue, write, accompaniment) across 4+ cells, and anything on 3 or more staves at once.
- **Escalation:** if the fast model fails (every option rejected after the one retry, or it errors out or is cut off), the careful model is asked automatically. The panel says which model answered and why.
- **Your say:** the Effort switch in Settings > Advanced (model service only): Quick (never careful), Auto (the rules, plus escalation), Careful (always careful); and a "Think harder" link after a fast answer.
- The thresholds are a first guess from the 2026-11-23 benchmark and should be tuned with per-tier results (`PROF_STRONG=<model>` runs the benchmark routed and reports how often it escalated).

## Keeping a paid benchmark on budget
The live benchmark counts every request it sends (retries included) and every token the service reports, and stops sending at `PROF_MAX_REQUESTS` (default 60). It prints `TALLY requests n/limit, prompt tokens, completion tokens` after every task and writes a `.tally.json` next to its results. The tally gives requests and tokens, not money: an API key cannot read its own spend, so cost is read from the provider's usage page (Google AI Studio / Cloud billing) or worked out as tokens x price.

## Benchmark

`PROF_LIVE=1 PROF_BASE_URL=... PROF_API_KEY=... PROF_MODELS=auto,gemini-3.5-flash npx vitest run packages/ai/src/prof-live.test.ts` runs six tasks (rework, fill empty bars, harmonise, avoid parallels, explain, more interesting line) through the real pipeline and prints one result line per task (proposals, rejected, calls, seconds, tokens). Skipped in normal test runs.

First results on FreeLLMAPI (free tiers; small sample, one run each):
- Works end to end: tasks that need only a few notes usually pass first time in 1-30 s.
- The commonest failure is **bars that do not add up** (a voice with 5 beats in 4/4), worst on "harmonise" (three new voices). The retry fixes some.
- Free routes are frequently rate limited (429), so results vary run to run; the provider waits and retries.
- Models copy the technique reference format `[id@1]` into citations; ids are now normalised.

After the bar-length changes (per-bar length lines in the prompt, a running-total hint in the retry, and silent padding of bars that are only too short), `auto` passed the two hardest tasks (fill empty bars, harmonise) in 6 of 6 runs, against 0 of 2 for harmonise before. Small sample; the remaining rejections were genuine theory problems (parallel octaves) that the checks caught.

Ideas, not built: a larger sample per model; auto-repair of a bar that is too long; a stronger model for "harmonise".
