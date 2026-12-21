import { SOUNDS } from '@allegroscore/core';
import type { Instrument, VoiceParams } from './synth';

/**
 * A General MIDI sound bank (SF2 or SF3) played by SpessaSynth (Apache-2.0). The bank is a separate download (MuseScore_General, MIT; see
 * packages/app/public/packs/musescore-general/CREDITS.md), fetched when the app is built and never committed. Until it is ready, or if it cannot
 * be loaded, playback uses the built-in synthesiser. SpessaSynth runs in an AudioWorklet, so it keeps playing when the page is busy, and it
 * accepts a start time for every note, which fits the player's schedule-ahead design.
 */

export type SoundfontStatus = 'none' | 'loading' | 'ready' | 'failed';

/** Browsers offer AudioWorklet only to secure pages: https, or localhost. A page opened at a plain http network address does not have it. */
export const NEEDS_SECURE_PAGE = 'the browser only allows it on an https address or on localhost, and this page was opened over plain http';

/** The slice of SpessaSynth's synthesiser this file uses (so tests can stand in for it). */
export interface SynthLike {
  isReady: Promise<unknown>;
  soundBankManager: { addSoundBank(bank: ArrayBuffer, id: string): Promise<void> };
  connect(node: AudioNode): unknown;
  disconnect(node: AudioNode): unknown;
  programChange(channel: number, program: number): void;
  controllerChange(channel: number, controller: number, value: number): void;
  noteOn(channel: number, midi: number, velocity: number, options?: { time: number }): void;
  noteOff(channel: number, midi: number, options?: { time: number }): void;
  stopAll(force?: boolean): void;
  /** Adds a MIDI channel beyond the first 16 (optional: stand-ins for tests may not have it). */
  addNewChannel?(): void;
}

export interface SoundfontOptions {
  /** Address of the sound bank file. */
  url: string;
  /** Address of SpessaSynth's processor script (served by the app). */
  processorUrl: string;
  fetch?: typeof fetch;
  /** Creates the synthesiser once the processor is loaded. Default: SpessaSynth's `WorkletSynthesizer`. Replaceable for tests. */
  createSynth?: (ctx: AudioContext) => Promise<SynthLike>;
}

/**
 * MIDI channels the sounds are spread over, one each: 0-15 and then further ones the synthesiser adds, leaving out the drum channel (9) of every
 * group of sixteen.
 */
export const MELODIC_CHANNELS: readonly number[] = Array.from({ length: 64 }, (_, i) => i).filter((c) => c % 16 !== 9);

/** Pan positions are rounded to quarters, so that each sound needs only a few channels. */
export const panStep = (pan: number): number => Math.round(Math.max(-1, Math.min(1, pan)) * 4) / 4;
/** MIDI controller 10 value for a pan position. */
export const panController = (pan: number): number => Math.round(64 + panStep(pan) * 63);

/** The channel and General MIDI program (0-based) used for a sound key, or undefined if there is no such sound. */
export function soundSlot(sound: string): { channel: number; program: number } | undefined {
  if (sound === 'drums') return { channel: 9, program: 0 }; // General MIDI keeps channel 10 for the drum kit
  const i = SOUNDS.findIndex((s) => s.key === sound);
  if (i < 0 || i >= MELODIC_CHANNELS.length) return undefined;
  return { channel: MELODIC_CHANNELS[i]!, program: SOUNDS[i]!.program - 1 };
}

class SoundfontInstrument implements Instrument {
  constructor(private readonly synth: SynthLike, private readonly channel: number) {}
  play(_ctx: BaseAudioContext, _out: AudioNode, p: VoiceParams): void {
    const end = Math.max(p.end, p.start + 0.03);
    this.synth.noteOn(this.channel, p.midi, Math.max(1, Math.min(127, Math.round(p.velocity))), { time: p.start });
    this.synth.noteOff(this.channel, p.midi, { time: end });
  }
}

/**
 * How much the bank's output is turned up. As loaded, its notes came out about five times quieter than the recorded piano and the built-in synthesiser playing the
 * same tune (measured in Chromium, 2026-11-26: a choir tune typically 0.008 against 0.042 to 0.047).
 */
export const BANK_GAIN = 4;

export class SoundfontEngine {
  status: SoundfontStatus = 'none';
  /** Download progress, 0 to 1. */
  progress = 0;
  error: string | undefined;
  #listeners = new Set<() => void>();
  #synth: SynthLike | undefined;
  #promise: Promise<void> | undefined;
  #out: AudioNode | undefined;
  /** The synthesiser's own permanent output; only its last link, to the player's current bus, changes. */
  #bus: GainNode | undefined;
  #instruments = new Map<string, SoundfontInstrument>();
  /** Extra channels for sounds placed off centre, keyed `sound@pan`. */
  #panned = new Map<string, SoundfontInstrument>();
  #nextChannel = 0;
  #channels = 16;
  readonly #opts: SoundfontOptions;

  constructor(options: SoundfontOptions) {
    this.#opts = options;
  }

  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }
  #emit(): void {
    for (const l of this.#listeners) l();
  }

  /** Is the bank on the server at all? A quiet check, so builds without it simply keep the built-in sounds. */
  async available(): Promise<boolean> {
    try {
      const res = await (this.#opts.fetch ?? fetch)(this.#opts.url, { method: 'HEAD' });
      const type = res.headers.get('content-type') ?? '';
      return res.ok && !type.includes('text/html'); // a single-page app answers unknown paths with its home page
    } catch {
      return false;
    }
  }

  /**
   * Sends the synthesiser's sound to `out` (the player makes a new output bus each time it starts, so call this on every start) and, the first
   * time, downloads the bank and starts the synthesiser on `ctx`. Notes played before it is ready use the built-in sound.
   */
  attach(ctx: AudioContext, out: AudioNode): Promise<void> {
    const previous = this.#out;
    this.#out = out;
    if (this.#bus && previous !== out) {
      try { if (previous) this.#bus.disconnect(previous); } catch { /* the old bus is already gone */ }
      this.#bus.connect(out);
    }
    this.#promise ??= this.#start(ctx);
    return this.#promise;
  }

  /**
   * Connects the synthesiser once, for good. It also keeps a silent link to the speakers: without a permanent path the browser stops running the synthesiser
   * between plays (when the last player's output is taken down), and the choir and strings then came back silent.
   */
  #wire(ctx: AudioContext, synth: SynthLike): void {
    const bus = ctx.createGain();
    bus.gain.value = BANK_GAIN;
    const keepRunning = ctx.createGain();
    keepRunning.gain.value = 0;
    bus.connect(keepRunning);
    keepRunning.connect(ctx.destination);
    synth.connect(bus);
    if (this.#out) bus.connect(this.#out);
    this.#bus = bus;
  }

  async #start(ctx: AudioContext): Promise<void> {
    this.status = 'loading';
    this.progress = 0;
    this.#emit();
    try {
      // said before downloading 40 MB that could not be played
      if (!this.#opts.createSynth && !ctx.audioWorklet) throw new Error(NEEDS_SECURE_PAGE);
      const bank = await this.#download();
      const synth = await (this.#opts.createSynth ?? ((c) => this.#defaultSynth(c)))(ctx);
      await synth.isReady;
      await synth.soundBankManager.addSoundBank(bank, 'main');
      const needed = Math.max(...SOUNDS.map((s) => soundSlot(s.key)?.channel ?? 0)) + 1;
      for (let c = 16; c < needed; c += 16) for (let k = 0; k < 16; k++) synth.addNewChannel?.();
      this.#nextChannel = needed;
      this.#channels = Math.max(16, Math.ceil(needed / 16) * 16);
      this.#panned.clear();
      for (const s of SOUNDS) {
        const slot = soundSlot(s.key);
        if (!slot) continue;
        synth.programChange(slot.channel, slot.program);
        synth.controllerChange(slot.channel, 7, 100); // volume
        // the player adds its own room sound: the bank's reverb and chorus on top of it made voices sound far away
        synth.controllerChange(slot.channel, 91, 0);
        synth.controllerChange(slot.channel, 93, 0);
        this.#instruments.set(s.key, new SoundfontInstrument(synth, slot.channel));
      }
      this.#wire(ctx, synth);
      this.#synth = synth;
      this.status = 'ready';
      this.progress = 1;
    } catch (e) {
      this.status = 'failed';
      this.error = (e as Error).message;
      this.#instruments.clear();
    }
    this.#emit();
  }

  async #defaultSynth(ctx: AudioContext): Promise<SynthLike> {
    await ctx.audioWorklet.addModule(this.#opts.processorUrl);
    const { WorkletSynthesizer } = await import('spessasynth_lib');
    return new WorkletSynthesizer(ctx) as unknown as SynthLike;
  }

  async #download(): Promise<ArrayBuffer> {
    const res = await (this.#opts.fetch ?? fetch)(this.#opts.url);
    if (!res.ok) throw new Error(`the sound bank could not be downloaded (${res.status})`);
    const total = Number(res.headers.get('content-length')) || 0;
    if (!res.body || total === 0) return res.arrayBuffer();
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      this.progress = Math.min(0.99, got / total);
      this.#emit();
    }
    const all = new Uint8Array(got);
    let at = 0;
    for (const c of chunks) { all.set(c, at); at += c.length; }
    return all.buffer;
  }

  /** The instrument for a sound once the bank is ready, otherwise undefined (the caller falls back). Off-centre pan gets a channel of its own. */
  instrument(sound: string, pan = 0): Instrument | undefined {
    if (this.status !== 'ready') return undefined;
    const centre = this.#instruments.get(sound);
    const where = panStep(pan);
    const synth = this.#synth;
    if (!centre || where === 0 || !synth) return centre;
    const key = `${sound}@${where}`;
    let found = this.#panned.get(key);
    if (!found) {
      while (this.#nextChannel % 16 === 9) this.#nextChannel++;
      const channel = this.#nextChannel++;
      while (channel >= this.#channels) {
        for (let k = 0; k < 16; k++) synth.addNewChannel?.();
        this.#channels += 16;
      }
      const slot = soundSlot(sound)!;
      // the drum kit's channel is special (percussion only on channel 9 of each group), so a panned kit stays in the centre
      if (sound === 'drums') return centre;
      synth.programChange(channel, slot.program);
      synth.controllerChange(channel, 7, 100);
      synth.controllerChange(channel, 10, panController(where));
      synth.controllerChange(channel, 91, 0);
      synth.controllerChange(channel, 93, 0);
      this.#panned.set(key, (found = new SoundfontInstrument(synth, channel)));
    }
    return found;
  }


  /** Silences everything now (Stop, seek, edit-restart). */
  stopAll(): void {
    this.#synth?.stopAll(true);
  }
}
