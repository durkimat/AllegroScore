import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyCommand, addPartFromPreset, createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { SOURCE_BAR_LIMIT, ScriptedProvider, askProf, buildUserPrompt } from './index';
import type { ProfRequest } from './index';

const choir = (): Score => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;

function target(): Score {
  let s = choir();
  s = applyCommand(s, addPartFromPreset(s, 'clarinet'));
  return s;
}
const capture = () => {
  const seen: ProfRequest[] = [];
  return { seen, provider: new ScriptedProvider((r) => { seen.push(r); return { message: 'ok', options: [] }; }) };
};

describe('a source score in a Prof request', () => {
  it('sends the source bars and what the target instruments can play, and says so in the prompt', async () => {
    const { seen, provider } = capture();
    const clarinet = target().parts.at(-1)!;
    await askProf({
      provider, score: target(), task: 'Write the soprano line for clarinet', range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: clarinet.id, staff: 0 }] }, nextId: createSequentialIds(9000),
      source: { score: choir(), title: 'Gloria', fromMeasure: 1, toMeasure: 2, staves: [{ part: 'S1', staff: 0 }] },
    });
    const r = seen[0]!;
    expect(r.source?.title).toBe('Gloria');
    expect(r.source?.where).toBe('bars 2-3');
    expect(r.source?.notation).toMatch(/m2[\s\S]*m3/);
    expect(r.source?.notation).not.toMatch(/\nT1:/);
    expect(r.instruments?.[0]).toMatch(/Clarinet in B.*sounding range D3-Bb6.*written 2 semitones higher than it sounds/);
    const text = buildUserPrompt(r);
    expect(text).toMatch(/SOURCE MUSIC from another score \("Gloria", bars 2-3\)/);
    expect(text).toMatch(/READ-ONLY/);
    expect(text).toMatch(/THE INSTRUMENTS YOU ARE WRITING FOR/);
  });
  it('sends at most the bar limit and says it cut the rest', async () => {
    const { seen, provider } = capture();
    const long = choir();
    const many = { ...long, measures: Array.from({ length: SOURCE_BAR_LIMIT + 6 }, (_, i) => long.measures[i % long.measures.length]!) };
    await askProf({ provider, score: choir(), task: 'x', range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] }, nextId: createSequentialIds(9000), source: { score: many, title: 'Long', fromMeasure: 0, toMeasure: many.measures.length - 1, staves: [{ part: 'S1', staff: 0 }] } });
    expect(seen[0]!.source?.where).toMatch(new RegExp(`bars 1-${SOURCE_BAR_LIMIT} \\(the first ${SOURCE_BAR_LIMIT} of the ${SOURCE_BAR_LIMIT + 6} bars chosen\\)`));
  });
  it('sends nothing extra when there is no source and no known instrument', async () => {
    const { seen, provider } = capture();
    await askProf({ provider, score: choir(), task: 'x', range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] }, nextId: createSequentialIds(9000) });
    expect(seen[0]!.source).toBeUndefined();
    expect(seen[0]!.instruments).toBeUndefined();
  });
});
