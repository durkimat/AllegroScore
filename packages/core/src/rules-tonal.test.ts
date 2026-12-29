import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, checkRules, createScore, createSequentialIds, resolveRules, DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS } from './index';
import type { RuleConfig, Score } from './index';

const nextId = createSequentialIds(100);
function choir(body: string, bars = 2, key?: { fifths: number; mode: 'major' | 'minor' }): Score {
  let s = createScore({
    parts: [
      { id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'], sound: 'choir' },
      { id: 'T', name: 'Tenor', clefs: ['treble8vb'], sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'], sound: 'choir' },
    ],
    measures: bars,
  }, createSequentialIds());
  if (key) s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key });
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const only = (rule: string): RuleConfig[] => [{ rule, severity: 'warning' }];
const msgs = (s: Score, rule: string) => checkRules(s, only(rule)).map((p) => p.message);

describe('leading tone', () => {
  // C major: the leading tone is B.
  it('is fine going up to the tonic, stepping down, ending on it, or (inner voice) dropping a third to the dominant', () => {
    const ok = choir('m1\nS: B4q C5q B4q A4q\nA: B4q G4q Rh\nT: Rw\nB: Rw\nm2\nS: B4w\nA: Rw\nT: Rw\nB: Rw');
    expect(msgs(ok, 'leading-tone')).toEqual([]);
  });
  it('flags a leading tone that leaps away', () => {
    const bad = choir('m1\nS: B4h D5h\nA: Rw\nT: Rw\nB: Rw\nm2\nS: Rw\nA: Rw\nT: Rw\nB: Rw');
    expect(msgs(bad, 'leading-tone')).toEqual(['m1 S: the leading tone B4 leaps to D5; it should go up to the tonic (an inner voice may drop to the dominant)']);
  });
  it('uses the key: F# is the leading tone in G major, and B is not', () => {
    const g = choir('m1\nS: F#4h D5h\nA: B4h D5h\nT: Rw\nB: Rw\nm2\nS: Rw\nA: Rw\nT: Rw\nB: Rw', 2, { fifths: 1, mode: 'major' });
    expect(msgs(g, 'leading-tone')).toEqual(['m1 S: the leading tone F#4 leaps to D5; it should go up to the tonic (an inner voice may drop to the dominant)']);
  });
  it('in a minor key the raised seventh is the leading tone (A minor: G#)', () => {
    const a = choir('m1\nS: G#4h E5h\nA: Rw\nT: Rw\nB: Rw\nm2\n' + 'S: Rw\nA: Rw\nT: Rw\nB: Rw', 2, { fifths: 0, mode: 'minor' });
    expect(msgs(a, 'leading-tone')).toHaveLength(1);
  });
});

describe('doubled leading tone', () => {
  it('flags two voices on the leading tone together, once, and ignores other doublings', () => {
    const s = choir('m1\nS: B4w\nA: Rw\nT: B3w\nB: G2w\nm2\nS: C5w\nA: Rw\nT: C4w\nB: C3w');
    expect(msgs(s, 'doubled-leading-tone')).toEqual(['m1 S/T: the leading tone is doubled (B4 and B3)']);
    const fine = choir('m1\nS: B4w\nA: Rw\nT: D4w\nB: G2w\nm2\nS: C5w\nA: Rw\nT: C4w\nB: C3w');
    expect(msgs(fine, 'doubled-leading-tone')).toEqual([]);
  });
});

describe('suspension resolution', () => {
  const bar2 = 'm2\nS: BBB\nA: Rw\nT: Rw\nB: C3w';
  it('accepts a held note that clashes on beat 3 and steps down', () => {
    const s = choir(`m1\nS: C5w\nA: Rw\nT: Rw\nB: C3h D3h\n${bar2.replace('BBB', 'B4w')}`);
    expect(msgs(s, 'suspension-resolution')).toEqual([]);
  });
  it('flags a held dissonance that goes up or leaps instead of resolving down', () => {
    const up = choir(`m1\nS: C5w\nA: Rw\nT: Rw\nB: C3h D3h\n${bar2.replace('BBB', 'D5w')}`);
    expect(msgs(up, 'suspension-resolution')).toEqual(['m1 S: C5 is held into a dissonance with D3 but then goes to D5; a suspension should resolve down by step']);
  });
  it('reports a held note once, naming everything it clashes with', () => {
    const s = choir(`m1\nS: C5w\nA: A4h B4h\nT: Rw\nB: C3h D3h\n${bar2.replace('BBB', 'D5w')}`);
    expect(msgs(s, 'suspension-resolution')).toEqual(['m1 S: C5 is held into a dissonance with D3 and B4 but then goes to D5; a suspension should resolve down by step']);
  });
  it('ignores dissonance on weak beats, consonances, and notes that are not held', () => {
    const weak = choir(`m1\nS: C5w\nA: Rw\nT: Rw\nB: C3q D3q C3q C3q\n${bar2.replace('BBB', 'D5w')}`);
    expect(msgs(weak, 'suspension-resolution')).toEqual([]);
    const consonant = choir(`m1\nS: C5w\nA: Rw\nT: Rw\nB: C3h E3h\n${bar2.replace('BBB', 'D5w')}`);
    expect(msgs(consonant, 'suspension-resolution')).toEqual([]);
    const together = choir(`m1\nS: C5h C5h\nA: Rw\nT: Rw\nB: C3h D3h\n${bar2.replace('BBB', 'D5w')}`);
    expect(msgs(together, 'suspension-resolution')).toEqual([]); // both start at beat 3: not a held note
  });
});

describe('where the new rules apply', () => {
  it('are in force in chorale writing, off in jazz, and held back or not per trust level', () => {
    const on = (style: string) => resolveRules(DEFAULT_REGISTRY, style, DEFAULT_RULE_SETTINGS).status.filter((s) => s.state === 'active').map((s) => s.id);
    for (const id of ['leading-tone', 'doubled-leading-tone', 'suspension-resolution']) {
      expect(on('chorale')).toContain(id);
      expect(on('baroque')).toContain(id);
      expect(on('jazz')).not.toContain(id);
    }
    expect(on('renaissance')).toContain('suspension-resolution');
    expect(on('renaissance')).not.toContain('leading-tone'); // modal music: no leading tone to resolve
  });
});
