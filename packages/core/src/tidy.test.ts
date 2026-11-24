import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS, applyCommand, applyNotation, checkRules, createScore, createSequentialIds, resolveRules, tidyScore, voiceKey } from './index';
import type { Score } from './index';

const nextId = createSequentialIds(100);
function choir(body: string, bars = 2): Score {
  const s = createScore({
    parts: [
      { id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'], sound: 'choir' },
      { id: 'T', name: 'Tenor', clefs: ['treble8vb'], sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'], sound: 'choir' },
    ],
    measures: bars,
  }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const rules = resolveRules(DEFAULT_REGISTRY, 'common-practice', DEFAULT_RULE_SETTINGS).ruleSet;
const check = (s: Score, w: { fromMeasure: number; toMeasure: number }) => checkRules(s, rules, w);
const line = (s: Score, part: string, bar = 0) => (s.measures[bar]!.voices[voiceKey({ part, staff: 0, voice: 1 })] ?? []).map((e) => e.pitches.map((p) => p.step + p.octave).join('+'));

describe('tidy voice leading', () => {
  // A and B move in parallel fifths over the first two beats (G4->A4 over C4->D4... the A line is the lower of the S/A... use A over B)
  const broken = () => choir('m1\nS: E5h D5h\nA: G4h A4h\nT: E4w\nB: C4h D4h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C4w');

  it('fixes an error by moving notes, and leaves the top line alone when a lower line can move', () => {
    const s = broken();
    expect(check(s, { fromMeasure: 0, toMeasure: 1 }).some((p) => p.severity === 'error')).toBe(true);
    const r = tidyScore(s, { fromMeasure: 0, toMeasure: 1, check });
    expect(r.after).toBeLessThan(r.before);
    expect(r.moved).toBeGreaterThan(0);
    const fixed = r.commands.reduce((acc, c) => applyCommand(acc, c), s);
    expect(line(fixed, 'S')).toEqual(line(s, 'S')); // the melody is untouched
    expect(check(fixed, { fromMeasure: 0, toMeasure: 1 }).filter((p) => p.severity === 'error').length).toBe(r.after);
  });

  it('reports honestly what it could not fix, and changes nothing when there is nothing to fix', () => {
    const clean = choir('m1\nS: E5w\nA: C5w\nT: G4w\nB: C3w\nm2\nS: D5w\nA: B4w\nT: G4w\nB: G2w');
    const r = tidyScore(clean, { fromMeasure: 0, toMeasure: 1, check });
    expect(r).toMatchObject({ moved: 0, before: 0, after: 0, stoppedBy: 'clean' });
    expect(r.commands).toEqual([]);
  });

  it('never moves a tied note', () => {
    const s = choir('m1\nS: E5h D5h\nA: G4h~ A4h\nT: E4w\nB: C4h D4h\nm2\nS: C5w\nA: A4w\nT: E4w\nB: C4w');
    const r = tidyScore(s, { fromMeasure: 0, toMeasure: 1, check });
    expect(r.commands.every((c) => c.type === 'setPitches')).toBe(true); // the only thing it does is move pitches
    const tiedId = s.measures[0]!.voices[voiceKey({ part: 'A', staff: 0, voice: 1 })]![0]!.id;
    expect(r.commands.some((c) => c.type === 'setPitches' && c.eventId === tiedId)).toBe(false);
  });

  it('stops at the limit it was given and says so', () => {
    const r = tidyScore(broken(), { fromMeasure: 0, toMeasure: 1, check, maxMoves: 0 });
    expect(r).toMatchObject({ moved: 0, stoppedBy: 'moves' });
  });
});
