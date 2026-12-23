/**
 * A small built-in synthesiser. It uses only the Web Audio API (no samples), so it has no licence or download cost and runs everywhere.
 * The `Instrument` interface is the seam for better sounds later: sampled instruments can implement it and replace these voices.
 */

import type { Vowel } from './vowels';

export interface VoiceParams {
  /** MIDI note number. */
  midi: number;
  /** 1-127. */
  velocity: number;
  /** Context time (seconds) the note starts and ends sounding. */
  start: number;
  end: number;
  /** What a singer is singing on this note; the built-in choir shapes its sound to it. */
  vowel?: Vowel;
}

export interface Instrument {
  /** Schedules one note into `out`. Everything it creates must stop on its own after `end` plus a short release. */
  play(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams): void;
}

export const freq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
const amp = (velocity: number): number => Math.pow(velocity / 127, 1.4) * 0.22;

/** Attack/sustain/release gain envelope. Returns the node to connect from. */
function envelope(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams, level: number, attack: number, release: number): GainNode {
  const g = ctx.createGain();
  const t0 = p.start;
  const hold = Math.max(p.end, t0 + attack + 0.01);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(level, t0 + attack);
  g.gain.setValueAtTime(level, hold);
  g.gain.exponentialRampToValueAtTime(0.0001, hold + release);
  g.connect(out);
  return g;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, f: number, detuneCents: number, start: number, stop: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.detune.value = detuneCents;
  o.start(start);
  o.stop(stop);
  return o;
}

/** A gentle vibrato that fades in after `delay` seconds. */
function vibrato(ctx: BaseAudioContext, targets: OscillatorNode[], p: VoiceParams, depthCents: number, rate = 5.4, delay = 0.25): void {
  const lfo = ctx.createOscillator();
  lfo.frequency.value = rate;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, p.start);
  depth.gain.linearRampToValueAtTime(depthCents, p.start + delay + 0.4);
  lfo.connect(depth);
  for (const t of targets) depth.connect(t.detune);
  lfo.start(p.start);
  lfo.stop(p.end + 1);
}

const periodicCache = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
function wave(ctx: BaseAudioContext, key: string, amps: number[]): PeriodicWave {
  let m = periodicCache.get(ctx);
  if (!m) periodicCache.set(ctx, (m = new Map()));
  let w = m.get(key);
  if (!w) {
    const real = new Float32Array(amps.length + 1);
    const imag = new Float32Array(amps.length + 1);
    amps.forEach((a, i) => (imag[i + 1] = a));
    w = ctx.createPeriodicWave(real, imag);
    m.set(key, w);
  }
  return w;
}

function additive(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams, partials: number[], level: number, attack: number, release: number, decayTau?: number): void {
  const f = freq(p.midi);
  const stop = p.end + release + 0.3;
  const env = envelope(ctx, out, p, level, attack, release);
  if (decayTau) {
    // Struck/plucked: the level decays on its own while the key is held.
    env.gain.cancelScheduledValues(p.start);
    env.gain.setValueAtTime(0.0001, p.start);
    env.gain.linearRampToValueAtTime(level, p.start + attack);
    env.gain.setTargetAtTime(level * 0.02, p.start + attack, decayTau);
    env.gain.setTargetAtTime(0.0001, Math.max(p.end, p.start + attack + 0.02), release / 3);
  }
  partials.forEach((a, i) => {
    if (a <= 0) return;
    const o = osc(ctx, 'sine', f * (i + 1) * (decayTau ? 1 + 0.00012 * i * i : 1), 0, p.start, stop);
    const g = ctx.createGain();
    g.gain.value = a;
    o.connect(g).connect(env);
  });
}

/** The three strongest resonances of each sung vowel: frequency, loudness and sharpness. */
const FORMANTS: Record<Vowel, [number, number, number][]> = {
  a: [[800, 1, 8], [1150, 0.55, 10], [2900, 0.25, 14]],
  e: [[420, 1, 8], [1900, 0.5, 12], [2700, 0.2, 14]],
  i: [[300, 1, 8], [2200, 0.45, 14], [2950, 0.25, 14]],
  o: [[480, 1, 8], [820, 0.6, 10], [2800, 0.15, 14]],
  u: [[350, 1, 8], [600, 0.5, 10], [2700, 0.1, 14]],
};

/** Evens the vowels out: narrower resonances pass less of the voice (measured over five pitches from G2 to F5). */
const VOWEL_LEVEL: Record<Vowel, number> = { a: 1, e: 1.15, i: 1.35, o: 1.15, u: 0.95 };

function formantChoir(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams, vowel: Vowel): void {
  const f = freq(p.midi);
  const stop = p.end + 0.6;
  const env = envelope(ctx, out, p, amp(p.velocity) * 0.95 * VOWEL_LEVEL[vowel], 0.09, 0.22);
  // Formant frequencies shift a little with the singer's range (bass vs soprano).
  const shift = Math.max(0.85, Math.min(1.2, 0.75 + (p.midi - 36) / 80));
  const oscs = [osc(ctx, 'sawtooth', f, -7, p.start, stop), osc(ctx, 'sawtooth', f, 7, p.start, stop), osc(ctx, 'sawtooth', f, 0, p.start, stop)];
  vibrato(ctx, oscs, p, 9, 5.3, 0.3);
  const mix = ctx.createGain();
  mix.gain.value = 0.55;
  for (const [cf, gain, q] of FORMANTS[vowel]) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = cf * shift;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain * 3;
    for (const o of oscs) o.connect(bp);
    bp.connect(g).connect(mix);
  }
  mix.connect(env);
}

function bowed(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams, brightness: number): void {
  const f = freq(p.midi);
  const stop = p.end + 0.7;
  const env = envelope(ctx, out, p, amp(p.velocity) * 0.9, 0.11, 0.2);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(9000, f * brightness + p.velocity * 12);
  lp.Q.value = 0.6;
  const oscs = [osc(ctx, 'sawtooth', f, -6, p.start, stop), osc(ctx, 'sawtooth', f, 6, p.start, stop)];
  vibrato(ctx, oscs, p, 12, 5.6, 0.35);
  for (const o of oscs) o.connect(lp);
  lp.connect(env);
}

function brass(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams, bright: number): void {
  const f = freq(p.midi);
  const stop = p.end + 0.5;
  const env = envelope(ctx, out, p, amp(p.velocity) * 0.8, 0.05, 0.12);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(f * 1.5, p.start);
  lp.frequency.linearRampToValueAtTime(Math.min(8000, f * bright), p.start + 0.12);
  const o = osc(ctx, 'sawtooth', f, 0, p.start, stop);
  o.connect(lp).connect(env);
}

function reed(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams, kind: 'clarinet' | 'oboe' | 'bassoon'): void {
  const f = freq(p.midi);
  const stop = p.end + 0.5;
  const env = envelope(ctx, out, p, amp(p.velocity) * 1.0, 0.04, 0.1);
  if (kind === 'clarinet') {
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave(ctx, 'clarinet', [1, 0, 0.55, 0, 0.3, 0, 0.18, 0, 0.1]));
    o.frequency.value = f;
    o.start(p.start);
    o.stop(stop);
    vibrato(ctx, [o], p, 5, 5, 0.5);
    o.connect(env);
    return;
  }
  const o = osc(ctx, 'sawtooth', f, 0, p.start, stop);
  const bp = ctx.createBiquadFilter();
  bp.type = kind === 'oboe' ? 'bandpass' : 'lowpass';
  bp.frequency.value = kind === 'oboe' ? Math.max(900, f * 2.5) : Math.max(500, f * 3);
  bp.Q.value = kind === 'oboe' ? 1.4 : 0.7;
  vibrato(ctx, [o], p, 7, 5.2, 0.4);
  o.connect(bp).connect(env);
}

function flute(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams): void {
  const f = freq(p.midi);
  const env = envelope(ctx, out, p, amp(p.velocity) * 1.1, 0.07, 0.12);
  const o1 = osc(ctx, 'sine', f, 0, p.start, p.end + 0.5);
  const o2 = osc(ctx, 'sine', f * 2, 0, p.start, p.end + 0.5);
  const g2 = ctx.createGain();
  g2.gain.value = 0.18;
  vibrato(ctx, [o1, o2], p, 8, 5.2, 0.4);
  o1.connect(env);
  o2.connect(g2).connect(env);
}

function guitar(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams): void {
  const f = freq(p.midi);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, p.start);
  env.gain.linearRampToValueAtTime(amp(p.velocity) * 1.3, p.start + 0.004);
  env.gain.setTargetAtTime(0.0001, p.start + 0.004, 0.55);
  env.connect(out);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(7000, f * 8), p.start);
  lp.frequency.setTargetAtTime(f * 2, p.start, 0.25);
  const o = osc(ctx, 'sawtooth', f, 0, p.start, p.start + 3);
  o.connect(lp).connect(env);
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 4242; // deterministic so renders are repeatable
    for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}

/** A plain stand-in for the General MIDI drum kit: bass drum and toms are falling tones, the rest are filtered noise. Only used when no sound bank is loaded. */
function drumHit(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams): void {
  const level = amp(p.velocity) * 2.2;
  const n = p.midi;
  const tom = (n >= 41 && n <= 50 && n !== 42 && n !== 44 && n !== 46 && n !== 49) || n === 35 || n === 36;
  const g = ctx.createGain();
  g.connect(out);
  if (tom) {
    const kick = n === 35 || n === 36;
    const f0 = kick ? 120 : 90 + (n - 41) * 22;
    const len = kick ? 0.28 : 0.35;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f0 * 1.8, p.start);
    o.frequency.exponentialRampToValueAtTime(f0, p.start + 0.06);
    g.gain.setValueAtTime(level * (kick ? 1.4 : 1), p.start);
    g.gain.exponentialRampToValueAtTime(0.0001, p.start + len);
    o.connect(g);
    o.start(p.start);
    o.stop(p.start + len + 0.02);
    return;
  }
  const metal = n === 42 || n === 44 || n === 46 || (n >= 49 && n !== 56 && n !== 54 && n <= 59);
  const len = n === 46 ? 0.35 : n === 42 || n === 44 ? 0.07 : n >= 49 && n <= 59 && n !== 51 && n !== 53 ? 1.1 : metal ? 0.6 : 0.2;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = metal ? 'highpass' : 'bandpass';
  f.frequency.value = metal ? 6500 : n === 38 || n === 40 ? 1800 : 3000;
  g.gain.setValueAtTime(level * (metal ? 0.5 : 0.9), p.start);
  g.gain.exponentialRampToValueAtTime(0.0001, p.start + len);
  src.connect(f).connect(g);
  src.start(p.start, 0);
  src.stop(p.start + len + 0.02);
}

/** Creates the voice for a sound key (see `SOUNDS` in core). Unknown keys play as piano. */
function metronomeClick(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams): void {
  const g = ctx.createGain();
  g.gain.setValueAtTime(amp(p.velocity) * 1.6, p.start);
  g.gain.exponentialRampToValueAtTime(0.0001, p.start + 0.04);
  g.connect(out);
  osc(ctx, 'square', freq(p.midi), 0, p.start, p.start + 0.045).connect(g);
}

/** Which built-in voice stands in for each sound that has none of its own (the sound bank has the real ones). */
const STAND_IN: Partial<Record<string, string>> = {
  'electric-piano': 'piano', harpsichord: 'guitar', celesta: 'piano', accordion: 'organ', 'tremolo-strings': 'strings', 'pizzicato-strings': 'guitar', harp: 'guitar',
  piccolo: 'flute', recorder: 'flute', 'cor-anglais': 'oboe', 'soprano-sax': 'sax', 'tenor-sax': 'sax', 'baritone-sax': 'sax', 'muted-trumpet': 'trumpet', 'brass-section': 'horn',
  timpani: 'piano', glockenspiel: 'piano', vibraphone: 'piano', marimba: 'piano', xylophone: 'piano', 'tubular-bells': 'piano',
  'electric-guitar': 'guitar', 'acoustic-bass': 'guitar', 'electric-bass': 'guitar', banjo: 'guitar',
};

export function createInstrument(sound: string): Instrument {
  if (sound === 'click') return { play: metronomeClick };
  const voice = STAND_IN[sound] ?? sound;
  switch (voice) {
    case 'organ':
      return { play: (c, o, p) => additive(c, o, p, [1, 0.8, 0.55, 0.4, 0, 0.25, 0, 0.15], amp(p.velocity) * 0.8, 0.02, 0.09) };
    case 'choir':
      return { play: (c, o, p) => formantChoir(c, o, p, p.vowel ?? 'a') };
    case 'voice':
      return { play: (c, o, p) => formantChoir(c, o, p, p.vowel ?? 'u') };
    case 'strings':
    case 'violin':
      return { play: (c, o, p) => bowed(c, o, p, 5) };
    case 'viola':
      return { play: (c, o, p) => bowed(c, o, p, 4.5) };
    case 'cello':
    case 'bass':
      return { play: (c, o, p) => bowed(c, o, p, 3.5) };
    case 'flute':
      return { play: flute };
    case 'clarinet':
    case 'oboe':
    case 'bassoon':
      return { play: (c, o, p) => reed(c, o, p, voice as 'clarinet' | 'oboe' | 'bassoon') };
    case 'sax':
      return { play: (c, o, p) => reed(c, o, p, 'clarinet') };
    case 'tuba':
      return { play: (c, o, p) => brass(c, o, p, 3) };
    case 'trumpet':
      return { play: (c, o, p) => brass(c, o, p, 7) };
    case 'horn':
    case 'trombone':
      return { play: (c, o, p) => brass(c, o, p, 4.5) };
    case 'guitar':
      return { play: guitar };
    case 'drums':
      return { play: drumHit };
    default: {
      // Piano: a few decaying partials; low notes ring longer than high ones.
      return { play: (c, o, p) => additive(c, o, p, [1, 0.55, 0.28, 0.14, 0.07, 0.03], amp(p.velocity) * 1.1, 0.004, 0.25, Math.max(0.25, Math.min(2.4, 2.6 - (p.midi - 36) * 0.03))) };
    }
  }
}
/** Master bus: a gentle compressor so many voices do not clip, and a small hall reverb. Returns the node to feed and the node to listen to. */
export function createMaster(ctx: BaseAudioContext, options: { reverb?: number } = {}): { input: AudioNode; output: AudioNode; dispose(): void } {
  const input = ctx.createGain();
  input.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  comp.attack.value = 0.01;
  comp.release.value = 0.2;
  const out = ctx.createGain();
  out.gain.value = 0.9;
  input.connect(comp);
  comp.connect(out);
  const wet = options.reverb ?? 0.16;
  let conv: ConvolverNode | undefined;
  if (wet > 0) {
    conv = ctx.createConvolver();
    const seconds = 1.8;
    const len = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let seed = 12345 + c * 977; // deterministic noise so renders are repeatable
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        d[i] = ((seed / 2 ** 32) * 2 - 1) * Math.pow(1 - i / len, 2.4);
      }
    }
    conv.buffer = ir;
    const wetGain = ctx.createGain();
    wetGain.gain.value = wet;
    comp.connect(conv);
    conv.connect(wetGain).connect(out);
  }
  return {
    input,
    output: out,
    dispose() {
      input.disconnect();
      comp.disconnect();
      conv?.disconnect();
      out.disconnect();
    },
  };
}
