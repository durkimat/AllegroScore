import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScoreFromTemplate, createSequentialIds, eventTicks, parseMidi, toMidi, validateScore } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { exportMidi } from './index';
import { smfOf } from './smf-helper';

const barNotes = (s: Score, m: number) => Object.values(s.measures[m]!.voices).flat().map((e) => `${e.pitches.length ? toMidi(e.pitches[0]!) : 'r'}:${eventTicks(e)}`);

describe('pick-up bars in MIDI', () => {
  it('writes a long opening silence as a pick-up bar, without moving any barline', () => {
    // 4/4, first note on beat 4 (file ticks 1440), then a full bar
    const bytes = smfOf([[1440, 480, 0x90, 67], [1920, 1920, 0x90, 72]]);
    const { score, warnings } = parseMidi(bytes, createSequentialIds());
    expect(validateScore(score)).toEqual([]);
    expect(score.measures[0]!.length).toBe(960);
    expect(barNotes(score, 0)).toEqual(['67:960']);
    expect(barNotes(score, 1)).toEqual(['72:3840']);
    expect(warnings.some((w) => /pick-up bar/.test(w))).toBe(true);
  });
  it('keeps a short rest at the start of an ordinary first bar', () => {
    const { score } = parseMidi(smfOf([[480, 1440, 0x90, 67], [1920, 1920, 0x90, 72]]), createSequentialIds());
    expect(score.measures[0]!.length).toBeUndefined();
    expect(barNotes(score, 0)[0]).toBe('r:960');
  });
  it('reads a short opening time signature as a pick-up', () => {
    const bytes = smfOf([[0, 480, 0x90, 67], [480, 1920, 0x90, 72]], [[0, 0xff, 0x58, 4, 1, 2, 24, 8], [480, 0xff, 0x58, 4, 4, 2, 24, 8]]);
    const { score } = parseMidi(bytes, createSequentialIds());
    expect(validateScore(score)).toEqual([]);
    expect(score.measures[0]!.length).toBe(960);
    expect(score.measures[0]!.time).toEqual({ beats: 4, beatType: 4 });
    expect(score.measures).toHaveLength(2);
  });
  it('survives a round trip through this program\'s own MIDI export', () => {
    let s = createScoreFromTemplate('melody', { title: 'Up', bars: 3, key: { fifths: 0, mode: 'major' }, tempoBpm: 90 }, createSequentialIds());
    s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[0]!.id, patch: { length: 960 } });
    const part = s.parts[0]!.id;
    const r = applyNotation(s, `#allegro 0.2\nm1\n${part}: G4q\nm2\n${part}: C5q D5q E5q F5q\nm3\n${part}: G5w`, { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: 2, staves: [{ part, staff: 0 }] } });
    expect(r.errors).toEqual([]);
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    const back = parseMidi(exportMidi(s), createSequentialIds(900)).score;
    expect(back.measures).toHaveLength(3);
    expect(back.measures[0]!.length).toBe(960);
    expect([0, 1, 2].map((m) => barNotes(back, m))).toEqual([0, 1, 2].map((m) => barNotes(s, m)));
  });
});
