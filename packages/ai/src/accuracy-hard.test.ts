import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createSequentialIds } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { everything, problemsOf, type Item } from './accuracy';
import { composeItems, fromBars, hiddenFaultItems, markComposed, markHidden } from './accuracy-hard';

const hidden = hiddenFaultItems(LIBRARY);

describe('hidden faults', () => {
  it('makes ten eight-bar passages with none, one or two faults as planned', { timeout: 60_000 }, () => {
    expect(hidden).toHaveLength(10);
    expect(hidden.map((i) => (i.expect === 'none' ? 0 : i.expect.split(';').length))).toEqual([1, 2, 1, 2, 0, 1, 2, 1, 2, 0]);
    expect(hidden.every((i) => i.score.measures.length === 8)).toBe(true);
  });
  it('uses no bar where a voice splits into chords: the answer key is clearest with one note a voice (the first live run of version 2 showed the checker then skipped such parts)', () => {
    expect(hidden.every((i) => i.score.measures.every((m) => Object.values(m.voices).every((v) => v.every((e) => e.pitches.length <= 1))))).toBe(true);
  });
  it('defines the faults as the checker finds them: fifths reached in opposite directions do not count', () => {
    expect(hidden[0]!.task).toContain('opposite directions do not count');
    const codes = (bar: string) => problemsOf(fromBars([bar], 'C major')!).map((p) => p.code);
    expect(codes('S: G4h A4h\nA: E4h F4h\nT: E4h F4h\nB: C3h D3h')).toContain('parallel-perfects');
    // soprano and bass go from a twelfth to a fifth two octaves up or down, in opposite directions
    expect(codes('S: G4h D5h\nA: E4h G4h\nT: C4h B3h\nB: C3h G2h')).not.toContain('parallel-perfects');
  });
  it('each answer key is exactly what the rule checker finds, and all four faults are used', () => {
    for (const i of hidden) {
      const found = [...new Set(problemsOf(i.score).map((p) => `${p.code}@${p.measureNumber}`))];
      expect(found.length, i.id).toBe(i.expect === 'none' ? 0 : i.expect.split(';').length);
    }
    for (const name of ['parallel fifths or octaves', 'voice crossing', 'spaced too far apart', 'outside its voice']) expect(hidden.some((i) => i.expect.includes(name)), name).toBe(true);
  });
  it('is right only when every fault is named at its bar and nothing is invented', () => {
    const item = { expect: "voice crossing in bar 3; a note outside its voice's range in bar 6" } as Item;
    expect(markHidden(item, "ANSWER: a note outside its voice's range in bar 6; voice crossing in bar 3.")).toEqual({ exact: true, found: 2, missed: 0, invented: 0 });
    expect(markHidden(item, 'ANSWER: voice crossing in bar 3')).toEqual({ exact: false, found: 1, missed: 1, invented: 0 });
    expect(markHidden(item, "ANSWER: voice crossing in bar 3; a note outside its voice's range in bar 6; parallel fifths or octaves in bar 2")).toMatchObject({ exact: false, invented: 1 });
    expect(markHidden({ expect: 'none' } as Item, 'ANSWER: none').exact).toBe(true);
    expect(markHidden({ expect: 'none' } as Item, 'no answer line').exact).toBe(false);
  });
});

describe('composing to several demands', () => {
  const items = composeItems();
  it('has six eight-bar melodies that are themselves within range', () => {
    expect(items).toHaveLength(6);
    for (const i of items) expect(problemsOf(i.score).filter((p) => p.code === 'voice-range' && p.message.includes(' S:')), i.id).toEqual([]);
  });
  it('checks each demand on its own, including a half cadence in the middle', () => {
    const item = items[0]!;
    const lower = ['A: G4h G4h\nT: C4h B3h\nB: C3h G2h', 'A: G4h G4h\nT: C4h E4h\nB: C3h C3h', 'A: C5h C5h\nT: F4h A4h\nB: F3h F3h', 'A: G4h B4h\nT: C4h G3h\nB: C3h G2h'];
    const text = [...lower, ...lower].map((b, i) => `m${i + 1}\n${b}`).join('\n');
    const r = applyNotation(item.score, `#allegro 0.2\n${text}`, { nextId: createSequentialIds(9000), range: everything(item.score) });
    expect(r.errors).toEqual([]);
    const results = markComposed(item, applyCommand(item.score, { type: 'batch', commands: r.commands }));
    const met = Object.fromEntries(results.map((x) => [x.demand, x.met]));
    expect(met['the soprano is unchanged']).toBe(true);
    expect(met['alto, tenor and bass sing in every bar']).toBe(true);
    expect(met['a half cadence in bar 4']).toBe(true);
    expect(met['an authentic cadence in bar 8']).toBe(false);
    const untouched = markComposed(item, item.score);
    expect(untouched.filter((x) => x.met).map((x) => x.demand)).toEqual(['the soprano is unchanged', 'no voice-leading errors']);
  });
});
