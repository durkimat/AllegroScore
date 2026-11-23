import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  INTERVALS, ScoreDocument, applyCommand, createSequentialIds, invertDirection, parseMusicXml, parsePitch, pitchToString, toggleTie, transposeKey, transposePitch,
  transposeRegion, transposeScore, validateScore, voiceKey, keyAt, writeMusicXml,
} from './index';
import type { Score } from './index';

const choir = (): Score => parseMusicXml(readFileSync(new URL('../fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const up = (p: string, i: keyof typeof INTERVALS) => pitchToString(transposePitch(parsePitch(p), INTERVALS[i]));
const down = (p: string, i: keyof typeof INTERVALS) => pitchToString(transposePitch(parsePitch(p), invertDirection(INTERVALS[i])));

describe('transposePitch spells by letter distance', () => {
  it('goes up', () => {
    expect(up('C4', 'major 3rd')).toBe('E4');
    expect(up('C4', 'minor 3rd')).toBe('Eb4');
    expect(up('Eb4', 'major 3rd')).toBe('G4');
    expect(up('F#4', 'perfect 4th')).toBe('B4');
    expect(up('B4', 'minor 2nd')).toBe('C5');
    expect(up('E4', 'minor 2nd')).toBe('F4');
    expect(up('B4', 'major 2nd')).toBe('C#5');
    expect(up('C4', 'octave')).toBe('C5');
    expect(up('Bb3', 'perfect 5th')).toBe('F4');
  });
  it('goes down', () => {
    expect(down('C4', 'major 2nd')).toBe('Bb3');
    expect(down('E4', 'minor 3rd')).toBe('C#4');
    expect(down('C5', 'octave')).toBe('C4');
    expect(down('D4', 'perfect 4th')).toBe('A3');
  });
  it('refuses spellings that would need triple accidentals, and distinguishes augmented 4th from diminished 5th', () => {
    expect(() => transposePitch(parsePitch('D##4'), { steps: 1, semitones: 4 })).toThrow(/double sharp or flat/);
    expect(up('C4', 'augmented 4th')).toBe('F#4');
    expect(up('C4', 'diminished 5th')).toBe('Gb4');
  });
});

describe('transposeKey', () => {
  const D = { fifths: 2, mode: 'major' as const };
  it('moves around the circle of fifths', () => {
    expect(transposeKey(D, INTERVALS['major 2nd'])).toEqual({ fifths: 4, mode: 'major' }); // E major
    expect(transposeKey(D, INTERVALS['minor 2nd'])).toEqual({ fifths: -3, mode: 'major' }); // Eb major
    expect(transposeKey({ fifths: -2, mode: 'major' }, invertDirection(INTERVALS['major 2nd']))).toEqual({ fifths: -4, mode: 'major' }); // Bb -> Ab
    expect(transposeKey({ fifths: 3, mode: 'minor' }, INTERVALS['perfect 5th'])).toEqual({ fifths: 4, mode: 'minor' }); // F# minor -> C# minor
  });
  it('refuses keys beyond 7 sharps or flats', () => {
    expect(() => transposeKey({ fifths: 6, mode: 'major' }, INTERVALS['major 2nd'])).toThrow(/7 sharps or flats/); // F# -> G#
  });
});

describe('transposeRegion and transposeScore', () => {
  const s1 = voiceKey({ part: 'S1', staff: 0, voice: 1 });
  it('transposes only the selected region, keeps lyrics and IDs, and is one undo step', () => {
    const doc = new ScoreDocument(choir());
    const before = doc.score;
    doc.execute(transposeRegion(before, { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 1 }, INTERVALS['major 2nd']));
    const orig = before.measures[0]!.voices[s1]!;
    const now = doc.score.measures[0]!.voices[s1]!;
    expect(now.map((e) => pitchToString(e.pitches[0]!))).toEqual(orig.map((e) => pitchToString(transposePitch(e.pitches[0]!, INTERVALS['major 2nd']))));
    expect(now.map((e) => e.id)).toEqual(orig.map((e) => e.id));
    expect(now[0]!.lyrics).toEqual(orig[0]!.lyrics);
    expect(doc.score.measures[2]!.voices[s1]).toBe(before.measures[2]!.voices[s1]); // untouched bar is the very same object
    expect(doc.score.measures[0]!.voices[voiceKey({ part: 'S2', staff: 0, voice: 1 })]).toBe(before.measures[0]!.voices[voiceKey({ part: 'S2', staff: 0, voice: 1 })]);
    expect(doc.undoLabel).toBe('Transpose');
    expect(doc.undo() && doc.score === before).toBe(true);
  });

  it('removes a tie that would leave the transposed region', () => {
    let score = choir();
    const e = score.measures[1]!.voices[s1]!.at(-1)!;
    const next = score.measures[2]!.voices[s1]![0]!;
    score = applyCommand(score, { type: 'setPitches', eventId: next.id, pitches: e.pitches });
    score = applyCommand(score, toggleTie(score, e.id));
    expect(score.measures[1]!.voices[s1]!.at(-1)!.tieToNext).toBe(true);
    const moved = applyCommand(score, transposeRegion(score, { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 0, toMeasure: 1 }, INTERVALS['major 2nd']));
    expect(moved.measures[1]!.voices[s1]!.at(-1)!.tieToNext).toBe(false);
  });

  it('transposes the whole score including key signatures and stays valid and exportable', () => {
    const score = choir();
    const moved = applyCommand(score, transposeScore(score, INTERVALS['perfect 4th']));
    expect(keyAt(moved, 0)).toEqual({ fifths: 1, mode: 'major' }); // D major up a 4th = G major
    expect(pitchToString(moved.measures[0]!.voices[s1]![0]!.pitches[0]!)).toBe(pitchToString(transposePitch(score.measures[0]!.voices[s1]![0]!.pitches[0]!, INTERVALS['perfect 4th'])));
    expect(validateScore(moved)).toEqual([]);
    const back = parseMusicXml(writeMusicXml(moved), createSequentialIds(1)).score;
    expect(back.measures[0]!.voices[s1]![0]!.pitches).toEqual(moved.measures[0]!.voices[s1]![0]!.pitches);
    const noKeys = applyCommand(score, transposeScore(score, INTERVALS['perfect 4th'], { keys: false }));
    expect(keyAt(noKeys, 0)).toEqual({ fifths: 2, mode: 'major' });
  });

  it('is atomic: a failing spelling anywhere changes nothing', () => {
    const score = choir();
    expect(() => applyCommand(score, transposeScore(score, { steps: 1, semitones: 9 }))).toThrow();
  });
});
