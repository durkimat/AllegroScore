import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScoreFromTemplate, createSequentialIds, parseMusicXml, writeMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { addMetronome, buildPlayback, encodeWav, pulses } from './index';

function tune(time = { beats: 4, beatType: 4 }, pickup?: number): Score {
  let s = createScoreFromTemplate('melody', { title: 'T', bars: 2, time, key: { fifths: 0, mode: 'major' }, tempoBpm: 120 }, createSequentialIds());
  if (pickup) s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[0]!.id, patch: { length: pickup } });
  const part = s.parts[0]!.id;
  const r = applyNotation(s, `#allegro 0.2\nm2\n${part}: C4q`.concat(time.beatType === 4 ? ' Rq Rh' : ' Rq Re'), { nextId: createSequentialIds(50), range: { fromMeasure: 1, toMeasure: 1, staves: [{ part, staff: 0 }] } });
  return r.errors.length ? s : applyCommand(s, { type: 'batch', commands: r.commands });
}
const clicks = (pb: { notes: { sound: string; startSec: number; midi: number }[] }) => pb.notes.filter((n) => n.sound === 'click').map((n) => [Number(n.startSec.toFixed(3)), n.midi]);

describe('metronome', () => {
  it('counts beats, in dotted beats for compound time', () => {
    expect([pulses(4, 4), pulses(3, 4), pulses(6, 8), pulses(9, 8), pulses(7, 8), pulses(3, 8)]).toEqual([4, 3, 2, 3, 7, 3]);
  });
  it('clicks on every beat with the first of each bar accented', () => {
    const s = tune();
    const pb = addMetronome(s, buildPlayback(s), { clicks: true });
    expect(clicks(pb)).toEqual([[0, 96], [0.5, 89], [1, 89], [1.5, 89], [2, 96], [2.5, 89], [3, 89], [3.5, 89]]);
  });
  it('counts a bar in, and moves the music after it', () => {
    const s = tune();
    const plain = buildPlayback(s);
    const pb = addMetronome(s, plain, { countIn: true });
    expect(clicks(pb)).toEqual([[0, 96], [0.5, 89], [1, 89], [1.5, 89]]);
    expect(pb.bars[0]!.startSec).toBe(2);
    expect(pb.totalSeconds).toBeCloseTo(plain.totalSeconds + 2);
    expect(pb.notes.find((n) => n.sound !== 'click')!.startSec).toBeCloseTo(plain.notes[0]!.startSec + 2);
    // at half speed the count is half as fast too
    expect(clicks(addMetronome(s, buildPlayback(s, { tempoScale: 0.5 }), { countIn: true }))[1]).toEqual([1, 89]);
  });
  it('lets a pick-up land where the count expects it', () => {
    const s = tune({ beats: 4, beatType: 4 }, 960); // one beat of pick-up: count 1 2 3 4, 1 2 3, then the pick-up on 4
    const pb = addMetronome(s, buildPlayback(s), { countIn: true, clicks: true });
    expect(pb.bars[0]!.startSec).toBeCloseTo(3.5);
    expect(clicks(pb).slice(0, 8).map((c) => c[1])).toEqual([96, 89, 89, 89, 96, 89, 89, 89]);
  });
});

describe('WAV', () => {
  it('writes a 16-bit stereo file, clipping what is too loud', () => {
    const w = encodeWav([Float32Array.from([0, 1, -2]), Float32Array.from([0.5, -1, 0])], 44100);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.subarray(0, 4), ...w.subarray(8, 12))).toBe('RIFFWAVE');
    expect(w.length).toBe(44 + 12);
    expect(v.getUint32(24, true)).toBe(44100);
    expect([v.getInt16(44, true), v.getInt16(48, true), v.getInt16(50, true), v.getInt16(52, true)]).toEqual([0, 32767, -32768, -32768]);
  });
});

describe('playing instructions', () => {
  const texts = (instrument: string, sound: string, words: (string | undefined)[]) => {
    let s = createScoreFromTemplate('melody', { title: 'P', bars: 1, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }, createSequentialIds());
    const part = s.parts[0]!.id;
    const r = applyNotation(s, `#allegro 0.2\nm1\n${part}: C4q D4q E4q F4q`, { nextId: createSequentialIds(50), range: { fromMeasure: 0, toMeasure: 0, staves: [{ part, staff: 0 }] } });
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    s = { ...s, parts: s.parts.map((p) => ({ ...p, name: instrument, sound })) };
    Object.values(s.measures[0]!.voices)[0]!.forEach((e, i) => { if (words[i]) e.text = words[i]!; });
    return buildPlayback(s).notes.map((n) => n.sound);
  };
  it('plays pizz. until arco on strings, and a muted trumpet under con sord.', () => {
    expect(texts('Violin', 'violin', [undefined, 'pizz.', undefined, 'arco'])).toEqual(['violin', 'pizzicato-strings', 'pizzicato-strings', 'violin']);
    expect(texts('Trumpet', 'trumpet', ['con sord.', undefined, 'senza sord.'])).toEqual(['muted-trumpet', 'muted-trumpet', 'trumpet', 'trumpet']);
    expect(texts('Flute', 'flute', ['pizz.'])).toEqual(['flute', 'flute', 'flute', 'flute']);
    expect(texts('Violin', 'violin', ['dolce'])).toEqual(['violin', 'violin', 'violin', 'violin']);
  });
});

describe('breath marks and caesuras', () => {
  const notes = (mark?: 'breath' | 'caesura') => {
    let s = createScoreFromTemplate('melody', { title: 'B', bars: 1, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' }, tempoBpm: 120 }, createSequentialIds());
    const part = s.parts[0]!.id;
    const r = applyNotation(s, `#allegro 0.2\nm1\n${part}: C4q D4q E4q F4q`, { nextId: createSequentialIds(50), range: { fromMeasure: 0, toMeasure: 0, staves: [{ part, staff: 0 }] } });
    s = applyCommand(s, { type: 'batch', commands: r.commands });
    if (mark) Object.values(s.measures[0]!.voices)[0]![1]!.articulations = [mark];
    const pb = buildPlayback(s);
    return { s, list: pb.notes.map((n) => [n.startSec, n.endSec]), total: pb.totalSeconds };
  };
  it('a breath shortens the note before it; a caesura also stops the music for about a beat', () => {
    const plain = notes().list;
    const breath = notes('breath').list;
    expect(breath[1]![1]!).toBeLessThan(plain[1]![1]!);
    expect(breath[2]![0]).toBeCloseTo(plain[2]![0]!);
    const stop = notes('caesura');
    expect(stop.list[2]![0]! - plain[2]![0]!).toBeCloseTo(0.5);
    expect(stop.list[1]![1]!).toBeLessThan(plain[2]![0]!);
  });
  it('are saved in MusicXML and read back', () => {
    for (const mark of ['breath', 'caesura'] as const) {
      const xml = writeMusicXml(notes(mark).s);
      expect(xml).toContain(mark === 'breath' ? '<breath-mark/>' : '<caesura/>');
      expect(Object.values(parseMusicXml(xml, createSequentialIds()).score.measures[0]!.voices)[0]![1]!.articulations).toEqual([mark]);
    }
  });
});
