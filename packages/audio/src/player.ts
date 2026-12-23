import { createInstrument, createMaster } from './synth';
import type { Instrument } from './synth';
import type { Playback, PlaybackNote } from './playback';
import type { SampleLibrary } from './sampler';
import type { SoundfontEngine } from './soundfont';

/** The room sound the player adds unless told otherwise. */
export const DEFAULT_REVERB = 0.16;

export type PlayerState = 'stopped' | 'playing' | 'paused';

export interface PlayerOptions {
  /** Creates the audio context. Must be called from a user gesture on iOS/Safari (we create it lazily in `play`). */
  contextFactory?: () => AudioContext;
  /** How far ahead notes are handed to the audio engine, in seconds. */
  lookahead?: number;
  /** Sampled instruments, used for any sound whose pack has finished loading (otherwise the built-in synthesiser plays). */
  library?: SampleLibrary;
  /** A General MIDI sound bank for the sounds that have no sample pack (choir, strings, winds and so on). */
  soundfont?: SoundfontEngine;
}

let shared: AudioContext | undefined;
/**
 * One audio context for every player on the page. The sound bank's synthesiser is built on the first context that plays it and cannot be connected to another: when
 * the editor and the listening screens each made their own, whichever came second was silent wherever the bank was used.
 */
export function sharedAudioContext(): AudioContext {
  if (!shared || shared.state === 'closed') shared = new AudioContext();
  return shared;
}

/**
 * Transport for a built `Playback`: play, pause, stop, seek, loop a region. Notes are scheduled just ahead of the clock, so long scores
 * do not create thousands of audio nodes at once.
 */
export class Player {
  state: PlayerState = 'stopped';
  /** Notes handed to the audio engine since creation (for tests and diagnostics). */
  voicesStarted = 0;
  /** MIDI numbers of the most recent notes handed to the audio engine, newest last (for tests and diagnostics). */
  startedMidi: number[] = [];

  #ctx: AudioContext | undefined;
  #master: ReturnType<typeof createMaster> | undefined;
  #instruments = new Map<string, Instrument>();
  /** Stereo placement for the voices that are not from the sound bank, one per pan position, rebuilt with each output. */
  #panners = new Map<number, StereoPannerNode>();
  #reverb = DEFAULT_REVERB;
  #playback: Playback | undefined;
  #region = { start: 0, end: 0 };
  #loop = false;
  #timer: ReturnType<typeof setInterval> | undefined;
  #anchorCtx = 0; // context time that corresponds to `#anchorPos`
  #anchorPos = 0; // position in the playback (seconds) at the anchor
  #next = 0; // index of the next note to schedule
  #wraps = 0;
  #listeners = new Set<() => void>();
  #lookahead: number;
  readonly #factory: () => AudioContext;
  #library: SampleLibrary | undefined;
  #soundfont: SoundfontEngine | undefined;

  constructor(options: PlayerOptions = {}) {
    this.#library = options.library;
    this.#soundfont = options.soundfont;
    this.#lookahead = options.lookahead ?? 0.6;
    this.#factory = options.contextFactory ?? sharedAudioContext;
  }

  /** Sets what to play. `region` limits playback to a time span (for selections); `loop` repeats it. Stops any current playback. */
  load(playback: Playback, region?: { startSec: number; endSec: number }, loop = false): void {
    this.stop();
    this.#playback = playback;
    this.#region = region ? { start: region.startSec, end: region.endSec } : { start: 0, end: playback.totalSeconds };
    this.#loop = loop;
    this.#anchorPos = this.#region.start;
    this.#emit();
  }

  /** How far ahead notes are handed to the audio engine, in seconds. Shorter means edits are heard sooner. */
  get lookahead(): number {
    return this.#lookahead;
  }
  set lookahead(seconds: number) {
    this.#lookahead = Math.max(0.05, seconds);
  }

  /**
   * Swaps what is playing for an edited version without stopping. Notes already handed to the audio engine finish as they were;
   * everything after that point (including the next pass of a loop) comes from the new version.
   */
  replacePlayback(playback: Playback): void {
    this.#playback = playback;
    const ctx = this.#ctx;
    if (this.state !== 'playing' || !ctx) return;
    const len = this.#region.end - this.#region.start;
    const handedOverTo = this.#anchorPos + (ctx.currentTime + this.#lookahead - this.#anchorCtx) - this.#wraps * len;
    this.#next = playback.notes.findIndex((n) => n.startSec >= handedOverTo - 1e-6);
    if (this.#next < 0) this.#next = playback.notes.length;
  }

  get loop(): boolean {
    return this.#loop;
  }
  set loop(v: boolean) {
    this.#loop = v;
  }

  /** Current position in seconds (from the start of the loaded playback). */
  get position(): number {
    if (this.state !== 'playing' || !this.#ctx) return this.#anchorPos;
    const len = this.#region.end - this.#region.start;
    const raw = this.#anchorPos + (this.#ctx.currentTime - this.#anchorCtx);
    if (this.#loop && len > 0 && raw >= this.#region.end) return this.#region.start + ((raw - this.#region.start) % len);
    return Math.min(raw, this.#region.end);
  }

  /** Notes sounding at `sec`. */
  activeNotes(sec = this.position): PlaybackNote[] {
    if (!this.#playback) return [];
    return this.#playback.notes.filter((n) => n.startSec <= sec && sec < n.endSec);
  }

  async play(fromSec?: number): Promise<void> {
    if (!this.#playback) return;
    this.#ctx ??= this.#factory();
    if (this.#ctx.state === 'suspended') await this.#ctx.resume();
    const start = fromSec ?? (this.state === 'paused' ? this.#anchorPos : this.#region.start);
    this.#startFrom(start >= this.#region.end ? this.#region.start : start);
  }

  #startFrom(pos: number): void {
    const ctx = this.#ctx!;
    this.#teardownVoices();
    this.#master = createMaster(ctx, { reverb: this.#reverb });
    this.#panners.clear();
    this.#master.output.connect(ctx.destination);
    if (this.#soundfont) void this.#soundfont.attach(ctx, this.#master.input);
    this.#anchorPos = pos;
    this.#anchorCtx = ctx.currentTime + 0.06;
    this.#wraps = 0;
    this.#next = this.#playback!.notes.findIndex((n) => n.startSec >= pos - 1e-6);
    if (this.#next < 0) this.#next = this.#playback!.notes.length;
    this.state = 'playing';
    clearInterval(this.#timer);
    this.#timer = setInterval(() => this.#tick(), 40);
    this.#tick();
    this.#emit();
  }

  /** Sampled instruments to prefer when ready. */
  set library(lib: SampleLibrary | undefined) {
    this.#library = lib;
  }

  /** The sound bank to use for sounds without a sample pack (or none). */
  set soundfont(engine: SoundfontEngine | undefined) {
    this.#soundfont = engine;
  }

  /** How much room sound is added: 0 (dry) to 0.5. Takes effect from the next time playback starts. */
  set reverb(amount: number) {
    this.#reverb = Math.max(0, Math.min(0.5, amount));
  }

  /** The node a voice plays into for its pan position. */
  #outlet(pan: number): AudioNode {
    const input = this.#master!.input;
    if (!pan) return input;
    let node = this.#panners.get(pan);
    if (!node) {
      node = this.#ctx!.createStereoPanner();
      node.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(input);
      this.#panners.set(pan, node);
    }
    return node;
  }

  #instrument(sound: string, pan: number, sung: boolean): Instrument {
    // the sound bank has one "aah" whatever the words, so a note with a vowel is sung by the built-in choir
    const sampled = this.#library?.instrument(sound);
    if (sampled) return sampled;
    const banked = sung ? undefined : this.#soundfont?.instrument(sound, pan);
    if (banked) return banked;
    let i = this.#instruments.get(sound);
    if (!i) this.#instruments.set(sound, (i = createInstrument(sound)));
    return i;
  }

  #tick(): void {
    const ctx = this.#ctx;
    const pb = this.#playback;
    if (!ctx || !pb || this.state !== 'playing') return;
    const len = this.#region.end - this.#region.start;
    const horizon = ctx.currentTime + this.#lookahead;
    for (;;) {
      const n = pb.notes[this.#next];
      const offset = this.#wraps * len;
      if (!n || n.startSec >= this.#region.end - 1e-6) {
        // Reached the end of the region: loop or finish once the last notes have sounded.
        if (this.#loop && len > 0) {
          // Wrap: the next pass starts at the region start, `len` seconds after the previous pass began.
          const nextPassStart = this.#anchorCtx + (this.#region.start - this.#anchorPos) + (this.#wraps + 1) * len;
          if (nextPassStart > horizon) break;
          this.#wraps++;
          this.#next = pb.notes.findIndex((x) => x.startSec >= this.#region.start - 1e-6);
          if (this.#next < 0) break;
          continue;
        }
        if (ctx.currentTime - this.#anchorCtx + this.#anchorPos >= this.#region.end + 0.4) this.stop();
        break;
      }
      const when = this.#anchorCtx + (n.startSec - this.#anchorPos) + offset;
      if (when > horizon) break;
      this.#next++;
      if (when + (n.endSec - n.startSec) < ctx.currentTime) continue; // already over (we were late)
      const end = when + (n.endSec - n.startSec);
      this.#instrument(n.sound, n.pan ?? 0, n.vowel !== undefined).play(ctx, this.#outlet(n.pan ?? 0), { midi: n.midi, velocity: n.velocity, start: Math.max(when, ctx.currentTime), end, ...(n.vowel ? { vowel: n.vowel } : {}) });
      this.voicesStarted++;
      this.startedMidi.push(n.midi);
      if (this.startedMidi.length > 400) this.startedMidi.splice(0, 200);
    }
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.#anchorPos = this.position;
    this.#halt();
    this.state = 'paused';
    this.#emit();
  }

  stop(): void {
    if (this.state === 'stopped') return;
    this.#halt();
    this.state = 'stopped';
    this.#anchorPos = this.#region.start;
    this.#emit();
  }

  /** Moves to `sec`; keeps playing if it was playing. */
  seek(sec: number): void {
    const wasPlaying = this.state === 'playing';
    const clamped = Math.max(this.#region.start, Math.min(sec, this.#region.end));
    if (wasPlaying) this.#startFrom(clamped);
    else {
      this.#anchorPos = clamped;
      this.#emit();
    }
  }

  #halt(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#teardownVoices();
  }

  #teardownVoices(): void {
    const m = this.#master;
    if (!m || !this.#ctx) return;
    const t = this.#ctx.currentTime;
    const out = m.output as GainNode;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, 0.015);
    this.#soundfont?.stopAll();
    setTimeout(() => m.dispose(), 120);
    this.#master = undefined;
  }

  /** Releases the audio context (call when leaving the page). */
  async dispose(): Promise<void> {
    this.stop();
    // the shared context belongs to the page, not to one player
    if (this.#ctx !== shared) await this.#ctx?.close();
    this.#ctx = undefined;
  }

  subscribe(l: () => void): () => void {
    this.#listeners.add(l);
    return () => this.#listeners.delete(l);
  }
  #emit(): void {
    for (const l of this.#listeners) l();
  }
}
