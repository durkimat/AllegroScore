/**
 * Live Prof benchmark against a real model service. Skipped unless PROF_LIVE is set, so normal test runs never touch the network.
 *
 *   PROF_LIVE=1 PROF_BASE_URL=http://freellmapi:3001/v1 PROF_API_KEY=... PROF_MODELS=auto,gemini-3.5-flash \
 *     npx vitest run packages/ai/src/prof-live.test.ts
 *
 * Optional: PROF_TASKS=1,3 (task numbers), PROF_RUNS=3 (repeats per task and model), PROF_DELAY_MS=3000 (pause between calls, to be kind to free tiers),
 * PROF_OUT=/path/results.json (also writes results.md, a summary table), PROF_MAX_TOKENS.
 * Library: PROF_GROUNDING=off asks the bare question (no rules text, analysis or techniques) with the same checking, to measure what the library adds.
 * Budget: PROF_MAX_REQUESTS=60 is a hard cap on requests sent (retries count); a tally line is printed after every task and written to PROF_OUT's .tally.json.
 * Routing: PROF_STRONG=<model> makes every model in PROF_MODELS the FAST model and PROF_STRONG the careful one (as the app does); PROF_QUALITY=quick|auto|careful.
 * Key: PROF_API_KEY, or PROF_API_KEY_FILE=/path/to/file holding just the key (read only here, never printed).
 * Each task goes through the real askProf: parse, bar lengths, range guard, theory checks, and one retry.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterAll, describe, it } from 'vitest';
import { DEFAULT_RULE_SETTINGS, applyCommand, applyNotation, createScore, createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { HttpProvider, RoutedProvider, UsageMeter, askProf } from './index';
import type { Quality } from './index';
import type { ProfProvider, ProfReply, ProfRequest } from './index';

const live = Boolean(process.env.PROF_LIVE);
const apiKey = (): string => process.env.PROF_API_KEY ?? (process.env.PROF_API_KEY_FILE ? readFileSync(process.env.PROF_API_KEY_FILE, 'utf8').trim() : '');
const models = (process.env.PROF_MODELS ?? 'auto').split(',').map((s) => s.trim()).filter(Boolean);
const wanted = process.env.PROF_TASKS?.split(',').map(Number);
const runs = Number(process.env.PROF_RUNS ?? 1);
const delay = Number(process.env.PROF_DELAY_MS ?? 0);
/** Every live request is counted here, and the run stops sending at PROF_MAX_REQUESTS (default 60). */
const meter = new UsageMeter(Number(process.env.PROF_MAX_REQUESTS ?? 60));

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
  { n: 7, name: 'Add a suspension before the cadence', score: () => satb(`m1\nS: E5q D5q C5q D5q\nA: G4q F4q E4q F4q\nT: C4q B3q G3q A3q\nB: C3q G3q C3q D3q\nm2\nS: E5h D5h\nA: G4h F4h\nT: C4h B3h\nB: C3h G3h\nm3\nS: C5w\nA: E4w\nT: G3w\nB: C3w\nm4\nS: C5w\nA: E4w\nT: G3w\nB: C3w`), text: 'Add a suspension before the cadence in bar 2', from: 1, to: 1, staves: staff('S', 'A', 'T', 'B') },
  { n: 8, name: 'Alberti bass for the left hand', score: () => piano(), text: 'Write a piano accompaniment pattern for the left hand', from: 0, to: 1, staves: [{ part: 'PNO', staff: 1 }] },
  { n: 9, name: 'Rework Gloria S1 bars 1-2 keeping the words', score: gloria, text: 'Rework this, keeping the words', from: 0, to: 1, staves: [{ part: 'S1', staff: 0 }] },
  { n: 10, name: 'Continue the soprano line', score: () => satb(`m1\nS: C5q D5q E5q F5q\nA: Rw\nT: Rw\nB: Rw\nm2\nS: G5h E5h\nA: Rw\nT: Rw\nB: Rw\nm3\nS:\nA: Rw\nT: Rw\nB: Rw\nm4\nS:\nA: Rw\nT: Rw\nB: Rw`), text: 'Continue this melody for two bars and end on the tonic', from: 2, to: 3, staves: staff('S') },
];

function piano(): Score {
  let s = createScore({ parts: [{ id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'], sound: 'piano' }], measures: 2 }, createSequentialIds());
  const r = applyNotation(s, '#allegro 0.2\nm1\nPNO@1: E5q D5q C5q D5q\nPNO@2:\nm2\nPNO@1: E5h C5h\nPNO@2:', { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }] } });
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}

/** Counts calls, time and tokens around a provider. */
class Metered implements ProfProvider {
  get tiers(): boolean | undefined {
    return this.inner.tiers;
  }
  calls = 0;
  ms = 0;
  tokens = 0;
  errors: string[] = [];
  constructor(private readonly inner: ProfProvider & { lastUsage?: unknown }) {}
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
  afterAll(() => {
    if (!process.env.PROF_OUT || results.length === 0) return;
    const rows: string[] = ['| model | runs | worked | first try | service errors | escalated to careful | proposals/run | seconds/run | tokens/run |', '|---|---|---|---|---|---|---|---|---|'];
    for (const model of models) {
      const r = results.filter((x) => x.model === model);
      if (r.length === 0) continue;
      const svc = r.filter((x) => /answered (429|502|503)|too long/.test(String(x.failure ?? ''))).length;
      const counted = r.filter((x) => !/answered (429|502|503)|too long/.test(String(x.failure ?? '')));
      const mean = (f: (x: Record<string, unknown>) => number) => (counted.length ? (counted.reduce((a, x) => a + f(x), 0) / counted.length).toFixed(1) : '-');
      rows.push(`| ${model} | ${r.length} | ${counted.filter((x) => x.ok).length}/${counted.length} | ${counted.filter((x) => x.ok && x.calls === 1).length}/${counted.length} | ${svc} | ${counted.filter((x) => x.escalated).length} | ${mean((x) => Number(x.proposals ?? 0))} | ${mean((x) => Number(x.seconds ?? 0))} | ${mean((x) => Number(x.tokens ?? 0))} |`);
    }
    const byTask = ['', '| task | ' + models.join(' | ') + ' |', '|---|' + models.map(() => '---').join('|') + '|'];
    for (const t of tasks.filter((x) => !wanted || wanted.includes(x.n))) {
      byTask.push(`| ${t.n}. ${t.name} | ${models.map((m) => { const r = results.filter((x) => x.model === m && x.task === t.n && !/answered (429|502|503)/.test(String(x.failure ?? ''))); return r.length ? `${r.filter((x) => x.ok).length}/${r.length}` : 'n/a'; }).join(' | ')} |`);
    }
    writeFileSync(process.env.PROF_OUT.replace(/\.json$/, '') + '.md', [...rows, ...byTask, ''].join('\n'));
  });
  for (const model of models) {
    for (const t of tasks.filter((x) => !wanted || wanted.includes(x.n))) for (let run = 1; run <= runs; run++) {
      it(`${model} :: ${t.n}. ${t.name} (run ${run})`, { timeout: 900_000 }, async () => {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const make = (m: string) => new HttpProvider({ baseUrl: process.env.PROF_BASE_URL!, apiKey: apiKey(), model: m, meter, ...(process.env.PROF_MAX_TOKENS ? { maxTokens: Number(process.env.PROF_MAX_TOKENS) } : {}), timeoutMs: 400_000 });
        const strong = process.env.PROF_STRONG;
        const metered = new Metered(strong ? new RoutedProvider(make(model), make(strong)) : make(model));
        const row: Record<string, unknown> = { model, task: t.n, name: t.name, run };
        try {
          const r = await askProf({ provider: metered, score: t.score(), task: t.text, range: { fromMeasure: t.from, toMeasure: t.to, staves: t.staves }, nextId: createSequentialIds(90000), settings: DEFAULT_RULE_SETTINGS, library: LIBRARY, quality: (process.env.PROF_QUALITY as Quality | undefined) ?? 'auto', grounding: process.env.PROF_GROUNDING !== 'off' });
          const modelOptions = r.proposals.filter((p) => p.source === 'prof');
          Object.assign(row, {
            ok: modelOptions.length > 0 || (r.message.length > 0 && t.n === 5),
            proposals: modelOptions.length, engineOptions: r.proposals.length - modelOptions.length, repaired: modelOptions.filter((p) => /rules engine moved/.test(p.explanation)).length, rejected: r.rejected.length, unknownCitations: r.unknownCitations.length,
            errorsSeen: r.rejected.flatMap((x) => x.errors).slice(0, 3),
            tier: r.tier, escalated: r.escalated,
          });
        } catch (e) {
          Object.assign(row, { ok: false, failure: (e as Error).message.slice(0, 200) });
        }
        Object.assign(row, { calls: metered.calls, seconds: Math.round(metered.ms / 1000), tokens: metered.tokens });
        results.push(row);
        console.log('RESULT ' + JSON.stringify(row));
        console.log('TALLY ' + meter.line());
        if (process.env.PROF_OUT) writeFileSync(process.env.PROF_OUT.replace(/\.json$/, '') + '.tally.json', JSON.stringify({ requests: meter.requests, limit: meter.limit, promptTokens: meter.promptTokens, completionTokens: meter.completionTokens, byModel: meter.byModel }, null, 2));
        if (process.env.PROF_OUT) writeFileSync(process.env.PROF_OUT, JSON.stringify(results, null, 2));
      });
    }
  }
});
