import { describe, expect, it } from 'vitest';
import { MidiImportError, applyCommand, applyNotation, createScoreFromTemplate, createSequentialIds, eventTicks, parseMidi, toMidi, validateScore, writeMusicXml, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { exportMidi } from './index';

function piece(): Score {
  const s = createScoreFromTemplate('satb', { title: 'Round trip', bars: 3, key: { fifths: -1, mode: 'major' }, tempoBpm: 96 }, createSequentialIds());
  const r = applyNotation(s, '#allegro 0.2\nm1\nS: F5h A5h\nA: C5w\nT: A3w\nB: F2w\nm2\nS: Bb5h A5h\nA: D5w\nT: Bb3w\nB: Bb2w\nm3\nS: A5w\nA: C5w\nT: F3w\nB: F2w', {
    nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: 2, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) },
  });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}

const notesOf = (s: Score, part: string) =>
  s.measures.flatMap((m) => Object.entries(m.voices).filter(([k]) => k.startsWith(`${part}:`)).flatMap(([, ev]) => ev)).filter((e) => e.pitches.length > 0).map((e) => ({ midi: e.pitches.map(toMidi), ticks: eventTicks(e) }));

describe('MIDI import', () => {
  it('reads back what exportMidi wrote: parts, pitches, lengths, key, time and tempo', () => {
    const original = piece();
    const { score, warnings } = parseMidi(exportMidi(original), createSequentialIds(2000), { title: 'Back' });
    expect(validateScore(score)).toEqual([]);
    expect(score.title).toBe('Back');
    expect(score.parts).toHaveLength(4);
    expect(score.measures).toHaveLength(3);
    expect(score.measures[0]!.key).toEqual({ fifths: -1, mode: 'major' });
    expect(score.measures[0]!.time).toEqual({ beats: 4, beatType: 4 });
    expect(score.measures[0]!.tempo?.bpm).toBe(96);
    original.parts.forEach((p, i) => {
      const orig = notesOf(original, p.id);
      const got = notesOf(score, `P${i + 1}`);
      expect(got).toEqual(orig);
    });
    expect(warnings.some((w) => /check the spelling/.test(w))).toBe(true);
    // and it can be saved as MusicXML and read again
    expect(parseMusicXml(writeMusicXml(score), createSequentialIds(9000)).score.parts).toHaveLength(4);
  });
  it('spells notes for the key (flats in F major)', () => {
    const { score } = parseMidi(exportMidi(piece()), createSequentialIds(2000));
    const names = score.measures.flatMap((m) => Object.values(m.voices).flat()).flatMap((e) => e.pitches).map((p) => `${p.step}${p.alter}`);
    expect(names).toContain('B-1');
    expect(names).not.toContain('A1');
  });
  it('rejects things that are not MIDI files, truncated files and files without notes', () => {
    expect(() => parseMidi(Uint8Array.from([1, 2, 3, 4]), createSequentialIds())).toThrow(MidiImportError);
    const good = exportMidi(piece());
    expect(() => parseMidi(good.slice(0, 60), createSequentialIds())).toThrow(MidiImportError);
    const empty = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x03, 0xc0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0]);
    expect(() => parseMidi(empty, createSequentialIds())).toThrow(/no notes/);
  });
  it('puts a wide line with chords on a treble and a bass staff, and makes the drum channel a drum part', () => {
    // one track, channel 0: C3 + E3 + G4 chord for a bar; channel 9: a kick
    const ev = (d: number, ...b: number[]) => [d, ...b];
    const body = [
      ...ev(0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20),
      ...ev(0, 0x90, 48, 80), ...ev(0, 0x90, 52, 80), ...ev(0, 0x90, 67, 80), ...ev(0, 0x90, 84, 80), ...ev(0, 0x99, 36, 90),
      ...ev(0x83, 0x60, 0x80, 48, 0), ...ev(0, 0x80, 52, 0), ...ev(0, 0x80, 67, 0), ...ev(0, 0x80, 84, 0), ...ev(0, 0x89, 36, 0),
      ...ev(0, 0xff, 0x2f, 0),
    ];
    const bytes = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, body.length, ...body]);
    const { score, warnings } = parseMidi(bytes, createSequentialIds());
    expect(score.parts).toHaveLength(2);
    expect(score.parts[0]!.staves.map((s) => s.clef)).toEqual(['treble', 'bass']);
    expect(score.parts[1]!.sound).toBe('drums');
    expect(warnings.some((w) => /drum hit/.test(w))).toBe(true);
    expect(score.measures[0]!.tempo?.bpm).toBe(120);
  });
  it('fills the start of a bar with a rest and ties a note across the barline', () => {
    const vl = (n: number) => (n < 128 ? [n] : [(n >> 7) | 0x80, n & 0x7f]);
    // division 480: bar = 1920 ticks. C5 from tick 960 to 2880.
    const body = [...vl(0), 0xc0, 73, ...vl(960), 0x90, 72, 80, ...vl(1920), 0x80, 72, 0, ...vl(0), 0xff, 0x2f, 0];
    const bytes = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, body.length, ...body]);
    const { score } = parseMidi(bytes, createSequentialIds());
    expect(score.measures).toHaveLength(2);
    expect(score.parts[0]!.sound).toBe('flute');
    const v = (i: number) => Object.values(score.measures[i]!.voices)[0]!;
    expect(v(0).map((e) => [e.pitches.length, e.duration.base, e.tieToNext])).toEqual([[0, 'half', false], [1, 'half', true]]);
    expect(v(1).map((e) => [e.pitches.length, e.duration.base, e.tieToNext])).toEqual([[1, 'half', false], [0, 'half', false]]);
    expect(validateScore(score)).toEqual([]);
  });
});
