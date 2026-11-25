import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds, setKey, textToKey } from '../index';
import { melodyProfile, styleSuggestionLines, suggestStyles } from './style-suggest';

function melody(notation: string, bars: number, opts: { time?: { beats: number; beatType: number }; key?: [string, string] } = {}) {
  let s = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'] as never, sound: 'voice' }], measures: bars }, createSequentialIds());
  if (opts.key) s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: textToKey(opts.key[0], opts.key[1])! });
  if (opts.time) s = applyCommand(s, { type: 'setTime', measureId: s.measures[0]!.id, time: opts.time });
  const r = applyNotation(s, `#allegro 0.2\n${notation}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: bars - 1, staves: [{ part: 'S', staff: 0 }] } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
void setKey;

describe('melody profile and style suggestion', () => {
  it('measures a stepwise, narrow, modal tune', () => {
    const s = melody('m1\nS: D5q E5q F5q G5q\nm2\nS: A5q G5q F5q E5q\nm3\nS: D5q F5q E5q D5q', 3);
    const p = melodyProfile(s, { fromMeasure: 0, toMeasure: 2 })!;
    expect(p.stepwise).toBeGreaterThan(0.7);
    expect(p.range).toBeLessThanOrEqual(12);
    expect(p.mode).toBe('major');
  });
  it('suggests a rocking style for a tune in compound time', () => {
    const s = melody('m1\nS: E5q C5e D5q B4e\nm2\nS: C5q E5e D5q C5e\nm3\nS: E5q C5e D5q B4e\nm4\nS: C5h.', 4, { time: { beats: 3, beatType: 4 } });
    // the same bars in a compound time signature
    const c = melody('m1\nS: E5q C5e D5q B4e\nm2\nS: C5q E5e D5q C5e\nm3\nS: E5q C5e D5q B4e\nm4\nS: C5h.', 4, { time: { beats: 6, beatType: 8 } });
    void s;
    const top = suggestStyles(melodyProfile(c, { fromMeasure: 0, toMeasure: 3 })!, 3).map((x) => x.entry);
    expect(top).toContain('style.lullaby');
  });
  it('suggests a march for dotted rhythms in duple time', () => {
    const s = melody('m1\nS: C5q. D5e E5q. F5e\nm2\nS: G5q. E5e C5q. G4e\nm3\nS: C5q. D5e E5q. F5e\nm4\nS: G5h C5h', 4);
    const top = suggestStyles(melodyProfile(s, { fromMeasure: 0, toMeasure: 3 })!, 3).map((x) => x.entry);
    expect(top).toContain('style.march');
  });
  it('offers three contrasting suggestions with reasons, and no profile for too few notes', () => {
    const s = melody('m1\nS: C5q D5q E5q F5q\nm2\nS: G5q F5q E5q D5q', 2);
    const p = melodyProfile(s, { fromMeasure: 0, toMeasure: 1 })!;
    const sug = suggestStyles(p);
    expect(sug).toHaveLength(3);
    expect(new Set(sug.map((x) => x.entry)).size).toBe(3);
    expect(sug.every((x) => x.why.length > 0)).toBe(true);
    expect(styleSuggestionLines(p)[0]).toMatch(/^1\. /);
    expect(melodyProfile(melody('m1\nS: C5h D5h', 1), { fromMeasure: 0, toMeasure: 0 })).toBeUndefined();
  });
});
