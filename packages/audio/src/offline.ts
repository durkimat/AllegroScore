import { createInstrument, createMaster } from './synth';
import type { Instrument } from './synth';
import type { Playback } from './playback';
import type { SampleLibrary } from './sampler';

/**
 * Renders a playback to an audio buffer faster than real time, using the same voices as live playback.
 * Used for tests (checking pitch and timing) and later for audio export.
 */
export async function renderOffline(playback: Playback, options: { sampleRate?: number; tail?: number; reverb?: number; library?: SampleLibrary } = {}): Promise<AudioBuffer> {
  const sampleRate = options.sampleRate ?? 22050;
  const tail = options.tail ?? 1.5;
  const length = Math.max(1, Math.ceil((playback.totalSeconds + tail) * sampleRate));
  const ctx = new OfflineAudioContext(2, length, sampleRate);
  const master = createMaster(ctx, { reverb: options.reverb ?? 0 });
  master.output.connect(ctx.destination);
  const instruments = new Map<string, Instrument>();
  for (const n of playback.notes) {
    let inst = options.library?.instrument(n.sound) ?? instruments.get(n.sound);
    if (!inst) instruments.set(n.sound, (inst = createInstrument(n.sound)));
    inst.play(ctx, master.input, { midi: n.midi, velocity: n.velocity, start: n.startSec, end: n.endSec, ...(n.vowel ? { vowel: n.vowel } : {}) });
  }
  return ctx.startRendering();
}

/**
 * Signal strength at a frequency over a time window (Goertzel algorithm), for checking that a rendered note has the expected pitch.
 * Returns a relative power; compare values for different frequencies over the same window.
 */
export function tonePower(buffer: AudioBuffer, hz: number, fromSec: number, toSec: number): number {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const a = Math.max(0, Math.floor(fromSec * sr));
  const b = Math.min(data.length, Math.floor(toSec * sr));
  const w = (2 * Math.PI * hz) / sr;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = a; i < b; i++) {
    const s0 = data[i]! + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return (s1 * s1 + s2 * s2 - coeff * s1 * s2) / Math.max(1, b - a);
}
