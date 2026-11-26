import { describe, expect, it, vi } from 'vitest';
import { LIBRARY, selectTechniques } from '@allegroscore/techniques';
import { HttpProvider, UsageMeter } from './http';
import { SHORTLIST, parsePick, pickMessage, pickTechniques } from './pick';
import { createScore, createSequentialIds } from '@allegroscore/core';
import { askProf } from './prof';

const query = { text: 'the piano just copies what the choir sings' };
const shortlist = () => selectTechniques(LIBRARY, query, SHORTLIST).map((r) => r.technique);

describe('model-assisted retrieval (with a fake model)', () => {
  it('shows the shortlist alphabetically, with what each entry is for, and nothing outside it', () => {
    const list = shortlist();
    const m = pickMessage(query.text, list, 3);
    const ids = m.user.split('ENTRIES:\n')[1]!.split('\n').map((l) => l.split(':')[0]!);
    expect(ids).toEqual(list.map((t) => t.id).sort((a, b) => a.localeCompare(b)));
    expect(m.user).toContain('Use when:');
    expect(m.user.length).toBeLessThan(9000);
  });

  it('takes only ids on the shortlist, in the model\'s order, without repeats, from chatty replies', () => {
    const list = shortlist();
    const reply = `<think>hmm {"ids": ["wrong"]}</think>\`\`\`json\n{"ids": ["${list[5]!.id}@1", "made.up", "[${list[2]!.id}]", "${list[5]!.id}"]}\n\`\`\``;
    expect(parsePick(reply, list, 3).map((t) => t.id)).toEqual([list[5]!.id, list[2]!.id]);
    expect(parsePick('no json here', list, 3)).toEqual([]);
    expect(parsePick('{"ids": "nope"}', list, 3)).toEqual([]);
    expect(parsePick('{broken', list, 3)).toEqual([]);
  });

  it('uses the model\'s choice', async () => {
    const want = shortlist()[7]!.id;
    const r = await pickTechniques(async () => `{"ids":["${want}"]}`, LIBRARY, query);
    expect(r).toMatchObject({ by: 'model' });
    expect(r.techniques.map((t) => t.id)).toEqual([want]);
  });

  it('falls back to word matching when the model fails or answers nonsense', async () => {
    const words = shortlist().slice(0, 3).map((t) => t.id);
    for (const complete of [async () => 'I like all of them', async () => { throw new Error('429'); }]) {
      const r = await pickTechniques(complete, LIBRARY, query);
      expect(r.by).toBe('words');
      expect(r.techniques.map((t) => t.id)).toEqual(words);
      expect(r.note).toBeTruthy();
    }
  });

  it('stops, without a fallback, when the composer cancels', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(pickTechniques(async () => { throw new Error('aborted'); }, LIBRARY, query, 3, ctrl.signal)).rejects.toThrow('Cancelled');
  });

  it('HttpProvider.complete sends one short counted request', async () => {
    const meter = new UsageMeter(5);
    const fetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 15 } })));
    const p = new HttpProvider({ baseUrl: 'http://x/v1/', apiKey: 'k', model: 'm', meter, fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await p.complete('sys', 'user')).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(meter.requests).toBe(1);
    expect(meter.totalTokens).toBe(15);
  });

  it('never asks for more room than the composer allows', async () => {
    const sent: number[] = [];
    const fetch = (async (_url: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body)).max_tokens); return new Response('{"choices":[{"message":{"content":"ok"}}]}'); }) as unknown as typeof globalThis.fetch;
    for (const maxTokens of [4000, 40000]) await new HttpProvider({ baseUrl: 'http://x/v1', apiKey: 'k', model: 'm', maxTokens, fetch }).complete('s', 'u');
    expect(sent).toEqual([4000, 8000]);
  });
});

describe('askProf with model-assisted retrieval', () => {
  const score = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }], measures: 2 }, createSequentialIds(1));
  const ask = (retrieval: 'words' | 'model' | undefined, complete: (s: string, u: string) => Promise<string>) =>
    askProf({ provider: { ask: async () => ({ message: 'ok', options: [] }), complete }, score, task: query.text, range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] }, nextId: createSequentialIds(100), library: LIBRARY, ...(retrieval ? { retrieval } : {}) });

  it('offers what the model picked, and only asks it when told to', async () => {
    const complete = vi.fn(async (_system: string, user: string) => `{"ids":["${user.split('ENTRIES:\n')[1]!.split('\n')[4]!.split(':')[0]}"]}`);
    const picked = await ask('model', complete);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(picked.offeredTechniques).toHaveLength(1);
    const plain = await ask(undefined, complete);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(plain.offeredTechniques.length).toBeGreaterThan(1);
  });
});
