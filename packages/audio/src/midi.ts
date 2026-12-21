import { TICKS_PER_QUARTER, keyAt, soundInfo, soundOf, timeAt } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { buildPlayback } from './playback';
import type { PlaybackOptions } from './playback';

/** Ticks per quarter note in the file: the same as the score's own tick resolution, so no rounding is needed. */
export const MIDI_DIVISION = 960;

const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];

/** Variable-length quantity (7 bits per byte, high bit set on all but the last). */
export function vlq(n: number): number[] {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Invalid delta time ${n}`);
  const out = [n & 0x7f];
  let v = n >>> 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return out;
}

const text = (s: string) => Array.from(new TextEncoder().encode(s));

interface MidiEvent {
  tick: number;
  /** Lower sorts first at the same tick: meta before note-off before note-on. */
  order: number;
  bytes: number[];
}

function track(events: MidiEvent[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let last = 0;
  for (const e of sorted) {
    body.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  body.push(...vlq(0), 0xff, 0x2f, 0x00); // end of track
  return [...text('MTrk'), ...u32(body.length), ...body];
}

/** MIDI channels run 0-15 and channel 9 is percussion, so parts skip it (parts beyond 15 share channels). */
export const channelFor = (partIndex: number): number => {
  const c = partIndex % 15;
  return c >= 9 ? c + 1 : c;
};

/** The time signature that fits a pick-up bar exactly, if this is one and such a signature exists. */
function pickupTime(score: Score, bar: number): { beats: number; beatType: number } | undefined {
  const length = bar === 0 ? score.measures[0]?.length : undefined;
  if (length === undefined) return undefined;
  for (let beatType = timeAt(score, 0).beatType; beatType <= 32; beatType *= 2) {
    const beats = (length * beatType) / (TICKS_PER_QUARTER * 4);
    if (Number.isInteger(beats) && beats >= 1) return { beats, beatType };
  }
  return undefined;
}

/**
 * Writes the score as a Standard MIDI File (format 1): a conductor track (title, tempo, time and key signatures) and one track per
 * instrument, with repeats played out as they sound. Fermata pauses are not representable and are left out.
 */
export function exportMidi(score: Score, options: Omit<PlaybackOptions, 'tempoScale'> = {}): Uint8Array {
  const pb = buildPlayback(score, { ...options, tempoScale: 1 });
  const conductor: MidiEvent[] = [{ tick: 0, order: 0, bytes: [0xff, 0x03, ...vlq(text(score.title).length), ...text(score.title)] }];
  for (const t of pb.tempos) {
    const us = Math.round(60_000_000 / t.bpm);
    conductor.push({ tick: t.tick, order: 1, bytes: [0xff, 0x51, 0x03, (us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff] });
  }
  let lastTime = '';
  let lastKey = '';
  for (const b of pb.bars) {
    // a pick-up bar is written with a short time signature of its own (then the real one), which is how other programs show it in MIDI
    const t = pickupTime(score, b.bar) ?? timeAt(score, b.bar);
    const tk = `${t.beats}/${t.beatType}`;
    if (tk !== lastTime) {
      lastTime = tk;
      conductor.push({ tick: b.startTick, order: 2, bytes: [0xff, 0x58, 0x04, t.beats, Math.round(Math.log2(t.beatType)), 24, 8] });
    }
    const k = keyAt(score, b.bar);
    const kk = `${k.fifths}${k.mode}`;
    if (kk !== lastKey) {
      lastKey = kk;
      conductor.push({ tick: b.startTick, order: 2, bytes: [0xff, 0x59, 0x02, k.fifths & 0xff, k.mode === 'minor' ? 1 : 0] });
    }
  }

  const tracks: number[][] = [track(conductor)];
  score.parts.forEach((part, pi) => {
    const notes = pb.notes.filter((n) => n.partId === part.id);
    if (notes.length === 0) return;
    const drums = soundOf(part) === 'drums';
    const ch = drums ? 9 : channelFor(pi);
    const info = soundInfo(soundOf(part));
    const events: MidiEvent[] = [{ tick: 0, order: 0, bytes: [0xff, 0x03, ...vlq(text(part.name).length), ...text(part.name)] }];
    if (!drums) events.push({ tick: 0, order: 1, bytes: [0xc0 | ch, ((info?.program ?? 1) - 1) & 0x7f] });
    for (const n of notes) {
      events.push({ tick: n.startTick, order: 3, bytes: [0x90 | ch, n.midi & 0x7f, n.velocity & 0x7f] });
      events.push({ tick: Math.max(n.endTick, n.startTick + 1), order: 2, bytes: [0x80 | ch, n.midi & 0x7f, 0] });
    }
    tracks.push(track(events));
  });

  const header = [...text('MThd'), ...u32(6), ...u16(1), ...u16(tracks.length), ...u16(MIDI_DIVISION)];
  return Uint8Array.from([...header, ...tracks.flat()]);
}
