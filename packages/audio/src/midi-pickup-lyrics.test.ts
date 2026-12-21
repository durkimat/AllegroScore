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

const meta = (tick: number, type: number, text: string): number[] => [tick, 0xff, type, text.length, ...[...text].map((c) => c.charCodeAt(0))];
const events = (s: Score) => s.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length);

describe('lyrics, loudness and instrument changes in MIDI', () => {
  const tune: [number, number, number, number][] = [0, 1, 2, 3].map((i) => [i * 480, 480, 0x90, 60 + i]);
  it('sets lyrics under the melody, joining syllables marked by spaces', () => {
    const { score, warnings } = parseMidi(smfOf(tune, [meta(0, 5, 'Hap'), meta(480, 5, 'py '), meta(960, 5, 'birth'), meta(1440, 5, 'day ')]), createSequentialIds());
    expect(events(score).map((e) => `${e.lyrics[1]!.text}:${e.lyrics[1]!.syllabic}`)).toEqual(['Hap:begin', 'py:end', 'birth:begin', 'day:end']);
    expect(warnings.some((w) => /Lyrics were found/.test(w))).toBe(true);
  });
  it('reads karaoke text events and hyphenated syllables, and ignores plain text that is not lyrics', () => {
    const kar = parseMidi(smfOf(tune, [meta(0, 1, '@KMIDI KARAOKE FILE'), meta(0, 1, 'Glo-'), meta(480, 1, 'ri-'), meta(960, 1, 'a'), meta(1440, 1, '/in')]), createSequentialIds()).score;
    expect(events(kar).map((e) => e.lyrics[1]?.text)).toEqual(['Glo', 'ri', 'a', 'in']);
    const plain = parseMidi(smfOf(tune, [meta(0, 1, 'made with a sequencer')]), createSequentialIds()).score;
    expect(events(plain).every((e) => e.lyrics[1] === undefined)).toBe(true);
  });
  it('adds dynamics only when the playing strength really changes', () => {
    const bytes = (soft: number, loud: number) => {
      const notes: [number, number, number, number][] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i * 480, 480, 0x90, 60 + (i % 3)]);
      const b = smfOf(notes);
      let n = 0;
      for (let i = 0; i + 2 < b.length; i++) if (b[i] === 0x90 && b[i + 2] === 80) b[i + 2] = n++ < 4 ? soft : loud;
      return b;
    };
    const changing = events(parseMidi(bytes(45, 100), createSequentialIds()).score);
    expect(changing.map((e) => e.dynamic ?? '-')).toEqual(['p', '-', '-', '-', 'f', '-', '-', '-']);
    expect(events(parseMidi(bytes(80, 84), createSequentialIds()).score).some((e) => e.dynamic)).toBe(false);
  });
  it('notes a change of instrument above the staff', () => {
    const { score } = parseMidi(smfOf(tune, [[0, 0xc0, 0], [960, 0xc0, 73]]), createSequentialIds());
    expect(events(score).map((e) => e.text ?? '-')).toEqual(['-', '-', 'to Flute', '-']);
  });
});
