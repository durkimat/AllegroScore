import type { HistoryTurn, ProfOption, ProfProvider, ProfReply, ProfRequest } from './provider';

/** Counts requests and tokens across providers, and refuses to send more than `limit` requests. Used to keep paid test runs on a budget. */
/** Room for the reply plus any hidden reasoning, unless the settings say otherwise. A reply that runs out is asked again with twice this, up to the ceiling. */
export const DEFAULT_MAX_TOKENS = 8000;
export const MAX_TOKENS_CEILING = 65536;

export class UsageMeter {
  requests = 0;
  promptTokens = 0;
  completionTokens = 0;
  /** Hidden "thinking" tokens: models that think report them only in the total, not in `completion_tokens`, but they are billed as output. */
  thinkingTokens = 0;
  readonly byModel: Record<string, { requests: number; promptTokens: number; completionTokens: number; thinkingTokens: number }> = {};
  constructor(readonly limit: number = Number.POSITIVE_INFINITY, readonly tokenLimit: number = Number.POSITIVE_INFINITY) {}
  /** Everything counted so far: sent, visible reply and hidden thinking. */
  get totalTokens(): number {
    return this.promptTokens + this.completionTokens + this.thinkingTokens;
  }
  /** Call before sending a request: counts it, or throws if the request or token limit is already reached. */
  take(model: string): void {
    if (this.requests >= this.limit) throw new Error(`Request limit of ${this.limit} reached; nothing more was sent`);
    if (this.totalTokens >= this.tokenLimit) throw new Error(`Token limit of ${this.tokenLimit} reached; nothing more was sent`);
    this.requests++;
    (this.byModel[model] ??= { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0 }).requests++;
  }
  /** Adds the token counts a response reported (OpenAI-style `usage`; the thinking tokens are what the total has beyond sent plus visible). */
  add(model: string, usage: unknown): void {
    const u = usage as { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined;
    const m = (this.byModel[model] ??= { requests: 0, promptTokens: 0, completionTokens: 0, thinkingTokens: 0 });
    const prompt = u?.prompt_tokens ?? 0;
    const completion = u?.completion_tokens ?? 0;
    const thinking = Math.max(0, (u?.total_tokens ?? 0) - prompt - completion);
    m.promptTokens += prompt;
    m.completionTokens += completion;
    m.thinkingTokens += thinking;
    this.promptTokens += prompt;
    this.completionTokens += completion;
    this.thinkingTokens += thinking;
  }
  line(): string {
    return `requests ${this.requests}/${Number.isFinite(this.limit) ? this.limit : 'unlimited'}, prompt tokens ${this.promptTokens}, completion tokens ${this.completionTokens}, thinking tokens ${this.thinkingTokens}, total ${this.totalTokens}`;
  }
}

export interface HttpProviderOptions {
  /** Counts every request sent (retries included) and enforces a request limit. */
  meter?: UsageMeter;
  /** Base URL of an OpenAI-compatible API, up to and including `/v1` (for example `http://freellmapi:3001/v1`). */
  baseUrl: string;
  apiKey: string;
  /** Model name; many routers accept `auto`. */
  model: string;
  /** Room for the reply plus any hidden reasoning the model does first. */
  maxTokens?: number;
  /** How much the model may think before answering (Google's `reasoning_effort`). Thinking counts against `maxTokens`. Unset = the model's own default. */
  reasoningEffort?: 'minimal' | 'low' | 'medium' | 'high';
  temperature?: number;
  timeoutMs?: number;
  /** First wait before retrying a busy service (429/502/503); doubles each time, up to 3 retries. */
  retryWaitMs?: number;
  /** Replaceable for tests. */
  fetch?: typeof fetch;
}

/** Everything the model needs to know about the notation, in a compact form. Mirrors docs/AI-NOTATION.md (v0.2). */
export const NOTATION_GUIDE = `NOTATION (text, one block per bar):
#allegro 0.2
m5
S1: !mf B4q{-o} D5q F#5q{Glo-} E5e D5e
A1: G4h E4h
PNO@1: [C4 E4 G4]h Rh
m6
S1: ...
- Start with the line "#allegro 0.2", then bars "m<number>" in the same numbering you were given. One line per staff per bar: "<label>:" then events. Use only the staff labels you were given (e.g. S1, PNO@1, PNO@2); a second voice on a staff is "S1.2:".
- Pitch is always letter + accidental + octave, absolute and sounding: C4 is middle C; F#4, Bb3, C##5, Bn3 (explicit natural). Never omit the octave. The key signature does not apply to what you write: write every sharp or flat you want.
- Duration letters after the pitch: w whole, h half, q quarter, e eighth, s sixteenth, t thirty-second; dots "." after the letter: E5q. Ties "~": F#4h~ . Rests: Rq, Rw (R + duration).
- Chords: [C4 E4 G4]q . Slurs: ( before the first event, ) after the last: (E5q F5q G5h) . Tuplets: 3:2< D5e E5e F5e > .
- Marks apply to the next event: dynamics !pp !p !mp !mf !f !ff !sfz, hairpins !cresc !dim !end, articulations !stacc !acc !ten !marc !ferm.
- Lyrics go in braces straight after a note: D5h{Glo-} F#5h{-ri-} A5q{-a} B5q{in} C5h{Lux_} (leading - continues the previous syllable, trailing - continues the word, trailing _ is a melisma). Keep the existing lyric on notes you leave unchanged; if you change rhythm, re-fit the words.
- EVERY voice line in a bar must add up to exactly the bar length (e.g. 4 quarters in 4/4). Count before you answer.
- An empty line ("S1:") clears that staff in that bar. A staff you do not mention is left untouched. Do not change key, time or tempo.
- Only write bars you are allowed to change.`;

export const PROF_SYSTEM_PROMPT = `You are Prof, a professor of music who helps a composer work on part of a score. You give practical, musical options, and explain them like a good teacher: say what you changed and why, name the technique, keep it short.

You reply with ONE JSON object and nothing else (no markdown fences, no commentary):
{"message": "<what you noticed, 1-3 sentences>",
 "options": [ {"title": "<short name>", "explanation": "<why this works, 1-3 sentences>", "techniques": [{"id": "<technique id>", "applied": "<where, e.g. bar 6 beat 3>"}], "notation": "<replacement notation, see below, with \\n for line breaks>"} ] }
Give 2 or 3 genuinely different options unless the task is a question (then "options" may be empty and the answer goes in "message"). You work from the AllegroScore theory library: prefer the techniques you are offered (apply their steps, cite their ids, and base your explanation on them), follow the theory rules you are given, and treat the engine's analysis as a careful reading, not as fact: its ranges and leaps are exact, but its chords can be wrong, so check them against the notes, rely less on any marked "?", say so if you are unsure when explaining, and where the notes disagree with it, follow the notes. You may use your own musical ideas where the library has nothing suitable; then leave "techniques" empty and begin the explanation with "My own idea:". Never cite a technique id you were not offered. Respect the style and the composer's notes, and avoid anything the checks would flag.

This may be a conversation: earlier questions and your earlier answers can come before the current one, and the options you offered are lettered A, B, C as the composer saw them. If the composer refers to an option by letter or title, start from that option's notation in your earlier reply. The SCORE in the current message is always the music as it is now (it includes anything the composer accepted), so write against that.

${NOTATION_GUIDE}`;

export const AMBITION_TEXT: Record<'conservative' | 'balanced' | 'adventurous', string> = {
  conservative: 'conservative. Keep the composer\'s material and make small, careful refinements.',
  balanced: 'balanced. Offer a mix: one modest refinement and at least one clearly different idea (new rhythm, texture or harmony), still respecting the style.',
  adventurous: 'adventurous. Offer genuinely bold options that rework rhythm, texture, harmony or structure, not just ornament what is there. Say what you changed and what you kept.',
};

/** The earlier turns of a conversation as chat messages: each question, Prof's answer, and (on the next question) what the composer did with the options. */
export function historyMessages(history: HistoryTurn[] | undefined): { messages: { role: 'user' | 'assistant'; content: string }[]; carry: string } {
  const messages: { role: 'user' | 'assistant'; content: string }[] = [];
  let carry = '';
  for (const t of history ?? []) {
    messages.push({ role: 'user', content: `${carry}TASK: ${t.task}` });
    messages.push({
      role: 'assistant',
      content: JSON.stringify({ message: t.message, options: t.options.map((o) => ({ title: `${o.id}) ${o.title}`, explanation: o.explanation, techniques: [], ...(o.notation ? { notation: o.notation } : {}) })) }),
    });
    carry = t.outcome ? `WHAT THE COMPOSER DID WITH YOUR OPTIONS: ${t.outcome}\n\n` : '';
  }
  return { messages, carry };
}

/** Builds the user message for one request. */
export function buildUserPrompt(r: ProfRequest): string {
  const parts: string[] = [];
  parts.push(`TASK: ${r.task}`);
  if (r.style) parts.push(`STYLE: ${r.style}`);
  if (r.ambition) parts.push(`AMBITION: ${AMBITION_TEXT[r.ambition]}`);
  if (r.notes?.length) parts.push(`THE COMPOSER'S NOTES ON THIS PASSAGE:\n${r.notes.join('\n')}`);
  if (r.techniques) parts.push(`TECHNIQUES YOU MAY CITE (by id):\n${r.techniques}`);
  if (r.checks?.length) parts.push(`CHECKS YOUR OPTIONS WILL BE RUN THROUGH:\n${r.checks.join('\n')}`);
  if (r.instruments?.length) parts.push(`THE INSTRUMENTS YOU ARE WRITING FOR (keep every note inside the comfortable range where you can, and never outside the sounding range):\n${r.instruments.join('\n')}`);
  if (r.source) parts.push(`SOURCE MUSIC from another score ("${r.source.title}", ${r.source.where}). It is READ-ONLY reference: the composer wants the SCORE below written from it (for example for different instruments, a different texture or a different voice count). Keep its melody, harmony, rhythm and form recognisable unless the TASK says otherwise, and do not copy it note for note into a part where it does not fit. Pitches here are the sounding pitches, as in the SCORE. Never write bars of the source back out as your own change.\n${r.source.notation}`);
  if (r.analysis?.length) parts.push(`ANALYSIS (worked out by the music engine from the notes; chords marked "?" are uncertain):\n${r.analysis.join('\n')}`);
  if (r.draft) parts.push(`A DRAFT worked out by the library's harmoniser (every rule in force already holds). Improve it musically while keeping the rules, or write something different:\n${r.draft}`);
  if (r.scope) parts.push(`SCOPE: ${r.scope}`);
  if (r.bars?.length) parts.push(`BAR LENGTHS (count your notes against these):\n${r.bars.join('\n')}`);
  parts.push(`SCORE:\n${r.notation}`);
  if (r.errors?.length) {
    parts.push(`YOUR PREVIOUS ATTEMPT WAS REJECTED:\n${r.errors.join('\n')}\n\nPrevious notation:\n${r.previous ?? ''}\n\nFix every problem and reply with a single option in the same JSON shape.`);
  }
  return parts.join('\n\n');
}

/** Pulls the JSON object out of a model reply (fences, thinking tags and chatter around it are tolerated). */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('The model did not return JSON');
  // Walk to the matching brace, respecting strings.
  let depth = 0;
  let inStr = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i]!;
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(cleaned.slice(start, i + 1));
  }
  throw new Error('The model reply was cut off before the JSON ended');
}

const str = (v: unknown): v is string => typeof v === 'string';

/** Turns parsed JSON into a reply, tolerating small deviations; throws only if nothing usable is there. */
export function toReply(json: unknown): ProfReply {
  const o = json as { message?: unknown; options?: unknown };
  if (!o || typeof o !== 'object') throw new Error('The model reply was not an object');
  const raw = Array.isArray(o.options) ? o.options : [];
  const options: ProfOption[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    if (!item || !str(item.notation) || !item.notation.trim()) continue;
    const notation = /^\s*#allegro/.test(item.notation) ? item.notation : `#allegro 0.2\n${item.notation}`;
    const techniques = (Array.isArray(item.techniques) ? item.techniques : [])
      .map((t) => (str(t) ? { id: t, applied: '' } : (t as { id?: unknown; applied?: unknown })))
      .filter((t): t is { id: string; applied?: unknown } => str(t.id))
      .map((t) => ({ id: t.id.trim().replace(/^\[|\]$/g, '').replace(/@\d+$/, ''), applied: str(t.applied) ? t.applied : '' }));
    options.push({ title: str(item.title) && item.title ? item.title : `Option ${options.length + 1}`, explanation: str(item.explanation) ? item.explanation : '', techniques, notation });
  }
  if (!str(o.message) && options.length === 0) throw new Error('The model reply had neither a message nor options');
  return { message: str(o.message) ? o.message : '', options };
}

interface ChatResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  error?: { message?: string } | string;
}

/** A Prof backend for any OpenAI-compatible chat-completions endpoint (hosted APIs, routers such as FreeLLMAPI, local servers). */
export class HttpProvider implements ProfProvider {
  /** Raw model text of the latest reply, for debugging and benchmarks. */
  lastText = '';
  lastUsage: unknown;
  constructor(private readonly o: HttpProviderOptions) {}

  async ask(request: ProfRequest): Promise<ProfReply> {
    const limit = this.o.maxTokens ?? DEFAULT_MAX_TOKENS;
    try {
      return await this.#askOnce(request, false, limit);
    } catch (e) {
      // Some models cut replies off (or return nothing) when they think for long. The limit is soft: ask once more, for less, with twice the room
      // (up to a ceiling). The tokens used are still counted, so the cost of a big question stays visible.
      if (!request.signal?.aborted && /cut off|ran out of room|returned nothing/.test((e as Error).message)) return this.#askOnce(request, true, Math.min(limit * 2, Math.max(limit, MAX_TOKENS_CEILING)));
      throw e;
    }
  }

  /** One short plain-text request, with no retry on a bad answer: the caller has a fallback. */
  async complete(system: string, user: string, signal?: AbortSignal): Promise<string> {
    const f = this.o.fetch ?? fetch;
    if (signal?.aborted) throw new Error('Cancelled');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(this.o.timeoutMs ?? 60_000, 60_000));
    signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
    try {
      this.o.meter?.take(this.o.model);
      const res = await f(`${this.o.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.o.apiKey}` },
        // room for hidden thinking, which counts against the limit; a choice needs little of it
        body: JSON.stringify({ model: this.o.model, max_tokens: Math.min(this.o.maxTokens ?? DEFAULT_MAX_TOKENS, DEFAULT_MAX_TOKENS), ...(this.o.reasoningEffort ? { reasoning_effort: 'low' } : {}), temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`The model service answered ${res.status}: ${text.slice(0, 200)}`);
      const body = JSON.parse(text) as ChatResponse & { usage?: unknown };
      this.o.meter?.add(this.o.model, body.usage);
      return body.choices?.[0]?.message?.content ?? '';
    } finally {
      clearTimeout(timer);
    }
  }

  async #askOnce(request: ProfRequest, shorter: boolean, limit: number): Promise<ProfReply> {
    const f = this.o.fetch ?? fetch;
    const earlier = historyMessages(request.history);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.o.timeoutMs ?? 240_000);
    if (request.signal?.aborted) throw new Error('Cancelled');
    request.signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
    try {
      const send = () => (this.o.meter?.take(this.o.model), f)(`${this.o.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.o.apiKey}` },
        body: JSON.stringify({
          model: this.o.model,
          max_tokens: limit,
          ...(this.o.reasoningEffort ? { reasoning_effort: this.o.reasoningEffort } : {}),
          temperature: this.o.temperature ?? 0.7,
          messages: [{ role: 'system', content: PROF_SYSTEM_PROMPT }, ...earlier.messages, { role: 'user', content: earlier.carry + buildUserPrompt(request) + (shorter ? '\n\nYour previous reply was cut off. Reply again with at most 2 options, one short sentence of explanation each, and no extra commentary.' : '') }],
        }),
        signal: ctrl.signal,
      });
      // Free routers are often briefly rate-limited or have no route free: wait and try again a few times.
      let res = await send();
      for (let wait = this.o.retryWaitMs ?? 4000, tries = 0; [429, 502, 503].includes(res.status) && tries < 3; tries++, wait *= 2) {
        await new Promise((r) => setTimeout(r, wait));
        res = await send();
      }
      const text = await res.text();
      if (!res.ok) throw new Error(`The model service answered ${res.status}: ${text.slice(0, 200)}`);
      const body = JSON.parse(text) as ChatResponse & { usage?: unknown };
      this.lastUsage = body.usage;
      this.o.meter?.add(this.o.model, body.usage);
      const choice = body.choices?.[0];
      this.lastText = choice?.message?.content ?? '';
      if (!this.lastText) throw new Error(`The model returned nothing${choice?.finish_reason === 'length' ? ` (it ran out of room at ${limit} tokens while thinking: raise the reply token limit in Prof's model settings)` : ''}`);
      try {
        return toReply(extractJson(this.lastText));
      } catch (e) {
        throw new Error(`${(e as Error).message}${choice?.finish_reason === 'length' ? ` (reply was cut off at ${limit} tokens: raise the token limit in Prof's model settings)` : ''}`, { cause: e });
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw new Error(request.signal?.aborted ? 'Cancelled' : 'The model took too long to answer', { cause: e });
      if (e instanceof TypeError) throw new Error(unreachableMessage(this.o.baseUrl, e), { cause: e });
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * What to tell someone when the browser could not make the call at all ("Failed to fetch"): a browser hides the reason, so say the likely ones,
 * starting with the mistakes seen in practice (Google's address typed in directly, or without /v1beta/openai).
 */
export function unreachableMessage(baseUrl: string, error?: Error): string {
  const why = [error?.message, (error?.cause as Error | undefined)?.message].filter(Boolean).join(': ');
  const base = `Could not reach the model at ${baseUrl}${why ? ` (${why})` : ''}.`;
  if (/generativelanguage\.googleapis\.com/i.test(baseUrl)) {
    return `${base} For Gemini, enter /gemini/v1beta/openai as the address (the app forwards it to Google, which browsers will not call directly from this page), and a model name such as gemini-3.5-flash. Google's own address for this format ends in /v1beta/openai, not /v1.`;
  }
  if (/^https?:\/\//i.test(baseUrl)) {
    return `${base} The browser may be blocking a call to another address: try the app's own route instead (/llm/v1 for the service set in LLM_TARGET, /gemini/v1beta/openai for Gemini). Also check the address and that the service is running.`;
  }
  return `${base} Check the address, and that the service behind it is running and reachable from the app's server.`;
}
