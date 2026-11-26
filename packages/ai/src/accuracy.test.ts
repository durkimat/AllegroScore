import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createSequentialIds } from '@allegroscore/core';
import { LIBRARY, scoreFor } from '@allegroscore/techniques';
import { FAULTS, answerLine, problemsOf, explainItems, markChord, markFault, markWritten, spotErrorItems, useTechniqueItems, type Item } from './accuracy';

const errors = spotErrorItems(LIBRARY);

describe('planted errors', () => {
  it('makes two items for each kind of fault and three clean controls', () => {
    const by = errors.reduce<Record<string, number>>((m, i) => ({ ...m, [i.expect]: (m[i.expect] ?? 0) + 1 }), {});
    expect(by).toEqual({ ...Object.fromEntries(Object.values(FAULTS).map((f) => [f, 2])), none: 3 });
  });
  it('each has exactly the fault in its answer key, by the rule checker, and clean ones have none', () => {
    for (const i of errors) {
      const found = new Set(problemsOf(i.score).map((p) => FAULTS[p.code] ?? p.code));
      expect([...found], i.id).toEqual(i.expect === 'none' ? [] : [i.expect]);
    }
  });
  it('does not call a passage clean when a voice goes even slightly beyond its usual range', () => {
    const tenorHigh = scoreFor('S: E5h D5h\nA: C5h B4h\nT: A4h G4h\nB: C3h G2h').score;
    expect(problemsOf(tenorHigh).map((p) => p.code)).toContain('voice-range');
  });
  it('is the same every time', () => {
    expect(spotErrorItems(LIBRARY).map((i) => i.expect + JSON.stringify(i.score.measures[0]!.voices, (k, v) => (k === 'id' ? undefined : v)))).toEqual(errors.map((i) => i.expect + JSON.stringify(i.score.measures[0]!.voices, (k, v) => (k === 'id' ? undefined : v))));
  });
  it('marks only the final answer line', () => {
    const item = { expect: 'voice crossing' } as Item;
    expect(markFault(item, 'maybe parallel fifths...\nANSWER: **Voice crossing**.')).toBe(true);
    expect(markFault(item, 'It has voice crossing')).toBe(false);
    expect(markFault(item, 'ANSWER: voice crossing\nANSWER: none')).toBe(false);
    expect(answerLine('ANSWER: G major')).toBe('G major');
  });
});

describe('writing a named technique', () => {
  const items = useTechniqueItems();
  const write = (item: Item, bars: string) => {
    const r = applyNotation(item.score, `#allegro 0.2\n${bars}`, { nextId: createSequentialIds(500), range: item.range });
    expect(r.errors).toEqual([]);
    return markWritten(item, applyCommandAll(item, r.commands));
  };
  const applyCommandAll = (item: Item, commands: Parameters<typeof applyCommand>[1][]) => applyCommand(item.score, { type: 'batch', commands });

  it('recognises a deceptive cadence and does not accept an authentic one in its place', () => {
    const item = items.find((i) => i.expect === 'cadence:deceptive' && i.task.includes('C major'))!;
    const to = (alto: string, bass: string, last: string) => `m1\nS: C5h D5h\nA: E4h F4h\nT: G4h G4h\nB: C3h F3h\nm2\nS: B4h C5h\nA: G4h ${alto}\nT: D4h ${last}\nB: G3h ${bass}`;
    expect(write(item, to('E4h', 'A3h', 'C4h')).found).toBe(true);
    expect(write(item, to('E4h', 'C3h', 'C4h')).found).toBe(false);
  });
  it('has one item for each thing it asks the engine to recognise, all with a detector name', () => {
    expect(items).toHaveLength(10);
    expect(items.every((i) => /^(cadence|nct):[a-z]+$/.test(i.expect))).toBe(true);
  });
});

describe('chord marking and explanations', () => {
  it('marks the root in any spelling and the quality separately', () => {
    const item = { expect: 'C# minor' } as Item;
    expect(markChord(item, 'ANSWER: Db minor')).toEqual({ root: true, both: true });
    expect(markChord(item, 'ANSWER: C# major')).toEqual({ root: true, both: false });
    expect(markChord(item, 'ANSWER: E major')).toEqual({ root: false, both: false });
    expect(markChord(item, 'no idea')).toEqual({ root: false, both: false });
  });
  it('every explanation points at a library entry that cites an outside source', () => {
    for (const i of explainItems()) expect(LIBRARY.find((t) => t.id === i.expect)?.sources.some((s) => s.kind !== 'original'), i.expect).toBe(true);
  });
  it('holds out every third item of each kind', () => {
    for (const set of [errors, useTechniqueItems(), explainItems()]) expect(set.filter((i) => i.heldOut)).toHaveLength(Math.floor(set.length / 3));
  });
});
