import { describe, expect, it } from 'vitest';
import { applyCommand, arrangeForInstruments, bestOctaveShift, createScore, createSequentialIds, dur, makeEvent, parsePitch, parseMusicXml, writeMusicXml, validateScore, toMidi } from './index';
import type { Score } from './index';

function source(): Score {
  const nextId = createSequentialIds();
  let s = createScore({ title: 'Src', parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }], measures: 3, key: { fifths: -2, mode: 'major' } }, nextId);
  const add = (mi: number, p: string, d: 'whole' | 'half' = 'whole', tie = false) => {
    const e = makeEvent(nextId, dur(d), [parsePitch(p)], tie);
    e.lyrics[1] = { text: 'la', syllabic: 'single' };
    s = applyCommand(s, { type: 'insertEvent', measureId: s.measures[mi]!.id, voice: { part: 'S', staff: 0, voice: 1 }, event: e });
  };
  add(0, 'Bb4'); add(1, 'C5'); add(2, 'D5', 'whole', true);
  return s;
}

describe('bestOctaveShift', () => {
  const tuba = { low: toMidi(parsePitch('D1')), high: toMidi(parsePitch('F4')), comfortLow: toMidi(parsePitch('F1')), comfortHigh: toMidi(parsePitch('D4')) };
  it('moves a soprano line down into tuba range', () => {
    const shift = bestOctaveShift([toMidi(parsePitch('Bb4')), toMidi(parsePitch('D5'))], tuba);
    expect(shift).toBeLessThan(0);
  });
  it('leaves a line that already fits alone', () => {
    expect(bestOctaveShift([toMidi(parsePitch('C3')), toMidi(parsePitch('G3'))], tuba)).toBe(0);
  });
});

describe('arrangeForInstruments', () => {
  it('copies bars, key and notes, moves to a clarinet range and keeps the source untouched', () => {
    const src = source();
    const before = JSON.stringify(src);
    const { score, report } = arrangeForInstruments(src, { title: 'For clarinet', fromMeasure: 0, toMeasure: 2, lines: [{ instrument: 'clarinet', from: { part: 'S', staff: 0 } }] }, createSequentialIds(900));
    expect(JSON.stringify(src)).toBe(before);
    expect(validateScore(score)).toEqual([]);
    expect(score.parts[0]!.instrument).toBe('clarinet');
    expect(score.parts[0]!.transpose).toEqual({ steps: -1, semitones: -2 });
    expect(score.measures).toHaveLength(3);
    expect(score.measures[0]!.key).toEqual({ fifths: -2, mode: 'major' });
    expect(report[0]!.outsideRange).toBe(0);
    // clarinet is not a singer: lyrics are dropped and said so
    expect(Object.values(score.measures[0]!.voices).flat()[0]!.lyrics).toEqual({});
    expect(report[0]!.lyricsDropped).toBe(true);
    // the last note's tie ran out of the region
    expect(Object.values(score.measures[2]!.voices).flat()[0]!.tieToNext).toBe(false);
    // writes as written pitch (C5 + major second above Bb4)
    expect(writeMusicXml(score)).toContain('<transpose>');
    expect(parseMusicXml(writeMusicXml(score), createSequentialIds(2000)).score.parts[0]!.transpose).toBeDefined();
  });
  it('honours a forced octave and numbers duplicate instruments', () => {
    const { score, report } = arrangeForInstruments(source(), {
      title: 'Two', fromMeasure: 1, toMeasure: 2,
      lines: [{ instrument: 'flute', from: { part: 'S', staff: 0 }, octave: 1 }, { instrument: 'flute', from: { part: 'S', staff: 0 }, octave: 0 }],
    }, createSequentialIds(900));
    expect(score.parts.map((p) => p.id)).toEqual(['Fl', 'Fl2']);
    expect(score.parts[1]!.name).toBe('Flute 2');
    expect(report[0]!.octaveShift).toBe(1);
    expect(score.measures).toHaveLength(2);
  });
  it('reports notes that no octave can fit', () => {
    const { report } = arrangeForInstruments(source(), { title: 'x', fromMeasure: 0, toMeasure: 2, lines: [{ instrument: 'tuba', from: { part: 'S', staff: 0 }, octave: 0 }] }, createSequentialIds(900));
    expect(report[0]!.outsideRange).toBeGreaterThan(0);
    expect(report[0]!.remarks.join(' ')).toMatch(/outside what the instrument can play/);
  });
  it('rejects an unknown part', () => {
    expect(() => arrangeForInstruments(source(), { title: 'x', fromMeasure: 0, toMeasure: 0, lines: [{ instrument: 'flute', from: { part: 'Z', staff: 0 } }] }, createSequentialIds())).toThrow(/Unknown source part/);
  });
});
