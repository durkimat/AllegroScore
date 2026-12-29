import { describe, expect, it } from 'vitest';
import {
  applyCommand, createScore, createSequentialIds, dropEvent, dur, eventTicks, notesDisturbed, parsePitch, pitchToString, validateScore, voiceKey,
} from './index';
import type { Score } from './index';

const V = { part: 'S1', staff: 0, voice: 1 };
const nextId = createSequentialIds(1000);
const fresh = (): Score =>
  createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }, createSequentialIds());
const bar = (s: Score, v = 1, i = 0) =>
  (s.measures[i]!.voices[voiceKey({ ...V, voice: v })] ?? []).map((e) => `${e.pitches.length ? e.pitches.map(pitchToString).join('+') : 'R'}:${e.duration.base}${'.'.repeat(e.duration.dots)}${e.tieToNext ? '~' : ''}`);
function drop(s: Score, ticks: number, d: ReturnType<typeof dur>, pitch: string, stack = true, measure = 0): Score {
  const { command } = dropEvent(s, { measureId: s.measures[measure]!.id, voice: V, startTicks: ticks, stack, event: { duration: d, pitches: pitch ? [parsePitch(pitch)] : [], tieToNext: false, lyrics: {} } }, nextId);
  const after = applyCommand(s, command);
  expect(validateScore(after).filter((p) => p.severity === 'error')).toEqual([]);
  return after;
}

describe('dropEvent', () => {
  it('writes into a rest and disturbs nothing', () => {
    const s = drop(fresh(), 960, dur('quarter'), 'C5');
    expect(bar(s)[1]).toBe('C5:quarter');
    expect(notesDisturbed(fresh(), s)).toBe(false);
  });

  it('makes a chord on a note of the same length', () => {
    const s = drop(drop(fresh(), 0, dur('quarter'), 'C5'), 0, dur('quarter'), 'E5');
    expect(bar(s)[0]).toBe('C5+E5:quarter');
  });

  it('puts a different length on a note into the second voice, and adds to a chord there', () => {
    const first = drop(fresh(), 0, dur('quarter'), 'C5');
    const s = drop(drop(first, 0, dur('half'), 'G5'), 0, dur('half'), 'E5');
    expect(bar(s)[0]).toBe('C5:quarter');
    expect(bar(s, 2)[0]).toBe('G5+E5:half');
  });

  it('shortens the note before when the new one starts inside it', () => {
    const before = drop(fresh(), 0, dur('half'), 'C5');
    const s = drop(before, 960, dur('quarter'), 'E5');
    expect(bar(s).slice(0, 2)).toEqual(['C5:quarter', 'E5:quarter']);
    expect(notesDisturbed(before, s)).toBe(true);
  });

  it('keeps what sticks out of the note after', () => {
    const before = drop(fresh(), 960, dur('half'), 'G5');
    const s = drop(before, 0, dur('half'), 'C5', false);
    expect(bar(s).slice(0, 2)).toEqual(['C5:half', 'G5:quarter']);
  });

  it('splits a long note around one dropped in the middle', () => {
    const s = drop(drop(fresh(), 0, dur('whole'), 'C5'), 960, dur('quarter'), 'E5');
    expect(bar(s)).toEqual(['C5:quarter', 'E5:quarter', 'C5:half']);
  });

  it('runs over the barline, taking the place of notes in the next bar', () => {
    const before = drop(fresh(), 0, dur('quarter'), 'G5', false, 1);
    const s = drop(before, 2880, dur('half'), 'C5');
    expect(bar(s).at(-1)).toBe('C5:quarter~');
    expect(bar(s, 1, 1)[0]).toBe('C5:quarter');
    expect(s.measures[1]!.voices[voiceKey(V)]!.reduce((t, e) => t + eventTicks(e), 0)).toBe(3840);
  });
});
