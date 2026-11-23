/**
 * Live Prof benchmark against a real model service. Skipped unless PROF_LIVE is set, so normal test runs never touch the network.
 *
 *   PROF_LIVE=1 PROF_BASE_URL=http://freellmapi:3001/v1 PROF_API_KEY=... PROF_MODELS=auto,gemini-3.5-flash \
 *     npx vitest run packages/ai/src/prof-live.test.ts
 *
 * Optional: PROF_TASKS=1,3 (task numbers), PROF_OUT=/path/results.json, PROF_MAX_TOKENS.
 * Each task goes through the real askProf: parse, bar lengths, range guard, theory checks, and one retry.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { DEFAULT_RULE_SETTINGS, applyCommand, applyNotation, createScore, createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { HttpProvider, askProf } from './index';
import type { ProfProvider, ProfReply, ProfRequest } from './index';

const live = Boolean(process.env.PROF_LIVE);
const models = (process.env.PROF_MODELS ?? 'auto').split(',').map((s) => s.trim()).filter(Boolean);
const wanted = process.env.PROF_TASKS?.split(',').map(Number);

const gloria = (): Score => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
function satb(bars: string): Score {
  let s = createScore({ parts: ['S', 'A', 'T', 'B'].map((id, i) => ({ id, name: ['Soprano', 'Alto', 'Tenor', 'Bass'][i]!, clefs: [id === 'B' ? 'bass' : id === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })), measures: 4 }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${bars}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 3, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}
const staff = (...parts: string[]) => parts.map((part) => ({ part, staff: 0 }));
const CHORALE = 'm1\nS: E5q D5q C5q D5q\nA: G4q F4q E4q F4q\nT: C4q B3q G3q A3q\nB: C3q G3q C3q D3q\nm2\nS: E5h D5h\nA: G4h F4h\nT: C4h B3h\nB: C3h G3h';

interface Task { n: number; name: string; score: () => Score; text: string; from: number; to: number; staves: { part: string; staff: number }[]; style?: boolean }
const tasks: Task[] = [
  { n: 1, name: 'Rework Gloria S1 bars 5-6', score: gloria, text: 'Rework this', from: 4, to: 5, staves: [{ part: 'S1', staff: 0 }] },
  { n: 2, name: 'Fill empty alto bars 3-4', score: () => satb(`${CHORALE}\nm3\nS: G5h E5h\nA:\nT: C4h C4h\nB: C3h C3h\nm4\nS: D5q C5q B4h\nA:\nT: B3h G3h\nB: G2h G2h`), text: 'Fill empty bars', from: 2, to: 3, staves: staff('A') },
  { n: 3, name: 'Harmonise a melody (A, T, B)', score: () => satb(`m1\nS: C5q D5q E5q F5q\nA:\nT:\nB:\nm2\nS: G5h E5h\nA:\nT:\nB:\nm3\nS: F5q E5q D5q C5q\nA:\nT:\nB:\nm4\nS: D5h C5w\nA:\nT:\nB:`), text: 'Harmonise', from: 0, to: 3, staves: staff('A', 'T', 'B') },
  { n: 4, name: 'Avoid parallel fifths A/B bar 2', score: () => satb(`m1\nS: E5w\nA: G4w\nT: C4w\nB: C3w\nm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w\nm3\nS: C5w\nA: E4w\nT: G3w\nB: C3w\nm4\nS: C5w\nA: E4w\nT: G3w\nB: C3w`), text: 'Check for problems and rework the alto and bass in bar 2', from: 1, to: 1, staves: staff('A', 'B') },
  { n: 5, name: 'Explain (question, no change)', score: gloria, text: 'Explain', from: 4, to: 5, staves: [{ part: 'S1', staff: 0 }] },
  { n: 6, name: 'Make bar 2 more interesting (soprano)', score: () => satb(CHORALE + '\nm3\nS: C5w\nA: G4w\nT: E4w\nB: C3w\nm4\nS: C5w\nA: G4w\nT: E4w\nB: C3w'), text: 'Give me options for a more interesting soprano line in bar 2', from: 1, to: 1, staves: staff('S') },
];

/** Counts calls, time and tokens around a provider. */
class Metered implements ProfProvider {
  calls = 0;
  ms = 0;
  tokens = 0;
  errors: string[] = [];
  constructor(private readonly inner: HttpProvider) {}
  async ask(r: ProfRequest): Promise<ProfReply> {
    this.calls++;
    const t = Date.now();
    try {
      const out = await this.inner.ask(r);
      const u = this.inner.lastUsage as { total_tokens?: number } | undefined;
      this.tokens += u?.total_tokens ?? 0;
      return out;
    } catch (e) {
      this.errors.push((e as Error).message);
      throw e;
    } finally {
      this.ms += Date.now() - t;
    }
  }
}

describe.skipIf(!live)('live Prof benchmark', () => {
  const results: Record<string, unknown>[] = [];
  for (const model of models) {
    for (const t of tasks.filter((x) => !wanted || wanted.includes(x.n))) {
      it(`${model} :: ${t.n}. ${t.name}`, { timeout: 900_000 }, async () => {
        const http = new HttpProvider({ baseUrl: process.env.PROF_BASE_URL!, apiKey: process.env.PROF_API_KEY!, model, ...(process.env.PROF_MAX_TOKENS ? { maxTokens: Number(process.env.PROF_MAX_TOKENS) } : {}), timeoutMs: 400_000 });
        const meter = new Metered(http);
        const row: Record<string, unknown> = { model, task: t.n, name: t.name };
        try {
          const r = await askProf({ provider: meter, score: t.score(), task: t.text, range: { fromMeasure: t.from, toMeasure: t.to, staves: t.staves }, nextId: createSequentialIds(90000), settings: DEFAULT_RULE_SETTINGS, library: LIBRARY });
          Object.assign(row, {
            ok: r.proposals.length > 0 || (r.message.length > 0 && t.n === 5),
            proposals: r.proposals.length, rejected: r.rejected.length, unknownCitations: r.unknownCitations.length,
            errorsSeen: r.rejected.flatMap((x) => x.errors).slice(0, 3),
          });
        } catch (e) {
          Object.assign(row, { ok: false, failure: (e as Error).message.slice(0, 200) });
        }
        Object.assign(row, { calls: meter.calls, seconds: Math.round(meter.ms / 1000), tokens: meter.tokens });
        results.push(row);
        console.log('RESULT ' + JSON.stringify(row));
        if (process.env.PROF_OUT) writeFileSync(process.env.PROF_OUT, JSON.stringify(results, null, 2));
      });
    }
  }
});
