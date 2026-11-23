import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds, extractParts, multiRestRuns, parseMusicXml, writeMusicXml } from './index';
import type { Score } from './index';

const nextId = createSequentialIds(7000);
/** 10 bars. Choir part S plays bars 1 and 7; B plays all bars. Bar 5 of S has a rehearsal mark; bar 9 ends a repeat. */
function sample(): Score {
  let s = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'] }, { id: 'B', name: 'Bass', clefs: ['bass'] }], measures: 10 }, createSequentialIds());
  const text = ['#allegro 0.2', 'm1\nS: C5w\nB: C3w', 'm7\nS: C5w\nB: C3w'].concat([2, 3, 4, 5, 6, 8, 9, 10].map((n) => `m${n}\nB: C3w`)).join('\n');
  const r = applyNotation(s, text, { nextId, range: { fromMeasure: 0, toMeasure: 9, staves: [{ part: 'S', staff: 0 }, { part: 'B', staff: 0 }] } });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[4]!.id, patch: { rehearsal: 'B', tempo: { bpm: 80, beatUnit: 'quarter' } } });
  s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[8]!.id, patch: { repeatEnd: true } });
  s = applyCommand(s, { type: 'setStyle', style: 'baroque' });
  return applyCommand(s, { type: 'addPassage', passage: { id: 'g1', title: 'x', range: { fromMeasureId: s.measures[0]!.id, toMeasureId: s.measures[1]!.id }, techniques: [], notes: 'private', status: 'open', decisions: [], createdAt: 'a', updatedAt: 'a' } });
}

describe('extractParts', () => {
  it('keeps only the chosen instruments, with the same bars, props and IDs, and no passages', () => {
    const s = sample();
    const p = extractParts(s, ['B']);
    expect(p.parts.map((x) => x.id)).toEqual(['B']);
    expect(p.title).toBe('Untitled – Bass');
    expect(p.measures.map((m) => m.id)).toEqual(s.measures.map((m) => m.id));
    expect(p.measures[4]!.rehearsal).toBe('B');
    expect(p.measures[8]!.repeatEnd).toBe(true);
    expect(Object.keys(p.measures[0]!.voices)).toEqual(['B:0:1']);
    expect(p.passages).toBeUndefined();
    expect(p.style).toBe('baroque');
    expect(extractParts(s, ['S', 'B'], { title: 'Both' }).title).toBe('Both');
    expect(() => extractParts(s, ['nope'])).toThrow(/at least one/);
    expect(parseMusicXml(writeMusicXml(p), createSequentialIds(1)).warnings).toEqual([]);
  });
});

describe('multi-bar rests', () => {
  it('finds runs of silent bars and breaks them at rehearsal marks, tempo changes and repeat ends', () => {
    const s = sample();
    // S is silent in bars 2-6 (0-based 1..5), 8-10 (7..9). The mark at bar 5 splits the first run; the repeat end at bar 9 closes a run.
    expect(multiRestRuns(s, 'S')).toEqual([{ from: 1, to: 3 }, { from: 4, to: 5 }, { from: 7, to: 8 }, { from: 9, to: 9 }].filter((r) => r.to > r.from));
    expect(multiRestRuns(s, 'B')).toEqual([]);
    expect(multiRestRuns(s, 'missing')).toEqual([]);
  });

  it('writes <multiple-rest> with whole-bar rests for each bar of a run, only when asked', () => {
    const s = extractParts(sample(), ['S']);
    expect(writeMusicXml(s)).not.toContain('multiple-rest');
    const xml = writeMusicXml(s, { multiRests: true });
    expect(xml).toContain('<multiple-rest>3</multiple-rest>');
    expect(xml).toContain('<multiple-rest>2</multiple-rest>');
    // a whole-bar rest in each bar of the run: bars 2-4 (3), 5-6 (2), 8-9 (2) = 7 rests, plus none elsewhere (empty bars outside runs stay empty)
    expect((xml.match(/<rest measure="yes"\/>/g) ?? []).length).toBe(7);
    expect(parseMusicXml(xml, createSequentialIds(1)).warnings.map((w) => w.message)).toEqual([]);
  });
});

describe('slices keep the clef in force', () => {
  it('a slice that starts after a clef change still has that clef', async () => {
    const { sliceScore, clefAt } = await import('./index');
    let s = createScore({ parts: [{ id: 'B', name: 'Bass', clefs: ['bass'] }], measures: 6 }, createSequentialIds());
    s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[2]!.id, patch: { clefs: { 'B:0': 'tenor' } } });
    const slice = sliceScore(s, { fromMeasure: 4, toMeasure: 5 });
    expect(clefAt(slice, 'B', 0, 0)).toBe('tenor');
  });
});
