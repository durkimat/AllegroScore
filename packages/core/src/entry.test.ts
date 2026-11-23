import { describe, expect, it } from 'vitest';
import {
  CommandError, ScoreDocument, applyCommand, createScore, createSequentialIds, deleteToRest, dur, eventPosition, makeEvent, parsePitch, pitchAtStaffPosition,
  pitchToString, placeEvent, restDurationsFor, setEventDuration, stepPitch, validateScore, voiceKey,
} from './index';
import type { Score } from './index';

const V = { part: 'S1', staff: 0, voice: 1 };
const nextId = createSequentialIds(1000);
const fresh = (time = { beats: 4, beatType: 4 }): Score =>
  createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2, time, key: { fifths: 2, mode: 'major' } }, createSequentialIds());
const bar = (s: Score, i = 0) => (s.measures[i]!.voices[voiceKey(V)] ?? []).map((e) => `${e.pitches.length ? e.pitches.map(pitchToString).join('+') : 'R'}:${e.duration.base}${'.'.repeat(e.duration.dots)}`);
const place = (s: Score, startTicks: number, d: ReturnType<typeof dur>, pitches: string[], measure = 0) =>
  applyCommand(s, placeEvent(s, { measureId: s.measures[measure]!.id, voice: V, startTicks, duration: d, pitches: pitches.map(parsePitch) }, nextId));

describe('restDurationsFor', () => {
  it('fills gaps with the fewest sensible rests', () => {
    expect(restDurationsFor(3840).map((d) => d.base + d.dots)).toEqual(['whole0']);
    expect(restDurationsFor(2880).map((d) => d.base + d.dots)).toEqual(['half1']);
    expect(restDurationsFor(2400).map((d) => d.base + d.dots)).toEqual(['half0', 'eighth0']);
    expect(() => restDurationsFor(50)).toThrow(CommandError);
  });
});

describe('placeEvent keeps bars full', () => {
  it('placing the first note in an empty bar fills the rest of the bar with rests', () => {
    const s = place(fresh(), 0, dur('quarter'), ['F#5']);
    expect(bar(s)).toEqual(['F#5:quarter', 'R:half.']);
    expect(validateScore(s)).toEqual([]);
  });

  it('building a bar note by note replaces rests and stays valid at every step', () => {
    let s = fresh();
    const steps: [number, ReturnType<typeof dur>, string][] = [[0, dur('quarter'), 'D5'], [960, dur('quarter'), 'E5'], [1920, dur('half'), 'F#5']];
    for (const [t, d, p] of steps) {
      s = place(s, t, d, [p]);
      expect(validateScore(s)).toEqual([]);
    }
    expect(bar(s)).toEqual(['D5:quarter', 'E5:quarter', 'F#5:half']);
  });

  it('placing in the middle of a rest splits it before and after', () => {
    const s = place(fresh(), 960, dur('eighth'), ['A4']);
    expect(bar(s)).toEqual(['R:quarter', 'A4:eighth', 'R:half', 'R:eighth']); // 2400 after = half + eighth
    expect(validateScore(s)).toEqual([]);
  });

  it('overwrites whole notes it fully covers, and keeps untouched notes and their IDs', () => {
    let s = fresh();
    for (const [i, p] of ['C5', 'D5', 'E5', 'F#5'].entries()) s = place(s, i * 960, dur('quarter'), [p]);
    const ids = s.measures[0]!.voices[voiceKey(V)]!.map((e) => e.id);
    s = place(s, 0, dur('half'), ['G5']);
    expect(bar(s)).toEqual(['G5:half', 'E5:quarter', 'F#5:quarter']);
    expect(s.measures[0]!.voices[voiceKey(V)]!.slice(1).map((e) => e.id)).toEqual(ids.slice(2));
    expect(validateScore(s)).toEqual([]);
  });

  it('refuses to cut through a note, to overrun the bar, or to cut a tuplet', () => {
    let s = place(fresh(), 0, dur('half'), ['C5']);
    expect(() => placeEvent(s, { measureId: s.measures[0]!.id, voice: V, startTicks: 960, duration: dur('quarter'), pitches: [parsePitch('D5')] }, nextId)).toThrow(/cut through an existing note/);
    expect(() => placeEvent(s, { measureId: s.measures[0]!.id, voice: V, startTicks: 3840 - 480, duration: dur('quarter'), pitches: [] }, nextId)).toThrow(/does not fit/);
    const tup = makeEvent(nextId, dur('quarter'), [parsePitch('C5')]);
    tup.tuplet = { actual: 3, normal: 2 };
    s = applyCommand(fresh(), { type: 'insertEvent', measureId: fresh().measures[0]!.id, voice: V, event: tup });
    expect(() => placeEvent(s, { measureId: s.measures[0]!.id, voice: V, startTicks: 0, duration: dur('quarter'), pitches: [] }, nextId)).toThrow(/tuplet/);
  });

  it('works in other time signatures and later bars, and supports chords and explicit rests', () => {
    let s = place(fresh({ beats: 3, beatType: 4 }), 0, dur('quarter'), ['C4', 'E4', 'G4']);
    expect(bar(s)).toEqual(['C4+E4+G4:quarter', 'R:half']);
    s = place(s, 960, dur('half'), [], 0);
    expect(bar(s)).toEqual(['C4+E4+G4:quarter', 'R:half']);
    s = place(s, 0, dur('half', 1), ['D5'], 1);
    expect(bar(s, 1)).toEqual(['D5:half.']);
    expect(validateScore(s)).toEqual([]);
  });

  it('is one undo step through a ScoreDocument', () => {
    const doc = new ScoreDocument(fresh());
    const before = doc.score;
    doc.execute(placeEvent(doc.score, { measureId: before.measures[0]!.id, voice: V, startTicks: 0, duration: dur('quarter'), pitches: [parsePitch('C5')] }, nextId));
    expect(doc.undoLabel).toBe('Enter note');
    doc.undo();
    expect(doc.score).toBe(before);
  });
});

describe('editing existing events', () => {
  it('deleteToRest keeps the bar full and the id', () => {
    const s0 = place(fresh(), 0, dur('quarter'), ['C5']);
    const id = s0.measures[0]!.voices[voiceKey(V)]![0]!.id;
    const s1 = applyCommand(s0, deleteToRest(s0, id));
    expect(bar(s1)).toEqual(['R:quarter', 'R:half.']);
    expect(s1.measures[0]!.voices[voiceKey(V)]![0]!.id).toBe(id);
    expect(validateScore(s1)).toEqual([]);
  });

  it('setEventDuration lengthens over following rests, keeping id and pitch, and shortens leaving rests', () => {
    let s = place(fresh(), 0, dur('quarter'), ['C5']);
    const id = s.measures[0]!.voices[voiceKey(V)]![0]!.id;
    s = applyCommand(s, setEventDuration(s, id, dur('half'), nextId));
    expect(bar(s)).toEqual(['C5:half', 'R:half']);
    expect(s.measures[0]!.voices[voiceKey(V)]![0]!.id).toBe(id);
    s = applyCommand(s, setEventDuration(s, id, dur('eighth'), nextId));
    expect(bar(s)).toEqual(['C5:eighth', 'R:quarter.', 'R:half']);
    expect(validateScore(s)).toEqual([]);
  });

  it('eventPosition reports bar, voice and offset', () => {
    const s = place(place(fresh(), 0, dur('quarter'), ['C5']), 960, dur('quarter'), ['D5']);
    const second = s.measures[0]!.voices[voiceKey(V)]![1]!;
    expect(eventPosition(s, second.id)).toEqual({ measureId: s.measures[0]!.id, voice: V, startTicks: 960 });
  });
});
describe('pitch from staff position and key signature', () => {
  const dMajor = { fifths: 2, mode: 'major' as const };
  const cMajor = { fifths: 0, mode: 'major' as const };
  it('maps staff positions per clef', () => {
    expect(pitchToString(pitchAtStaffPosition('treble', 0, cMajor))).toBe('E4');
    expect(pitchToString(pitchAtStaffPosition('treble', 8, cMajor))).toBe('F5');
    expect(pitchToString(pitchAtStaffPosition('treble', -2, cMajor))).toBe('C4'); // first ledger line below
    expect(pitchToString(pitchAtStaffPosition('bass', 0, cMajor))).toBe('G2');
    expect(pitchToString(pitchAtStaffPosition('alto', 4, cMajor))).toBe('C4'); // middle line
    expect(pitchToString(pitchAtStaffPosition('treble8vb', 0, cMajor))).toBe('E3');
  });
  it('applies the key signature unless an accidental is chosen', () => {
    expect(pitchToString(pitchAtStaffPosition('treble', 8, dMajor))).toBe('F#5');
    expect(pitchToString(pitchAtStaffPosition('treble', 8, dMajor, 'n'))).toBe('F5');
    expect(pitchToString(pitchAtStaffPosition('treble', 8, cMajor, '#'))).toBe('F#5');
    expect(pitchToString(pitchAtStaffPosition('treble', 4, { fifths: -2, mode: 'major' }))).toBe('Bb4');
    expect(pitchToString(pitchAtStaffPosition('treble', 4, cMajor, 'bb'))).toBe('Bbb4');
  });
  it('steps a pitch by letters', () => {
    expect(pitchToString(stepPitch(parsePitch('E5'), 1, dMajor))).toBe('F#5');
    expect(pitchToString(stepPitch(parsePitch('C5'), -1, cMajor))).toBe('B4');
    expect(pitchToString(stepPitch(parsePitch('B4'), 1, cMajor))).toBe('C5');
  });
});
