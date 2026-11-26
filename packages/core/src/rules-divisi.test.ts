import { describe, expect, it } from 'vitest';
import { DEFAULT_RULE_SETTINGS, analyse, applyCommand, applyNotation, checkRules, checkScoreRules, createScore, createSequentialIds, tidyScore, uncheckedLines } from './index';
import type { RuleSet, Score } from './index';

function choir(bars: string[], key = { fifths: 0, mode: 'major' as const }, extra: { id: string; name: string; clefs: string[]; sound: string }[] = []): Score {
  let s = createScore({ parts: [...[['S', 'Soprano', 'treble'], ['A', 'Alto', 'treble'], ['T', 'Tenor', 'treble8vb'], ['B', 'Bass', 'bass']].map(([id, name, clef]) => ({ id: id!, name: name!, clefs: [clef] as never, sound: 'choir' })), ...(extra as never[])], measures: bars.length }, createSequentialIds(1));
  s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: { ...key, mode: key.mode as 'major' | 'minor' } });
  const range = { fromMeasure: 0, toMeasure: bars.length - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) };
  const r = applyNotation(s, `#allegro 0.2\n${bars.map((b, i) => `m${i + 1}\n${b}`).join('\n')}`, { nextId: createSequentialIds(500), range });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const only = (rule: string): RuleSet => ({ id: rule, name: rule, rules: [{ rule, severity: 'error' }] });
const found = (s: Score, rule: string) => checkRules(s, only(rule)).map((p) => p.message);

const SPLIT = 'S: [C5 E5]h [B4 D5]h\nA: [E4 G4]h [D4 G4]h\nT: C4h B3h\nB: C3h G2h';
const CROSSING = 'S: C5q D5q B4q C5q\nA: G4q G4q G4q G4q\nT: E4q E4q D4q A4q\nB: C3q C3q G3q C3q';

describe('parts that split into chords', () => {
  it('no longer switches the checks off elsewhere in the part (the fault found by the accuracy test)', () => {
    expect(found(choir([SPLIT, CROSSING]), 'voice-crossing')).toEqual(['m2 A/T: voices cross (G4 is below A4)']);
  });

  it('checks both edges of a split for parallels', () => {
    // the sopranos' lower notes and the altos' lower notes move in octaves (C5-E4... B4-D4 against the alto bottom)
    const s = choir(['S: [C5 E5]h [D5 G5]h\nA: [E4 G4]h [F4 G4]h\nT: [C4 E4]h [D4 D4]h\nB: A2h G2h']);
    expect(found(s, 'parallel-perfects').length).toBeGreaterThan(0);
    const lowerOnly = choir(['S: [G4 E5]h [A4 E5]h\nA: [C4 E4]h [D4 E4]h\nT: E3h F3h\nB: C3h B2h']);
    expect(found(lowerOnly, 'parallel-perfects').join(' ')).toContain('S/A: parallel fifths (G4-C4 to A4-D4)');
  });

  it('judges crossing and spacing between the facing notes only', () => {
    // each split is wide, but the parts neither cross nor stand more than an octave apart where they meet
    const s = choir(['S: [C5 G5]w\nA: [E4 A4]w\nT: C4w\nB: C3w']);
    expect(found(s, 'voice-crossing')).toEqual([]);
    expect(found(s, 'voice-spacing')).toEqual([]);
    expect(found(choir(['S: [F4 E5]w\nA: [C4 G4]w\nT: C4w\nB: C3w']), 'voice-crossing')).toEqual(['m1 S/A: voices cross (F4 is below G4)']);
  });

  it('checks the range of every edge, and says a finding once when the split voice is in unison', () => {
    expect(found(choir(['S: [C5 B5]w\nA: E4w\nT: C4w\nB: C3w']), 'voice-range').join(' ')).toContain('B5 is outside');
    expect(found(choir([SPLIT, CROSSING, 'S: A5w\nA: G4w\nT: C4w\nB: C3w']), 'voice-range').filter((m) => m.startsWith('m3'))).toHaveLength(1);
    const twice = checkScoreRules(choir([SPLIT, CROSSING]), { fromMeasure: 0, toMeasure: 1 }, DEFAULT_RULE_SETTINGS).problems.map((p) => `${p.code}|${p.measureNumber}|${p.message}`);
    expect(new Set(twice).size).toBe(twice.length);
  });

  it('does not compare the two edges of one part with each other', () => {
    const thirdsAndOctaves = choir(['S: [C4 C5]h [D4 D5]h\nA: Rw\nT: Rw\nB: Rw']);
    expect(found(thirdsAndOctaves, 'parallel-perfects')).toEqual([]);
  });

  it('is never rewritten by Tidy: problems on a chord are reported, not moved', () => {
    const s = choir(['S: [F4 E5]w\nA: [C4 G4]w\nT: C4w\nB: C3w']);
    const check = (x: Score) => checkRules(x, only('voice-crossing'));
    const result = tidyScore(s, { fromMeasure: 0, toMeasure: 0, check });
    expect(result.commands.map((c) => (c.type === 'setPitches' ? c.pitches.length : 0)).every((n) => n === 1)).toBe(true);
    expect(JSON.stringify(applyCommand(s, { type: 'batch', commands: result.commands }).measures[0]!.voices['S:0:1'])).toBe(JSON.stringify(s.measures[0]!.voices['S:0:1']));
  });

  it('says what is still not checked', () => {
    expect(uncheckedLines(choir([SPLIT]))).toEqual([]);
    const withPiano = choir(['S: [C4 E4 G4]w\nA: Rw\nT: Rw\nB: Rw\nP: [C3 E3 G3]w'], undefined, [{ id: 'P', name: 'Piano', clefs: ['treble'], sound: 'piano' }]);
    expect(uncheckedLines(withPiano)).toEqual(['Piano: plays chords, so voice leading is not checked there.', 'Soprano: where the voices split three or more ways, only the highest and lowest notes are checked.']);
    expect(uncheckedLines(withPiano, { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'A', staff: 0 }] })).toEqual([]);
  });
});

describe('deceptive cadences that pass through the leading-note chord', () => {
  const kinds = (s: Score) => analyse(s, { fromMeasure: 0, toMeasure: s.measures.length - 1 }).cadences.map((c) => `${c.kind}@${c.bar + 1}`);
  it('finds V, vii diminished, vi (an answer the accuracy test had marked wrong)', () => {
    const f = { fifths: -1, mode: 'major' as const };
    const s = choir(['S: G4h A4h\nA: E4h F4h\nT: C4q Bb3q A3h\nB: C3q G2q D3h'], f as never);
    expect(kinds(s)).toContain('deceptive@1');
  });
  it('does not call it deceptive without the dominant first, or when the goal is not chord vi', () => {
    // I, vii diminished, vi
    expect(kinds(choir(['S: C5q B4q A4h\nA: E4q F4q E4h\nT: G3q D4q C4h\nB: C3q D3q A2h']))).not.toContain('deceptive@1');
    // V, vii diminished, I
    expect(kinds(choir(['S: B4q B4q C5h\nA: D4q F4q E4h\nT: G3q D4q C4h\nB: G2q D3q C3h']))).not.toContain('deceptive@1');
  });
});
