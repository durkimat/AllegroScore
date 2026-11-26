/**
 * Does a model picking from the word-matched shortlist find the right technique more often than word matching alone? Sends one short request per fresh query.
 * Not part of the normal test run.
 *   RETRIEVAL_LIVE=1 QUALITY_KEY_FILE=<file with the key> [RETRIEVAL_MODEL=gemini-4-neon] [QUALITY_BASE=...] [QUALITY_GAP_MS=...] [RETRIEVAL_LIMIT=5] npx vitest run packages/ai/src/retrieval-live.test.ts
 * Writes docs/coverage/retrieval-model.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIBRARY, selectTechniques } from '@allegroscore/techniques';
import { FRESH_SET } from '../../techniques/src/retrieval-set-natural';
import { HttpProvider, UsageMeter } from './http';
import { SHORTLIST, pickTechniques } from './pick';

describe.skipIf(!process.env.RETRIEVAL_LIVE)('model-assisted retrieval on the fresh set (live)', () => {
  it('compares word matching with the model\'s pick', { timeout: 3_600_000 }, async () => {
    const set = FRESH_SET.slice(0, Number(process.env.RETRIEVAL_LIMIT ?? FRESH_SET.length));
    const model = process.env.RETRIEVAL_MODEL ?? 'gemini-4-neon';
    const meter = new UsageMeter(set.length, Number(process.env.QUALITY_MAX_TOTAL_TOKENS ?? 300_000));
    const provider = new HttpProvider({ baseUrl: process.env.QUALITY_BASE ?? 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: readFileSync(process.env.QUALITY_KEY_FILE!, 'utf8').trim(), model, reasoningEffort: 'low', meter });
    const rows = [];
    for (const q of set) {
      const query = { text: q.text };
      const words = selectTechniques(LIBRARY, query, SHORTLIST).map((r) => r.technique.id);
      const picked = await pickTechniques((s, u) => provider.complete(s, u), LIBRARY, query, 3);
      const ids = picked.techniques.map((t) => t.id);
      rows.push({ text: q.text, expect: q.expect, words: words.slice(0, 3), model: ids, by: picked.by, ...(picked.note ? { note: picked.note } : {}), inShortlist: words.some((i) => q.expect.includes(i)) });
      // stop early if the service is plainly not answering
      expect(rows.filter((r) => r.by === 'words').length, `too many failed requests: ${picked.note}`).toBeLessThan(5);
      await new Promise((r) => setTimeout(r, Number(process.env.QUALITY_GAP_MS ?? 1000)));
    }
    const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
    const hit = (ids: string[], r: (typeof rows)[number]) => ids.some((i) => r.expect.includes(i));
    const summary = {
      date: new Date().toISOString().slice(0, 10), model, queries: rows.length, answeredByModel: count((r) => r.by === 'model'),
      words: { first: count((r) => hit(r.words.slice(0, 1), r)), top3: count((r) => hit(r.words, r)) },
      picked: { first: count((r) => hit(r.model.slice(0, 1), r)), top3: count((r) => hit(r.model, r)) },
      rightEntryInShortlist: count((r) => r.inShortlist), usage: meter.line(),
    };
    writeFileSync('docs/coverage/retrieval-model.json', JSON.stringify({ summary, rows }, null, 2) + '\n');
  });
});
