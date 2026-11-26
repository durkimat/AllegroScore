import { describe, expect, it } from 'vitest';
import { analyse, analysisToPrompt, applyCommand, applyNotation, createScore, createSequentialIds, identifyChord, romanNumeral, soundingNotes } from './index';
import type { Score } from './index';

const nextId = createSequentialIds(100);
function choir(body: string, bars: number, key?: { fifths: number; mode: 'major' | 'minor' }): Score {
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
const romans = (s: Score) => analyse(s, { fromMeasure: 0, toMeasure: s.measures.length - 1 }).harmony.filter((h) => h.chord).map((h) => h.roman);

describe('chord identification', () => {
  it('names triads, sevenths and inversions from sounding pitch classes', () => {
    const w = (...pcs: number[]) => new Map(pcs.map((p) => [p, 1000]));
    expect(identifyChord(w(0, 4, 7), 0)).toMatchObject({ root: 0, quality: 'major', inversion: 0 });
    expect(identifyChord(w(0, 4, 7), 4)).toMatchObject({ root: 0, quality: 'major', inversion: 1 });
    expect(identifyChord(w(2, 5, 9), 2)).toMatchObject({ root: 2, quality: 'minor' });
    expect(identifyChord(w(7, 11, 2, 5), 7)).toMatchObject({ root: 7, quality: 'dominant7', inversion: 0 });
    expect(identifyChord(w(7, 11, 2, 5), 5)).toMatchObject({ root: 7, quality: 'dominant7', inversion: 3 });
    expect(identifyChord(w(11, 2, 5), 11)).toMatchObject({ root: 11, quality: 'diminished' });
    expect(identifyChord(new Map(), undefined)).toBeUndefined();
  });
  it('writes Roman numerals with figures, in major and minor, and marks a secondary dominant', () => {
    const C = { fifths: 0, mode: 'major' as const };
    const m = (root: number, quality: Parameters<typeof romanNumeral>[0]['quality'], tones: number[], inversion = 0) => ({ root, quality, tones: tones.map((t) => (root + t) % 12), inversion, confidence: 1 });
    expect(romanNumeral(m(0, 'major', [0, 4, 7]), C).roman).toBe('I');
    expect(romanNumeral(m(0, 'major', [0, 4, 7], 1), C).roman).toBe('I6');
    expect(romanNumeral(m(0, 'major', [0, 4, 7], 2), C).roman).toBe('I64');
    expect(romanNumeral(m(7, 'dominant7', [0, 4, 7, 10]), C)).toEqual({ roman: 'V7', diatonic: true });
    expect(romanNumeral(m(7, 'dominant7', [0, 4, 7, 10], 1), C).roman).toBe('V65');
    expect(romanNumeral(m(2, 'minor', [0, 3, 7]), C).roman).toBe('ii');
    expect(romanNumeral(m(11, 'diminished', [0, 3, 6]), C).roman).toBe('vii°');
    expect(romanNumeral(m(10, 'major', [0, 4, 7]), C)).toEqual({ roman: 'bVII', diatonic: false });
    expect(romanNumeral(m(2, 'dominant7', [0, 4, 7, 10]), C, { root: 7 })).toEqual({ roman: 'V7/V', diatonic: false });
    const a = { fifths: 0, mode: 'minor' as const };
    expect(romanNumeral(m(9, 'minor', [0, 3, 7]), a).roman).toBe('i');
    expect(romanNumeral(m(4, 'major', [0, 4, 7]), a)).toEqual({ roman: 'V', diatonic: true });
    expect(romanNumeral(m(2, 'minor', [0, 3, 7]), a).roman).toBe('iv');
  });
});

describe('harmonic analysis of a passage', () => {
  // C major: I (two beats), V (two beats), then I
  const cadence = choir('m1\nS: E5h D5h\nA: C5h B4h\nT: G4h G4h\nB: C3h G2h\nm2\nS: C5w\nA: E4w\nT: G4w\nB: C3w', 2);

  it('labels the chords beat by beat, with the bass, and merges repeated ones', () => {
    const a = analyse(cadence, { fromMeasure: 0, toMeasure: 1 });
    expect(a.harmony.filter((h) => h.chord).map((h) => [h.symbol, h.roman, h.bar, h.beat])).toEqual([['C', 'I', 0, 1], ['G', 'V', 0, 3], ['C', 'I', 1, 1]]);
  });
  it('finds an authentic cadence into the last bar', () => {
    const a = analyse(cadence, { fromMeasure: 0, toMeasure: 1 });
    expect(a.cadences).toHaveLength(1);
    expect(a.cadences[0]).toMatchObject({ kind: 'authentic (perfect)', bar: 1, beat: 1, chords: 'V - I' });
  });
  it('a perfect authentic cadence needs root-position chords and the tonic on top', () => {
    const s = choir('m1\nS: D5h D5h\nA: B4h B4h\nT: G4h G4h\nB: G2h G2h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w', 2);
    expect(analyse(s, { fromMeasure: 0, toMeasure: 1 }).cadences[0]!.kind).toBe('authentic (perfect)');
  });
  it('recognises plagal, deceptive and half cadences', () => {
    const plagal = choir('m1\nS: F5w\nA: C5w\nT: A4w\nB: F3w\nm2\nS: E5w\nA: C5w\nT: G4w\nB: C3w', 2);
    expect(analyse(plagal, { fromMeasure: 0, toMeasure: 1 }).cadences[0]!.kind).toBe('plagal');
    const deceptive = choir('m1\nS: D5w\nA: B4w\nT: G4w\nB: G2w\nm2\nS: C5w\nA: A4w\nT: E4w\nB: A2w', 2);
    expect(analyse(deceptive, { fromMeasure: 0, toMeasure: 1 }).cadences[0]!.kind).toBe('deceptive');
    const half = choir('m1\nS: E5w\nA: C5w\nT: G4w\nB: C3w\nm2\nS: D5w\nA: B4w\nT: G4w\nB: G2w', 2);
    expect(analyse(half, { fromMeasure: 0, toMeasure: 1 }).cadences.map((c) => c.kind)).toContain('half');
  });
  it('uses the key signature in force, including minor keys', () => {
    const am = choir('m1\nS: E5w\nA: C5w\nT: A4w\nB: A2w\nm2\nS: E5w\nA: B4w\nT: G#4w\nB: E3w', 2, { fifths: 0, mode: 'minor' });
    expect(romans(am)).toEqual(['i', 'V']);
    expect(analyse(am, { fromMeasure: 0, toMeasure: 1 }).keys[0]!.key).toEqual({ fifths: 0, mode: 'minor' });
  });
});

describe('non-chord tones', () => {
  it('classifies passing notes, neighbours, suspensions and appoggiaturas', () => {
    // bar 1: C chord throughout; soprano E-D-C (D passing)  | bar 2: G chord; soprano held C over G (suspension) resolves to B
    const s = choir('m1\nS: E5q D5q C5h~\nA: C5w\nT: G4w\nB: C3w\nm2\nS: C5h B4h\nA: D5w\nT: G4w\nB: G2h G2h', 2);
    const nct = analyse(s, { fromMeasure: 0, toMeasure: 1 }).nonChordTones;
    expect(nct.find((n) => n.bar === 0)).toMatchObject({ kind: 'passing', part: 'S' });
    const susp = nct.find((n) => n.kind === 'suspension');
    expect(susp).toMatchObject({ part: 'S', bar: 1, resolvedDown: true });
    const neighbour = choir('m1\nS: E5q F5q E5h\nA: C5w\nT: G4w\nB: C3w', 1);
    expect(analyse(neighbour, { fromMeasure: 0, toMeasure: 0 }).nonChordTones[0]).toMatchObject({ kind: 'neighbour' });
    const app = choir('m1\nS: C5q F5q E5h\nA: E4w\nT: C4w\nB: C3w', 1);
    expect(analyse(app, { fromMeasure: 0, toMeasure: 0 }).nonChordTones.find((n) => n.midi === 77)).toMatchObject({ kind: 'appoggiatura' });
  });
  it('flags a held note that does not resolve down by step', () => {
    const bad = choir('m1\nS: E5h C5h~\nA: E4w\nT: G3w\nB: C3w\nm2\nS: C5h D5h\nA: D5w\nT: G4w\nB: G2w', 2);
    const susp = analyse(bad, { fromMeasure: 0, toMeasure: 1 }).nonChordTones.find((n) => n.kind === 'suspension');
    expect(susp).toMatchObject({ resolvedDown: false });
  });
});

describe('line facts and the prompt text', () => {
  const s = choir('m1\nS: C5q G5q F5q E5q\nA: Rw\nT: Rw\nB: C3w\nm2\nS: C5w\nA: Rw\nT: Rw\nB: C3w', 2);
  it('summarises range, degrees and leaps of the selected staves only', () => {
    const a = analyse(s, { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] });
    expect(a.lines).toHaveLength(1);
    expect(a.lines[0]).toMatchObject({ part: 'S', low: 72, high: 79, degrees: ['1', '5', '4', '3', '1'] });
    expect(a.lines[0]!.leaps).toEqual([{ bar: 0, from: 72, to: 79, semitones: 7 }]);
  });
  it('is described compactly and says which parts are exact and which are the engine\'s reading', () => {
    const text = analysisToPrompt(analyse(s, { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] }), () => 'Soprano').join('\n');
    expect(text).toContain('worked out by the music engine');
    expect(text).toContain('other changes of key are not detected): C major.');
    expect(text).toContain('Harmony: m1 beat 1 C (I)');
    expect(text).toContain('Soprano: range C5-G5; scale degrees 1 5 4 3 1; leaps: C5 to G5 (7 semitones, m1)');
    expect(text.length).toBeLessThan(1000);
  });
  it('merges ties into one sounding note', () => {
    const t = choir('m1\nS: C5h~ C5h\nA: Rw\nT: Rw\nB: Rw', 1);
    const n = soundingNotes(t, 0, 0).filter((x) => x.part === 'S');
    expect(n).toHaveLength(1);
    expect(n[0]!.end - n[0]!.start).toBe(3840);
  });
});
