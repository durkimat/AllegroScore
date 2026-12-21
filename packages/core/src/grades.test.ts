import { describe, expect, it } from 'vitest';
import { GRADE_PROFILES, GRADES, profileFor, parseMusicXml, writeMusicXml, applyCommand, applyNotation, createScoreFromTemplate, createSequentialIds, familyOf, gradeProblems, isGrade } from './index';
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
    for (const fam of ['strings', 'woodwind', 'brass', 'voice'] as const) {
      for (let i = 1; i < GRADES.length; i++) expect(profileFor(GRADES[i]!, fam).rangeSpan, fam).toBeGreaterThanOrEqual(profileFor(GRADES[i - 1]!, fam).rangeSpan);
      expect(profileFor(8, fam).rangeSpan).toBeGreaterThanOrEqual(36);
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

  it('reads the grade set on a part, and the command sets and clears it', () => {
    let s = flute(0, '#allegro 0.2\nm1\nMel: C5e D5e E5e F5e G5e A5e B5e C6e');
    expect(gradeProblems(s)).toEqual([]);
    const id = s.parts[0]!.id;
    s = applyCommand(s, { type: 'setPartGrade', partId: id, grade: 1 });
    expect(s.parts[0]!.grade).toBe(1);
    expect(gradeProblems(s).map((p) => p.code)).toContain('grade-rhythm');
    expect(() => applyCommand(s, { type: 'setPartGrade', partId: id, grade: 9 })).toThrow(/1 to 8/);
    expect(() => applyCommand(s, { type: 'setPartGrade', partId: id, grade: 2.5 })).toThrow(/1 to 8/);
    s = applyCommand(s, { type: 'setPartGrade', partId: id, grade: null });
    expect(s.parts[0]!.grade).toBeUndefined();
    expect(gradeProblems(s)).toEqual([]);
  });

  it('keeps the grades in the file when saved with our own data, and leaves them out otherwise', () => {
    let s = flute(0, '#allegro 0.2\nm1\nMel: C5w');
    s = applyCommand(s, { type: 'setPartGrade', partId: s.parts[0]!.id, grade: 4 });
    const kept = parseMusicXml(writeMusicXml(s, { extended: true }), createSequentialIds(1));
    expect(kept.score.parts[0]!.grade).toBe(4);
    const plain = parseMusicXml(writeMusicXml(s), createSequentialIds(1));
    expect(plain.score.parts[0]!.grade).toBeUndefined();
  });

  it('warns about known awkward spots on named instruments, as draft guidance', () => {
    // clarinet in B-flat: written pitch is a tone above the sounding pitch; a slurred drop of a tenth (written A5 to D4) is almost impossible
    let s = flute(0, '#allegro 0.2\nm1\nMel: G5q C4q C5q C5q');
    const id = s.parts[0]!.id;
    s = { ...s, parts: s.parts.map((p) => ({ ...p, name: 'Clarinet', instrument: 'clarinet', sound: 'clarinet', transpose: { steps: -1, semitones: -2 } })) };
    const voice = Object.keys(s.measures[0]!.voices)[0]!;
    s.measures[0]!.voices[voice]![0]!.slurStart = true;
    s.measures[0]!.voices[voice]![1]!.slurStop = true;
    const found = gradeProblems(s, { [id]: 8 }).filter((p) => p.code === 'grade-hazard');
    expect(found.map((p) => p.message).join(' ')).toMatch(/tenth or more is almost impossible on the clarinet/);
    expect(found[0]!.message).toContain('not yet checked by a player');
    // a trill high on the flute
    let f = flute(0, '#allegro 0.2\nm1\nMel: C5q C5q C5q C5q');
    const fv = Object.keys(f.measures[0]!.voices)[0]!;
    f.measures[0]!.voices[fv]![0]!.pitches = [{ step: 'A', alter: 0, octave: 6 }];
    f.measures[0]!.voices[fv]![0]!.ornament = 'trill';
    expect(gradeProblems(f, { [f.parts[0]!.id]: 8 }).some((p) => /trill above G6/.test(p.message))).toBe(true);
    f = { ...f, parts: f.parts.map((p) => ({ ...p, instrument: 'violin', name: 'Violin', sound: 'violin' })) };
    f.measures[0]!.voices[fv]![1]!.pitches = [{ step: 'D', alter: 0, octave: 5 }, { step: 'A', alter: 0, octave: 5 }];
    expect(gradeProblems(f, { [f.parts[0]!.id]: 4 }).some((p) => /perfect fifth is the hardest double stop/.test(p.message))).toBe(true);
    expect(gradeProblems(f, { [f.parts[0]!.id]: 8 }).some((p) => /perfect fifth/.test(p.message))).toBe(false);
  });

  it('warns about brass limits from the textbook, using written pitch', () => {
    const make = (instrument: string, shift: number, note: { step: string; alter: number; octave: number }) => {
      let s = flute(0, '#allegro 0.2\nm1\nMel: C4q C4q C4q C4q');
      const v = Object.keys(s.measures[0]!.voices)[0]!;
      s = { ...s, parts: s.parts.map((p) => ({ ...p, name: instrument, instrument, sound: instrument, ...(shift ? { transpose: { steps: 0, semitones: shift } } : {}) })) };
      for (const e of s.measures[0]!.voices[v]!) e.pitches = [note as never];
      return gradeProblems(s, { [s.parts[0]!.id]: 8 }).filter((p) => p.code === 'grade-hazard').map((p) => p.message).join(' | ');
    };
    // Bb trumpet: sounding C6 is written D6 (a tone up), not yet past D6
    expect(make('trumpet', -2, { step: 'C', alter: 0, octave: 6 })).toBe('');
    expect(make('trumpet', -2, { step: 'D', alter: 0, octave: 6 })).toMatch(/above D6/);
    expect(make('horn', -7, { step: 'F', alter: 0, octave: 5 })).toBe('');
    expect(make('horn', -7, { step: 'G', alter: 0, octave: 5 })).toMatch(/written C6/);
    expect(make('trombone', 0, { step: 'D', alter: 0, octave: 2 })).toMatch(/bass trombone/);
    expect(make('tuba', 0, { step: 'C', alter: 0, octave: 4 })).toMatch(/tuba is tenuous/);
    expect(make('tuba', 0, { step: 'C', alter: 0, octave: 3 })).toBe('');
  });

  it('warns about saxophone extremes in written pitch', () => {
    const make = (note: { step: string; alter: number; octave: number }, grade: number) => {
      let s = flute(0, '#allegro 0.2\nm1\nMel: C4q C4q C4q C4q');
      const v = Object.keys(s.measures[0]!.voices)[0]!;
      // alto saxophone: sounds a major sixth below what is written
      s = { ...s, parts: s.parts.map((p) => ({ ...p, name: 'Alto sax', instrument: 'alto-sax', sound: 'sax', transpose: { steps: -5, semitones: -9 } })) };
      for (const e of s.measures[0]!.voices[v]!) e.pitches = [note as never];
      return gradeProblems(s, { [s.parts[0]!.id]: grade as never }).filter((p) => p.code === 'grade-hazard').map((p) => p.message).join(' | ');
    };
    expect(make({ step: 'B', alter: -1, octave: 5 }, 8)).toMatch(/altissimo/); // written G6
    expect(make({ step: 'A', alter: 0, octave: 5 }, 8)).toBe(''); // written F#6, the top of the ordinary range
    expect(make({ step: 'E', alter: -1, octave: 3 }, 4)).toMatch(/play softly/); // written C4
    expect(make({ step: 'E', alter: -1, octave: 3 }, 8)).toBe('');
  });

  it('limits how many notes sound together in a piano part, and the high notes of a guitar part', () => {
    let s = flute(0, '#allegro 0.2\nm1\nMel: C4q C4q C4q C4q');
    const v = Object.keys(s.measures[0]!.voices)[0]!;
    s = { ...s, parts: s.parts.map((p) => ({ ...p, name: 'Piano', instrument: 'piano', sound: 'piano' })) };
    const first = s.measures[0]!.voices[v]![0]!;
    first.pitches = [{ step: 'C', alter: 0, octave: 4 }, { step: 'E', alter: 0, octave: 4 }, { step: 'G', alter: 0, octave: 4 }, { step: 'C', alter: 0, octave: 5 }];
    const id = s.parts[0]!.id;
    expect(gradeProblems(s, { [id]: 1 }).some((p) => p.code === 'grade-texture' && /4 notes sounding together/.test(p.message))).toBe(true);
    expect(gradeProblems(s, { [id]: 6 }).some((p) => p.code === 'grade-texture')).toBe(false);
    expect(familyOf(s.parts[0]!)).toBe('keyboard');
    // a guitar part: a high note is too high for grade 1, fine at grade 8
    let g = flute(0, '#allegro 0.2\nm1\nMel: C4q C4q C4q C4q');
    g = { ...g, parts: g.parts.map((p) => ({ ...p, name: 'Guitar', instrument: 'guitar', sound: 'guitar' })) };
    g.measures[0]!.voices[v]![0]!.pitches = [{ step: 'C', alter: 0, octave: 6 }];
    expect(gradeProblems(g, { [g.parts[0]!.id]: 1 }).some((p) => p.code === 'grade-range')).toBe(true);
    expect(gradeProblems(g, { [g.parts[0]!.id]: 8 }).some((p) => p.code === 'grade-range')).toBe(false);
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
    expect(familyOf({ ...s.parts[0]!, name: 'Piano', sound: 'piano' })).toBe('keyboard');
  });
});
