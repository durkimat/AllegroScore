/**
 * Runs the accuracy test against a real model. Not part of the normal test run. See docs/ACCURACY-TEST-PLAN.md.
 *   ACCURACY_LIVE=1 QUALITY_KEY_FILE=<file with the key> [ACCURACY_MODEL=gemini-4-neon] [ACCURACY_CONDITIONS=prof,bare] [ACCURACY_RUNS=1] [ACCURACY_KINDS=chord,spot-error]
 *   [ACCURACY_LIMIT=4] [QUALITY_BASE=...] [QUALITY_MAX_REQUESTS=120] [QUALITY_MAX_TOTAL_TOKENS=600000] [QUALITY_GAP_MS=1000] [ACCURACY_OUT=benchmarks/accuracy] npx vitest run packages/ai/src/accuracy-live.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '@allegroscore/techniques';
import { chordItems, explainItems, spotErrorItems, useTechniqueItems } from './accuracy';
import { composeItems, hardChordItems, hiddenFaultItems } from './accuracy-hard';
import { markingSheet, runItem, tally } from './accuracy-run';
import type { Condition, Row } from './accuracy-run';
import { loadSongs } from './accuracy-songs.node.test';
import { HttpProvider, UsageMeter } from './http';

describe.skipIf(!process.env.ACCURACY_LIVE)('accuracy test (live)', () => {
  it('runs the items and saves the answers and marks', { timeout: 6 * 3_600_000 }, async () => {
    const model = process.env.ACCURACY_MODEL ?? 'gemini-4-neon';
    const out = process.env.ACCURACY_OUT ?? 'benchmarks/accuracy';
    const conditions = (process.env.ACCURACY_CONDITIONS ?? 'prof,bare').split(',') as Condition[];
    const runs = Number(process.env.ACCURACY_RUNS ?? 1);
    const kinds = process.env.ACCURACY_KINDS?.split(',');
    const songs = loadSongs(process.env.ACCURACY_SONGS ?? `${homedir()}/.cache/allegro-sources/wir`);
    const version = process.env.ACCURACY_VERSION ?? '2';
    const all = version === '1' ? [...spotErrorItems(LIBRARY), ...useTechniqueItems(), ...chordItems(songs), ...explainItems()] : [...hiddenFaultItems(LIBRARY), ...hardChordItems(songs), ...composeItems()];
    const items = all.filter((i) => !kinds || kinds.includes(i.kind)).slice(0, Number(process.env.ACCURACY_LIMIT ?? all.length));
    const meter = new UsageMeter(Number(process.env.QUALITY_MAX_REQUESTS ?? 120), Number(process.env.QUALITY_MAX_TOTAL_TOKENS ?? 600_000));
    const effort = (process.env.ACCURACY_EFFORT ?? 'low') as 'low' | 'medium';
    const provider = new HttpProvider({ baseUrl: process.env.QUALITY_BASE ?? 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: readFileSync(process.env.QUALITY_KEY_FILE!, 'utf8').trim(), model, reasoningEffort: effort, maxTokens: 32_000, meter, timeoutMs: 600_000 });
    mkdirSync(out, { recursive: true });
    const name = `${out}/${new Date().toISOString().slice(0, 10)}-${model}${version === '1' ? '' : `-v${version}`}`;
    const rows: Row[] = [];
    let failedInARow = 0;
    outer: for (let run = 1; run <= runs; run++) {
      for (const item of items) {
        for (const condition of conditions) {
          // `prof` asks as the app does, with the model picking the library techniques
          const row = await runItem(item, condition, run, provider, version === '1' ? 'words' : 'model');
          rows.push(row);
          failedInARow = row.error ? failedInARow + 1 : 0;
          writeFileSync(`${name}.json`, JSON.stringify({ model, usage: meter.line(), marks: tally(rows), rows }, null, 2) + '\n');
          // a limit was reached, or the service is plainly not answering: keep what we have and send nothing more
          if (failedInARow >= 4 || /limit of \d+ reached/.test(row.error ?? '')) break outer;
          await new Promise((r) => setTimeout(r, Number(process.env.QUALITY_GAP_MS ?? 1000)));
        }
      }
    }
    if (rows.some((r) => r.kind === 'explain' && !r.error)) {
      const { sheet, key } = markingSheet(rows, items);
      writeFileSync(`${name}-to-mark.md`, sheet);
      writeFileSync(`${name}-to-mark-key.csv`, key);
    }
    expect(rows.filter((r) => !r.error).length, rows.find((r) => r.error)?.error ?? '').toBeGreaterThan(0);
  });
});
