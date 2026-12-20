import { describe, expect, it } from 'vitest';
import { GRADE_PROFILES, GRADES, applyCommand, applyNotation, createScoreFromTemplate, createSequentialIds, familyOf, gradeProblems, isGrade } from './index';
import type { Score } from './index';

/** A made-up melody part (ours) in the given key, from notation text; the part is a flute so it has a range and has to breathe. */
function flute(fifths: number, text: string, bars = 4): Score {
  let s = createScoreFromTemplate('melody', { title: 'T', bars, key: { fifths, mode: 'major' } }, createSequentialIds(1));
  s = { ...s, parts: s.parts.map((p) => ({ ...p, name: 'Flute', instrument: 'flute', sound: 'flute' })) };
  const r = applyNotation(s, text, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: bars - 1, staves: [{ part: s.parts[0]!.id, staff: 0 }] } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const codes = (s: Score, g: number) => gradeProblems(s, { [s.parts[0]!.id]: g }).map((p) => p.code);

describe('grades', () => {
  it('has a profile for every grade, getting no easier as the grade rises', () => {
    for (let i = 1; i < GRADES.length; i++) {
      const a = GRADE_PROFILES[GRADES[i - 1]!];
      const b = GRADE_PROFILES[GRADES[i]!];
      expect(b.maxKeyAccidentals).toBeGreaterThanOrEqual(a.maxKeyAccidentals);
      expect(b.rangeSpan).toBeGreaterThanOrEqual(a.rangeSpan);
      expect(b.shortestNote).toBeLessThanOrEqual(a.shortestNote);
      expect(b.maxLeap).toBeGreaterThanOrEqual(a.maxLeap);
      expect(b.maxBreathBeats).toBeGreaterThanOrEqual(a.maxBreathBeats);
      expect(b.timeSignatures.length).toBeGreaterThanOrEqual(a.timeSignatures.length);
    }
    expect(isGrade(0)).toBe(false);
    expect(isGrade(9)).toBe(false);
    expect(isGrade(3)).toBe(true);
  });

  it('says nothing about a plain tune at grade 1, and about a part with no grade', () => {
    const s = flute(0, '#allegro 0.2\nm1\nMel: C5q D5q E5q F5q\nm2\nMel: G5q F5q E5q D5q\nm3\nMel: C5h E5h\nm4\nMel: D5q E5q C5h');
    expect(gradeProblems(s, { [s.parts[0]!.id]: 1 })).toEqual([]);
    expect(gradeProblems(s, {})).toEqual([]);
  });

  it('flags a hard key, short notes, a wide jump and a note outside the key at grade 1, and accepts them later', () => {
    const s = flute(-4, '#allegro 0.2\nm1\nMel: Ab4q Ab5q C5q B4q\nm2\nMel: C5e D5e C5e D5e Eb5h\nm3\nMel: C5w\nm4\nMel: C5w');
    const c = codes(s, 1);
    expect(c).toContain('grade-key');
    expect(c).toContain('grade-leap');
    expect(c).toContain('grade-rhythm');
    expect(c).toContain('grade-chromatic');
    expect(codes(s, 8)).toEqual([]);
  });

  it('flags a note outside the grade range, with the whole comfortable range open at grade 8', () => {
    const s = flute(0, '#allegro 0.2\nm1\nMel: D4q E4q D4q E4q\nm2\nMel: A6q A6q A6q A6q\nm3\nMel: C5w\nm4\nMel: C5w');
    expect(codes(s, 2)).toContain('grade-range');
    expect(codes(s, 8)).not.toContain('grade-range');
  });

  it('flags a wind line with no rest for longer than the grade allows', () => {
    const bars = Array.from({ length: 8 }, (_, i) => `m${i + 1}\nMel: C5q D5q E5q D5q`).join('\n');
    const s = flute(0, `#allegro 0.2\n${bars}`, 8);
    expect(codes(s, 1)).toContain('grade-breath');
    expect(codes(s, 8)).not.toContain('grade-breath');
    const msg = gradeProblems(s, { [s.parts[0]!.id]: 1 }).find((p) => p.code === 'grade-breath')!.message;
    expect(msg).toContain('our own estimate');
  });

  it('rejects a grade that is not 1 to 8', () => {
    const s = flute(0, '#allegro 0.2\nm1\nMel: C5w');
    expect(() => gradeProblems(s, { [s.parts[0]!.id]: 9 })).toThrow(/1 to 8/);
  });

  it('sorts parts into families', () => {
    const s = flute(0, '#allegro 0.2\nm1\nMel: C5w');
    expect(familyOf(s.parts[0]!)).toBe('woodwind');
    expect(familyOf({ ...s.parts[0]!, name: 'Violin', sound: 'violin' })).toBe('strings');
    expect(familyOf({ ...s.parts[0]!, name: 'Soprano', sound: 'choir' })).toBe('voice');
    expect(familyOf({ ...s.parts[0]!, name: 'Piano', sound: 'piano' })).toBe('other');
  });
});
