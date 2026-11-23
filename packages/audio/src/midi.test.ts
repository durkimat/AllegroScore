import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createScoreFromTemplate, createSequentialIds } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { MIDI_DIVISION, channelFor, exportMidi, vlq } from './index';

/** A minimal Standard MIDI File reader, enough to check what we wrote. */
function readMidi(bytes: Uint8Array) {
  let p = 0;
  const str = (n: number) => String.fromCharCode(...bytes.slice(p, (p += n)));
  const u8 = () => bytes[p++]!;
  const u16 = () => (u8() << 8) | u8();
  const u32 = () => ((u8() << 24) | (u8() << 16) | (u8() << 8) | u8()) >>> 0;
  const vl = () => { let v = 0; let b: number; do { b = u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('no header');
  expect(u32()).toBe(6);
  const format = u16(); const ntracks = u16(); const division = u16();
  const tracks: { events: { tick: number; kind: string; data: number[] }[] }[] = [];
  for (let t = 0; t < ntracks; t++) {
    if (str(4) !== 'MTrk') throw new Error('no track');
    const len = u32(); const end = p + len; let tick = 0; let running = 0;
    const events: { tick: number; kind: string; data: number[] }[] = [];
    while (p < end) {
      tick += vl();
      let status = u8();
      if (status < 0x80) { p--; status = running; } else running = status;
      if (status === 0xff) { const type = u8(); const l = vl(); const data = Array.from(bytes.slice(p, p + l)); p += l; events.push({ tick, kind: `meta${type.toString(16)}`, data }); }
      else { const hi = status & 0xf0; const n = hi === 0xc0 || hi === 0xd0 ? 1 : 2; const data = [status & 0x0f, ...Array.from(bytes.slice(p, p + n))]; p += n; events.push({ tick, kind: hi === 0x90 ? 'on' : hi === 0x80 ? 'off' : hi === 0xc0 ? 'program' : 'other', data }); }
    }
    expect(p).toBe(end);
    tracks.push({ events });
  }
  return { format, ntracks, division, tracks };
}

const nextId = createSequentialIds(100);
function choirScore(): Score {
  let s = createScoreFromTemplate('satb', { title: 'Test piece', bars: 3, key: { fifths: 2, mode: 'major' }, tempoBpm: 90 }, createSequentialIds());
  s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[0]!.id, patch: { repeatStart: true } });
  s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[1]!.id, patch: { repeatEnd: true } });
  const r = applyNotation(s, '#allegro 0.2\nm1\nS: F#5w\nA: A4w\nT: D4w\nB: D3w\nm2\nS: !f E5h D5h\nA: G4w\nT: B3w\nB: G2w', {
    nextId, range: { fromMeasure: 0, toMeasure: 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) },
  });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}

describe('variable-length quantities', () => {
  it('encodes the standard examples', () => {
    expect(vlq(0)).toEqual([0]);
    expect(vlq(0x7f)).toEqual([0x7f]);
    expect(vlq(0x80)).toEqual([0x81, 0x00]);
    expect(vlq(0x3fff)).toEqual([0xff, 0x7f]);
    expect(vlq(0x4000)).toEqual([0x81, 0x80, 0x00]);
    expect(() => vlq(-1)).toThrow();
  });
  it('skips the percussion channel', () => {
    expect([0, 8, 9, 10, 14, 15].map(channelFor)).toEqual([0, 8, 10, 11, 15, 0]);
  });
});

describe('exportMidi', () => {
  const midi = readMidi(exportMidi(choirScore()));

  it('is a format-1 file with a conductor track and a track per sounding part', () => {
    expect(midi.format).toBe(1);
    expect(midi.division).toBe(MIDI_DIVISION);
    expect(midi.ntracks).toBe(5); // conductor + S A T B
  });

  it('carries title, tempo, time and key in the conductor track', () => {
    const c = midi.tracks[0]!.events;
    expect(String.fromCharCode(...c.find((e) => e.kind === 'meta3')!.data)).toBe('Test piece');
    const us = c.find((e) => e.kind === 'meta51')!.data;
    expect((us[0]! << 16) | (us[1]! << 8) | us[2]!).toBe(Math.round(60_000_000 / 90));
    expect(c.find((e) => e.kind === 'meta58')!.data.slice(0, 2)).toEqual([4, 2]); // 4/4
    expect(c.find((e) => e.kind === 'meta59')!.data).toEqual([2, 0]); // two sharps, major
  });

  it('each part has its name, a choir program on its own channel, and balanced note on/off', () => {
    const soprano = midi.tracks[1]!.events;
    expect(String.fromCharCode(...soprano.find((e) => e.kind === 'meta3')!.data)).toBe('Soprano');
    expect(soprano.find((e) => e.kind === 'program')!.data).toEqual([0, 52]); // channel 0, GM program 53 (zero-based 52)
    expect(midi.tracks[2]!.events.find((e) => e.kind === 'program')!.data[0]).toBe(1);
    for (const t of midi.tracks.slice(1)) {
      expect(t.events.filter((e) => e.kind === 'on')).toHaveLength(t.events.filter((e) => e.kind === 'off').length);
    }
  });

  it('writes notes at the right ticks and pitches, with the repeat played twice', () => {
    const soprano = midi.tracks[1]!.events.filter((e) => e.kind === 'on');
    // bars 1-2 played twice: F#5 whole, E5 half, D5 half, then again
    expect(soprano.map((e) => e.data[1])).toEqual([78, 76, 74, 78, 76, 74]);
    expect(soprano.map((e) => e.tick)).toEqual([0, 3840, 3840 + 1920, 7680, 7680 + 3840, 7680 + 3840 + 1920]);
    expect(soprano[1]!.data[2]).toBe(92); // !f
  });

  it('a range export contains only those bars', () => {
    const only = readMidi(exportMidi(choirScore(), { fromBar: 1, toBar: 1 }));
    expect(only.tracks[1]!.events.filter((e) => e.kind === 'on').map((e) => e.tick)).toEqual([0, 1920]);
  });

  it('an empty score still produces a valid file', () => {
    const empty = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
    const m = readMidi(exportMidi(empty));
    expect(m.ntracks).toBe(1);
  });
});
