// Renders what playback would sound like into audio data, faster than real time: the sound bank is driven block by block in plain JavaScript,
// other voices are scheduled on an offline audio context, and both go through the same master (level, compressor, room sound) as live playback.
import { SOUNDS } from '@allegroscore/core';
import { createInstrument, createMaster } from './synth';
import type { Instrument } from './synth';
import type { Playback, PlaybackNote } from './playback';
import type { SampleLibrary } from './sampler';
import { BANK_GAIN, panController, panStep, soundSlot } from './soundfont';
import { DEFAULT_REVERB } from './player';

export interface RenderAudioOptions {
  /** The sound bank file, to use its instruments (otherwise the built-in voices play). */
  bank?: ArrayBuffer | undefined;
  /** Sample packs, which take precedence over the bank as they do live. */
  library?: SampleLibrary | undefined;
  reverb?: number;
  sampleRate?: number;
  /** Seconds kept after the last note, for it to die away. */
  tail?: number;
  onProgress?: (done: number) => void;
}

/** Plays the notes through the bank and returns the dry stereo result. */
async function renderBank(bank: ArrayBuffer, notes: PlaybackNote[], seconds: number, sampleRate: number, onProgress?: (done: number) => void): Promise<[Float32Array, Float32Array]> {
  const { SpessaSynthProcessor, SoundBankLoader } = await import('spessasynth_core');
  const synth = new SpessaSynthProcessor(sampleRate);
  await synth.ready;
  synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(bank), 'main');

  // One channel for each sound and pan position, leaving out each group's drum channel.
  const channels = new Map<string, number>();
  let next = 0;
  const channelFor = (sound: string, pan: number): number => {
    if (sound === 'drums') return 9;
    const where = panStep(pan);
    const key = `${sound}@${where}`;
    let c = channels.get(key);
    if (c === undefined) {
      while (next % 16 === 9) next++;
      c = next++;
      while (synth.midiChannels.length <= c) synth.createMIDIChannel();
      synth.programChange(c, soundSlot(sound)!.program);
      synth.controllerChange(c, 7, 100);
      synth.controllerChange(c, 10, panController(where));
      synth.controllerChange(c, 91, 0);
      synth.controllerChange(c, 93, 0);
      channels.set(key, c);
    }
    return c;
  };
  synth.controllerChange(9, 7, 100);
  synth.controllerChange(9, 91, 0);
  synth.controllerChange(9, 93, 0);

  const events = notes.flatMap((n) => {
    const channel = channelFor(n.sound, n.pan ?? 0);
    const velocity = Math.max(1, Math.min(127, Math.round(n.velocity)));
    return [{ at: n.startSec, on: true, channel, midi: n.midi, velocity }, { at: Math.max(n.endSec, n.startSec + 0.03), on: false, channel, midi: n.midi, velocity: 0 }];
  }).sort((a, b) => a.at - b.at || Number(a.on) - Number(b.on));

  const length = Math.ceil(seconds * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const BLOCK = 128;
  let e = 0;
  for (let at = 0, block = 0; at < length; at += BLOCK, block++) {
    const time = at / sampleRate;
    for (; e < events.length && events[e]!.at <= time; e++) {
      const x = events[e]!;
      if (x.on) synth.noteOn(x.channel, x.midi, x.velocity);
      else synth.noteOff(x.channel, x.midi);
    }
    synth.process(left, right, at, Math.min(BLOCK, length - at));
    if (block % 2000 === 1999) {
      onProgress?.(at / length);
      await new Promise((r) => setTimeout(r)); // keep the page responsive during a long piece
    }
  }
  return [left, right];
}

export async function renderAudio(playback: Playback, options: RenderAudioOptions = {}): Promise<AudioBuffer> {
  const sampleRate = options.sampleRate ?? 44100;
  const seconds = playback.totalSeconds + (options.tail ?? 2);
  const length = Math.max(1, Math.ceil(seconds * sampleRate));
  const ctx = new OfflineAudioContext(2, length, sampleRate);
  const master = createMaster(ctx, { reverb: options.reverb ?? DEFAULT_REVERB });
  master.output.connect(ctx.destination);
  const banked = options.bank ? new Set(SOUNDS.map((s) => s.key).filter((k) => !options.library?.instrument(k))) : new Set<string>();
  const fromBank = playback.notes.filter((n) => banked.has(n.sound) && !n.vowel);
  if (options.bank && fromBank.length > 0) {
    const [left, right] = await renderBank(options.bank, fromBank, seconds, sampleRate, options.onProgress);
    const data = ctx.createBuffer(2, left.length, sampleRate);
    data.getChannelData(0).set(left);
    data.getChannelData(1).set(right);
    const source = ctx.createBufferSource();
    source.buffer = data;
    const gain = ctx.createGain();
    gain.gain.value = BANK_GAIN;
    source.connect(gain).connect(master.input);
    source.start(0);
  }
  const instruments = new Map<string, Instrument>();
  const panners = new Map<number, StereoPannerNode>();
  for (const n of playback.notes) {
    if (banked.has(n.sound) && !n.vowel) continue;
    let inst = options.library?.instrument(n.sound) ?? instruments.get(n.sound);
    if (!inst) instruments.set(n.sound, (inst = createInstrument(n.sound)));
    let out: AudioNode = master.input;
    if (n.pan) {
      let p = panners.get(n.pan);
      if (!p) {
        p = ctx.createStereoPanner();
        p.pan.value = n.pan;
        p.connect(master.input);
        panners.set(n.pan, p);
      }
      out = p;
    }
    inst.play(ctx, out, { midi: n.midi, velocity: n.velocity, start: n.startSec, end: n.endSec, ...(n.vowel ? { vowel: n.vowel } : {}) });
  }
  return ctx.startRendering();
}

/** A 16-bit stereo WAV file from rendered audio. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const count = channels.length;
  const frames = channels[0]?.length ?? 0;
  const bytes = 44 + frames * count * 2;
  const out = new Uint8Array(bytes);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF');
  v.setUint32(4, bytes - 8, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, count, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * count * 2, true);
  v.setUint16(32, count * 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, frames * count * 2, true);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < count; c++) {
      const x = Math.max(-1, Math.min(1, channels[c]![i]!));
      v.setInt16(at, Math.round(x < 0 ? x * 0x8000 : x * 0x7fff), true);
      at += 2;
    }
  }
  return out;
}
