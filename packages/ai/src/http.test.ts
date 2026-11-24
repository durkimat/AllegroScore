import { describe, expect, it } from 'vitest';
import { UsageMeter, HttpProvider, buildUserPrompt, extractJson, historyMessages, toReply } from './index';

const reply = { message: 'hi', options: [{ title: 'A', explanation: 'e', techniques: [{ id: 'x', applied: 'bar 1' }, 'y', { id: '[suspension.4-3@1]', applied: '' }], notation: 'm1\nS1: C5w' }] };
const fakeFetch = (content: string, status = 200, finish = 'stop') => (async (_u: unknown, init: { body: string }) => {
  fakeFetch.last = JSON.parse(init.body);
  return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: finish }], usage: { total_tokens: 5 } }), { status });
}) as unknown as typeof fetch;
fakeFetch.last = undefined as unknown;

describe('extractJson / toReply', () => {
  it('copes with fences, thinking tags, chatter and braces inside strings', () => {
    const text = `<think>{not this}</think>Sure!\n\`\`\`json\n${JSON.stringify({ ...reply, message: 'a } brace' })}\n\`\`\`\nHope that helps`;
    expect((extractJson(text) as { message: string }).message).toBe('a } brace');
  });
  it('reports a truncated or missing object', () => {
    expect(() => extractJson('no json here')).toThrow(/did not return JSON/);
    expect(() => extractJson('{"message": "cut')).toThrow(/cut off/);
  });
  it('normalises options: adds the notation header, accepts bare technique ids, drops options without notation', () => {
    const r = toReply({ message: 'm', options: [...reply.options, { title: 'no notation' }, { notation: '  ' }] });
    expect(r.options).toHaveLength(1);
    expect(r.options[0]!.notation.startsWith('#allegro 0.2\n')).toBe(true);
    expect(r.options[0]!.techniques).toEqual([{ id: 'x', applied: 'bar 1' }, { id: 'y', applied: '' }, { id: 'suspension.4-3', applied: '' }]);
    expect(toReply({ message: 'just an answer', options: [] }).options).toEqual([]);
    expect(() => toReply({})).toThrow();
  });
});

describe('HttpProvider', () => {
  it('waits and retries when the service is busy', async () => {
    let n = 0;
    const f = (async () => (++n < 3 ? new Response('busy', { status: 429 }) : new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] })))) as unknown as typeof fetch;
    const r = await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'auto', fetch: f, retryWaitMs: 1 }).ask({ task: 't', notation: 'n' });
    expect(n).toBe(3);
    expect(r.options).toHaveLength(1);
  });
  const make = (f: typeof fetch) => new HttpProvider({ baseUrl: 'http://x/v1/', apiKey: 'k', model: 'auto', fetch: f });
  it('posts a chat request with the system prompt and the task, and parses the reply', async () => {
    const p = make(fakeFetch(JSON.stringify(reply)));
    const r = await p.ask({ task: 'Rework this', notation: '#allegro 0.2\nm1\nS1: C5w', style: 'baroque', scope: 'Change only bar 1.', notes: ['Bridge: sparse'] });
    expect(r.options[0]!.title).toBe('A');
    const body = fakeFetch.last as { model: string; messages: { role: string; content: string }[] };
    expect(body.model).toBe('auto');
    expect(body.messages[0]!.content).toContain('You are Prof');
    expect(body.messages[1]!.content).toContain('TASK: Rework this');
    expect(body.messages[1]!.content).toContain('STYLE: baroque');
    expect(body.messages[1]!.content).toContain('Bridge: sparse');
  });
  it('puts the complaints and the previous attempt in a retry', () => {
    const t = buildUserPrompt({ task: 't', notation: 'n', errors: ['m2 S1: duration 3 beats, expected 4'], previous: 'old' });
    expect(t).toContain('REJECTED');
    expect(t).toContain('duration 3 beats');
    expect(t).toContain('old');
  });
  it('asks once more, for less, when a reply is cut off', async () => {
    const bodies: { messages: { content: string }[] }[] = [];
    let n = 0;
    const f = (async (_u: unknown, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: ++n === 1 ? '{"message":"cut' : JSON.stringify(reply) }, finish_reason: n === 1 ? 'length' : 'stop' }] }));
    }) as unknown as typeof fetch;
    const r = await make(f).ask({ task: 't', notation: 'n' });
    expect(r.options).toHaveLength(1);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]!.messages[1]!.content).toContain('at most 2 options');
    expect(bodies[0]!.messages[1]!.content).not.toContain('at most 2 options');
  });

  it('the token limit is soft: a cut-off reply is asked again with twice the room, and the tokens used are counted', async () => {
    const limits: number[] = [];
    let n = 0;
    const meter = new UsageMeter();
    const f = (async (_u: unknown, init: { body: string }) => {
      limits.push(JSON.parse(init.body).max_tokens);
      return new Response(JSON.stringify({ choices: [{ message: { content: ++n === 1 ? '{"message":"cut' : JSON.stringify(reply) }, finish_reason: n === 1 ? 'length' : 'stop' }], usage: { prompt_tokens: 100, completion_tokens: n === 1 ? 5000 : 900 } }));
    }) as unknown as typeof fetch;
    const r = await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', maxTokens: 5000, meter, fetch: f }).ask({ task: 't', notation: 'n' });
    expect(r.options).toHaveLength(1);
    expect(limits).toEqual([5000, 10000]);
    expect(meter.requests).toBe(2);
    expect(meter.completionTokens).toBe(5900);
  });
  it('names the limit it ran out at, and where to raise it', async () => {
    const fail = (c: string) => new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', maxTokens: 70000, fetch: fakeFetch(c, 200, 'length') }).ask({ task: 't', notation: 'n' });
    await expect(fail('{"message":"cut')).rejects.toThrow(/cut off at 70000 tokens.*model settings/);
    await expect(fail('')).rejects.toThrow(/ran out of room at 70000 tokens/);
  });

  it('explains HTTP errors, empty replies and cut-off replies', async () => {
    await expect(make(fakeFetch('oops', 500)).ask({ task: 't', notation: 'n' })).rejects.toThrow(/answered 500/);
    await expect(make(fakeFetch('', 200, 'length')).ask({ task: 't', notation: 'n' })).rejects.toThrow(/ran out of room/);
    await expect(make(fakeFetch('{"message":"cut', 200, 'length')).ask({ task: 't', notation: 'n' })).rejects.toThrow(/raise the token limit/);
  });
});

describe('UsageMeter', () => {
  const ok = (usage?: object) => (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }], ...(usage ? { usage } : {}) }))) as unknown as typeof fetch;

  it('counts requests and tokens per model, retries included', async () => {
    const meter = new UsageMeter(10);
    let n = 0;
    const busyOnce = (async () => (++n === 1 ? new Response('busy', { status: 429 }) : new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }], usage: { prompt_tokens: 100, completion_tokens: 40 } })))) as unknown as typeof fetch;
    await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'a', fetch: busyOnce, meter, retryWaitMs: 1 }).ask({ task: 't', notation: 'n' });
    await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'b', fetch: ok({ prompt_tokens: 10, completion_tokens: 5 }), meter }).ask({ task: 't', notation: 'n' });
    expect(meter.requests).toBe(3); // the busy attempt counts
    expect(meter.promptTokens).toBe(110);
    expect(meter.completionTokens).toBe(45);
    expect(meter.byModel['a']).toEqual({ requests: 2, promptTokens: 100, completionTokens: 40, thinkingTokens: 0 });
    expect(meter.line()).toBe('requests 3/10, prompt tokens 110, completion tokens 45, thinking tokens 0, total 155');
  });

  it('refuses to send once the limit is reached, and nothing more goes out', async () => {
    const meter = new UsageMeter(2);
    let sent = 0;
    const counting = (async () => { sent++; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] })); }) as unknown as typeof fetch;
    const p = new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'a', fetch: counting, meter });
    await p.ask({ task: 't', notation: 'n' });
    await p.ask({ task: 't', notation: 'n' });
    await expect(p.ask({ task: 't', notation: 'n' })).rejects.toThrow(/limit of 2 reached/);
    expect(sent).toBe(2);
  });
});


describe('when the browser cannot make the call at all', () => {
  const failing = (baseUrl: string) => new HttpProvider({ baseUrl, apiKey: 'k', model: 'm', fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch });
  const ask = (baseUrl: string) => failing(baseUrl).ask({ task: 'x', notation: '', bars: [], tier: 'fast', scope: '' } as never).then(() => '', (e: Error) => e.message);

  it('tells someone who typed Google\'s address to use the app\'s route and the /v1beta/openai address', async () => {
    const m = await ask('https://generativelanguage.googleapis.com/v1');
    expect(m).toContain('Could not reach the model at https://generativelanguage.googleapis.com/v1');
    expect(m).toContain('/gemini/v1beta/openai');
    expect(m).toContain('model name');
  });
  it('suggests the app\'s own routes for any other absolute address', async () => {
    expect(await ask('http://192.168.1.138:3001/v1')).toContain('/llm/v1');
  });
  it('gives a plain hint for a relative address', async () => {
    expect(await ask('/llm/v1')).toContain('service behind it is running');
  });
});


describe('a conversation with Prof', () => {
  const make = (f: typeof fetch) => new HttpProvider({ baseUrl: 'http://x/v1/', apiKey: 'k', model: 'auto', fetch: f });
  const turn = (over: Record<string, unknown> = {}) => ({
    task: 'Rework this', message: 'Two ideas.', outcome: '',
    options: [{ id: 'A', title: 'Passing notes', explanation: 'Fills the leap.', notation: 'm5\nS1: D5h F#5h' }, { id: 'B', title: 'Suspension', explanation: 'Delays the cadence.', notation: 'm5\nS1: E5h F#5h' }],
    ...over,
  });

  it('sends earlier questions and answers as chat messages, with the options lettered and their music kept', () => {
    const { messages, carry } = historyMessages([turn({ outcome: 'B: accepted, it is in the score now. A: rejected.' })]);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(messages[0]!.content).toBe('TASK: Rework this');
    const a = JSON.parse(messages[1]!.content);
    expect(a.options.map((o: { title: string }) => o.title)).toEqual(['A) Passing notes', 'B) Suspension']);
    expect(a.options[1].notation).toContain('E5h F#5h');
    expect(carry).toContain('WHAT THE COMPOSER DID WITH YOUR OPTIONS: B: accepted');
  });

  it('puts what the composer did with the options at the start of the next question', async () => {
    const bodies: { messages: { role: string; content: string }[] }[] = [];
    const f = (async (_u: unknown, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }] }));
    }) as unknown as typeof fetch;
    await make(f).ask({ task: 'Build on option B: more daring', notation: 'n', history: [turn({ outcome: 'B: accepted.' })], ambition: 'adventurous' });
    const m = bodies[0]!.messages;
    expect(m.map((x) => x.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(m[3]!.content.startsWith('WHAT THE COMPOSER DID WITH YOUR OPTIONS: B: accepted.')).toBe(true);
    expect(m[3]!.content).toContain('TASK: Build on option B: more daring');
    expect(m[3]!.content).toContain('AMBITION: adventurous');
    expect(m[0]!.content).toContain('option by letter or title');
  });

  it('with no history it is a single question, as before', async () => {
    const bodies: { messages: unknown[] }[] = [];
    const f = (async (_u: unknown, init: { body: string }) => { bodies.push(JSON.parse(init.body)); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }] })); }) as unknown as typeof fetch;
    await make(f).ask({ task: 't', notation: 'n' });
    expect(bodies[0]!.messages).toHaveLength(2);
  });
});


describe('cancelling a question', () => {
  it('aborts the request, reports Cancelled and does not ask again', async () => {
    const ctrl = new AbortController();
    let calls = 0;
    const f = ((_u: unknown, init: { signal: AbortSignal }) => new Promise((_res, rej) => {
      calls++;
      init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      setTimeout(() => ctrl.abort(), 5);
    })) as unknown as typeof fetch;
    const p = new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', fetch: f });
    await expect(p.ask({ task: 't', notation: 'n', signal: ctrl.signal })).rejects.toThrow('Cancelled');
    expect(calls).toBe(1);
  });
});


describe('thinking tokens, effort and failure causes', () => {
  it('counts the hidden thinking a model reports only in the total, and can stop at a token budget', async () => {
    const meter = new UsageMeter(10, 1000);
    const f = (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 900 } }))) as unknown as typeof fetch;
    const p = new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', fetch: f, meter });
    await p.ask({ task: 't', notation: 'n' });
    expect(meter.thinkingTokens).toBe(750);
    expect(meter.totalTokens).toBe(900);
    expect(meter.line()).toContain('thinking tokens 750, total 900');
    await p.ask({ task: 't', notation: 'n' }); // 900 < 1000: allowed
    await expect(p.ask({ task: 't', notation: 'n' })).rejects.toThrow(/Token limit of 1000 reached/);
  });

  it('sends reasoning_effort only when it is set', async () => {
    const bodies: Record<string, unknown>[] = [];
    const f = (async (_u: unknown, init: { body: string }) => { bodies.push(JSON.parse(init.body)); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }] })); }) as unknown as typeof fetch;
    await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', fetch: f, reasoningEffort: 'low' }).ask({ task: 't', notation: 'n' });
    await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', fetch: f }).ask({ task: 't', notation: 'n' });
    expect(bodies[0]!.reasoning_effort).toBe('low');
    expect('reasoning_effort' in bodies[1]!).toBe(false);
  });

  it('says why a call failed when the runtime gives a reason', async () => {
    const f = (() => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: new Error('Headers Timeout Error') }))) as unknown as typeof fetch;
    const m = await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', fetch: f }).ask({ task: 't', notation: 'n' }).then(() => '', (e: Error) => e.message);
    expect(m).toContain('(fetch failed: Headers Timeout Error)');
  });
});
