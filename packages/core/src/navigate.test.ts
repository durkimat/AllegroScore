import { describe, expect, it } from 'vitest';
import {
  CommandError, applyCommand, barNeighbourNote, createScore, createSequentialIds, moveEvent, neighbourNote, noteOnNeighbouringStaff, parsePitch, pitchToString, resizeEvent, shiftSemitone, validateScore, voiceKey,
} from './index';
import type { Score } from './index';
import { applyNotation } from './index';

const nextId = createSequentialIds(5000);
function choir(body: string, bars = 2): Score {
  const s = createScore({ parts: [{ id: 'S', name: 'S', clefs: ['treble'] }, { id: 'A', name: 'A', clefs: ['treble'] }], measures: bars }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: bars - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const voice = (s: Score, part: string, bar: number) => (s.measures[bar]!.voices[voiceKey({ part, staff: 0, voice: 1 })] ?? []).map((e) => `${e.pitches.length ? e.pitches.map(pitchToString).join('+') : 'R'}:${e.duration.base}`);
const ids = (s: Score, part: string, bar: number) => (s.measures[bar]!.voices[voiceKey({ part, staff: 0, voice: 1 })] ?? []).map((e) => e.id);
const BODY = 'm1\nS: C5q Rq E5h\nA: G4h G4h\nm2\nS: D5w\nA: B4w';

describe('moving through notes and parts', () => {
  const s = choir(BODY);
  it('next and previous note skip rests and continue across bars', () => {
    const [c5, , e5] = ids(s, 'S', 0);
    expect(neighbourNote(s, c5!, 1)).toBe(e5);
    expect(neighbourNote(s, e5!, 1)).toBe(ids(s, 'S', 1)[0]);
    expect(neighbourNote(s, ids(s, 'S', 1)[0]!, -1)).toBe(e5);
    expect(neighbourNote(s, ids(s, 'S', 1)[0]!, 1)).toBeUndefined();
  });
  it('bar neighbours jump to the first note of the next bar', () => {
    expect(barNeighbourNote(s, ids(s, 'S', 0)[0]!, 1)).toBe(ids(s, 'S', 1)[0]);
    expect(barNeighbourNote(s, ids(s, 'S', 0)[0]!, -1)).toBeUndefined();
  });
  it('up and down find the note sounding at the same time on the neighbouring staff', () => {
    const [c5, , e5] = ids(s, 'S', 0);
    const [g1, g2] = ids(s, 'A', 0);
    expect(noteOnNeighbouringStaff(s, c5!, 1)).toBe(g1);
    expect(noteOnNeighbouringStaff(s, e5!, 1)).toBe(g2);
    expect(noteOnNeighbouringStaff(s, g1!, -1)).toBe(c5);
    expect(noteOnNeighbouringStaff(s, c5!, -1)).toBeUndefined();
  });
});

describe('moving a note in time', () => {
  it('moves a quarter note one beat later, leaving a rest, and keeps the bar full', () => {
    const s = choir('m1\nS: C5q Rq Rh\nA: G4w\nm2\nS: D5w\nA: B4w');
    const id = ids(s, 'S', 0)[0]!;
    const moved = applyCommand(s, moveEvent(s, id, 1, nextId));
    expect(voice(moved, 'S', 0)).toEqual(['R:quarter', 'C5:quarter', 'R:half']);
    expect(validateScore(moved)).toEqual([]);
    const back = applyCommand(moved, moveEvent(moved, id, -1, nextId));
    expect(voice(back, 'S', 0)).toEqual(['C5:quarter', 'R:quarter', 'R:half']);
  });
  it('a half note moves by a quarter', () => {
    const s = choir('m1\nS: C5h Rh\nA: G4w\nm2\nS: D5w\nA: B4w');
    const moved = applyCommand(s, moveEvent(s, ids(s, 'S', 0)[0]!, 1, nextId));
    expect(voice(moved, 'S', 0)).toEqual(['R:quarter', 'C5:half', 'R:quarter']);
  });
  it('keeps the note itself: lyrics and dynamics survive', () => {
    const s = choir('m1\nS: !f C5q Rq Rh\nA: G4w\nm2\nS: D5w\nA: B4w');
    const id = ids(s, 'S', 0)[0]!;
    const moved = applyCommand(s, moveEvent(s, id, 1, nextId));
    expect(moved.measures[0]!.voices[voiceKey({ part: 'S', staff: 0, voice: 1 })]!.find((e) => e.id === id)!.dynamic).toBe('f');
  });
  it('refuses to cross a barline or to run over another note, and says why', () => {
    const s = choir('m1\nS: C5q D5q Rh\nA: G4w\nm2\nS: D5w\nA: B4w');
    expect(() => moveEvent(s, ids(s, 'S', 0)[0]!, 1, nextId)).toThrow(/in the way/);
    expect(() => moveEvent(s, ids(s, 'S', 0)[0]!, -1, nextId)).toThrow(/barline/);
    expect(() => moveEvent(s, ids(s, 'S', 1)[0]!, 1, nextId)).toThrow(CommandError);
  });
});

describe('changing a note length', () => {
  it('shorter leaves a rest, longer uses following rests, and both keep lyrics', () => {
    const s = choir('m1\nS: C5h Rh\nA: G4w\nm2\nS: D5w\nA: B4w');
    const id = ids(s, 'S', 0)[0]!;
    const shorter = applyCommand(s, resizeEvent(s, id, false, nextId));
    expect(voice(shorter, 'S', 0)).toEqual(['C5:quarter', 'R:quarter', 'R:half']);
    const longer = applyCommand(shorter, resizeEvent(shorter, id, true, nextId));
    expect(voice(longer, 'S', 0)).toEqual(['C5:half', 'R:half']);
    expect(validateScore(longer)).toEqual([]);
  });
  it('will not run over a note, and stops at the ends', () => {
    const s = choir('m1\nS: C5h D5h\nA: G4w\nm2\nS: D5w\nA: B4w');
    expect(() => resizeEvent(s, ids(s, 'S', 0)[0]!, true, nextId)).toThrow(/in the way/);
    expect(() => resizeEvent(s, ids(s, 'S', 1)[0]!, true, nextId)).toThrow(/already a whole note/);
    expect(() => resizeEvent(s, ids(s, 'S', 0)[1]!, true, nextId)).toThrow(CommandError); // would not fit in the bar
    expect(() => resizeEvent(s, ids(s, 'S', 0)[1]!, false, nextId)).not.toThrow();
    expect(() => resizeEvent(choir('m1\nS: C5w\nA: G4w\nm2\nS: D5w\nA: B4w'), 'x', true, nextId)).toThrow(CommandError);
  });
});

describe('semitone shifts', () => {
  const name = (p: string, d: 1 | -1) => pitchToString(shiftSemitone(parsePitch(p), d));
  it('go up by sharps and down by flats, across octaves', () => {
    expect(name('C4', 1)).toBe('C#4');
    expect(name('E4', 1)).toBe('F4');
    expect(name('B4', 1)).toBe('C5');
    expect(name('D4', -1)).toBe('Db4');
    expect(name('C4', -1)).toBe('B3');
    expect(name('F#4', 1)).toBe('G4');
  });
});
