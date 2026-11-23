import type { Instrument, VoiceParams } from './synth';

/**
 * A small in-house sampler: instrument packs described by a JSON manifest, key and velocity zones, round robin, and a release tail.
 * It implements `Instrument`, so the player and the offline renderer use it exactly like the built-in synthesiser. A pack that has not
 * finished loading is simply not used yet (the synthesiser plays), so playback is never blocked by a download.
 */

export interface SampleZone {
  /** File name relative to the pack's address. */
  file: string;
  /** MIDI note the sample was recorded at. */
  root: number;
  /** Key range this sample serves (inclusive). */
  lo: number;
  hi: number;
  /** Velocity range (1-127, inclusive). Default: all. */
  loVel?: number;
  hiVel?: number;
  /** Recorded level before normalisation (0-1), so quiet and loud layers keep their difference. Default 0.3. */
  level?: number;
  /** Zones with the same key and velocity range are played in turn (round robin). */
  /** Loop in seconds, for sustained instruments. */
  loop?: { start: number; end: number };
}

export interface SamplePack {
  id: string;
  name: string;
  /** Which sounds (instrument keys, such as `piano`) this pack plays. */
  sounds: string[];
  /** Seconds a note takes to die away after it ends. */
  release?: number;
  licence: { name: string; url?: string; credit: string };
  zones: SampleZone[];
}

export const playbackRate = (midi: number, root: number): number => 2 ** ((midi - root) / 12);

/** All zones that can play this note at this velocity. More than one means round robin. */
export function findZones(pack: SamplePack, midi: number, velocity: number): SampleZone[] {
  return pack.zones.filter((z) => midi >= z.lo && midi <= z.hi && velocity >= (z.loVel ?? 1) && velocity <= (z.hiVel ?? 127));
}

/** Picks the zone for a note, cycling through equal candidates. Falls back to the nearest root if nothing matches exactly. */
export function pickZone(pack: SamplePack, midi: number, velocity: number, turn: Map<string, number>): SampleZone | undefined {
  let candidates = findZones(pack, midi, velocity);
  if (candidates.length === 0) {
    // outside every range: use the closest root at the nearest velocity layer
    const best = [...pack.zones].sort((a, b) => Math.abs(a.root - midi) - Math.abs(b.root - midi) || Math.abs(((a.loVel ?? 1) + (a.hiVel ?? 127)) / 2 - velocity) - Math.abs(((b.loVel ?? 1) + (b.hiVel ?? 127)) / 2 - velocity))[0];
    candidates = best ? [best] : [];
  }
  if (candidates.length <= 1) return candidates[0];
  const key = `${candidates[0]!.lo}-${candidates[0]!.hi}-${candidates[0]!.loVel ?? 1}`;
  const n = turn.get(key) ?? 0;
  turn.set(key, n + 1);
  return candidates[n % candidates.length];
}

/** Loudness of a note: a gentle curve over velocity, scaled by how loud the sample was recorded. */
export const sampleGain = (velocity: number, level = 0.3): number => level * 1.8 * (Math.max(1, velocity) / 100) ** 0.9;

export class SampledInstrument implements Instrument {
  #turn = new Map<string, number>();
  constructor(
    private readonly pack: SamplePack,
    private readonly buffers: Map<string, AudioBuffer>,
  ) {}

  play(ctx: BaseAudioContext, out: AudioNode, p: VoiceParams): void {
    const zone = pickZone(this.pack, p.midi, p.velocity, this.#turn);
    const buffer = zone && this.buffers.get(zone.file);
    if (!zone || !buffer) return;
    const release = this.pack.release ?? 0.3;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate(p.midi, zone.root);
    if (zone.loop) {
      src.loop = true;
      src.loopStart = zone.loop.start;
      src.loopEnd = zone.loop.end;
    }
    const g = ctx.createGain();
    const level = sampleGain(p.velocity, zone.level);
    const t0 = p.start;
    const hold = Math.max(p.end, t0 + 0.02);
    g.gain.setValueAtTime(level, t0);
    g.gain.setValueAtTime(level, hold);
    g.gain.exponentialRampToValueAtTime(0.0001, hold + release);
    src.connect(g).connect(out);
    src.start(t0);
    src.stop(hold + release + 0.05);
  }
}

export type PackStatus = 'none' | 'loading' | 'ready' | 'failed';

export interface SampleLibraryOptions {
  /** Fetch function (replaceable for tests). */
  fetch?: typeof fetch;
  /** Decodes audio file bytes into a buffer. Default: the browser's decoder. */
  decode?: (bytes: ArrayBuffer) => Promise<AudioBuffer>;
  /** How many files to download at once. */
  parallel?: number;
}

interface Entry {
  pack: SamplePack;
  baseUrl: string;
  status: PackStatus;
  loaded: number;
  instrument?: SampledInstrument;
  promise?: Promise<void> | undefined;
  error?: string;
}

/** The packs the app knows about and their loading state. Playback asks it for an instrument and gets `undefined` until a pack is ready. */
export class SampleLibrary {
  #entries = new Map<string, Entry>(); // by sound key
  #listeners = new Set<() => void>();
  #decodeCtx: OfflineAudioContext | undefined;
  readonly #fetch: typeof fetch;
  readonly #decode: (bytes: ArrayBuffer) => Promise<AudioBuffer>;
  readonly #parallel: number;

  constructor(options: SampleLibraryOptions = {}) {
    this.#fetch = options.fetch ?? ((...a) => fetch(...a));
    this.#decode = options.decode ?? ((bytes) => (this.#decodeCtx ??= new OfflineAudioContext(1, 1, 44100)).decodeAudioData(bytes));
    this.#parallel = options.parallel ?? 6;
  }

  /** Makes a pack available; nothing is downloaded until `load`. `baseUrl` is the folder holding its files. */
  register(pack: SamplePack, baseUrl: string): void {
    for (const sound of pack.sounds) this.#entries.set(sound, { pack, baseUrl: baseUrl.replace(/\/+$/, ''), status: 'none', loaded: 0 });
    this.#emit();
  }

  /** Registers a pack from its `pack.json` address. */
  async registerFromUrl(manifestUrl: string): Promise<void> {
    const res = await this.#fetch(manifestUrl);
    if (!res.ok) throw new Error(`Could not read ${manifestUrl}: ${res.status}`);
    this.register((await res.json()) as SamplePack, manifestUrl.replace(/\/[^/]*$/, ''));
  }

  /** The sounds that have a pack available. */
  get sounds(): string[] {
    return [...this.#entries.keys()];
  }
  status(sound: string): PackStatus {
    return this.#entries.get(sound)?.status ?? 'none';
  }
  /** 0-1 download progress for a sound's pack. */
  progress(sound: string): number {
    const e = this.#entries.get(sound);
    return e ? (e.status === 'ready' ? 1 : e.loaded / Math.max(1, e.pack.zones.length)) : 0;
  }
  packFor(sound: string): SamplePack | undefined {
    return this.#entries.get(sound)?.pack;
  }
  /** The sampled instrument for a sound, only once its pack is fully loaded. */
  instrument(sound: string): Instrument | undefined {
    const e = this.#entries.get(sound);
    return e?.status === 'ready' ? e.instrument : undefined;
  }

  /** Downloads and decodes the packs for these sounds (those that have one). Resolves when done; never rejects (failures show in `status`). */
  async load(sounds: string[]): Promise<void> {
    await Promise.all([...new Set(sounds)].map((s) => this.#loadOne(s)));
  }

  #loadOne(sound: string): Promise<void> {
    const e = this.#entries.get(sound);
    if (!e) return Promise.resolve();
    if (e.promise) return e.promise;
    e.status = 'loading';
    this.#emit();
    const buffers = new Map<string, AudioBuffer>();
    const queue = [...new Set(e.pack.zones.map((z) => z.file))];
    const worker = async () => {
      for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
        const res = await this.#fetch(`${e.baseUrl}/${file}`);
        if (!res.ok) throw new Error(`${file}: ${res.status}`);
        buffers.set(file, await this.#decode(await res.arrayBuffer()));
        e.loaded++;
        this.#emit();
      }
    };
    e.promise = Promise.all(Array.from({ length: this.#parallel }, worker))
      .then(() => {
        e.instrument = new SampledInstrument(e.pack, buffers);
        e.status = 'ready';
      })
      .catch((err: unknown) => {
        e.status = 'failed';
        e.error = (err as Error).message;
        e.promise = undefined; // allow a later retry
      })
      .finally(() => this.#emit());
    return e.promise;
  }

  subscribe(l: () => void): () => void {
    this.#listeners.add(l);
    return () => this.#listeners.delete(l);
  }
  #emit(): void {
    for (const l of this.#listeners) l();
  }
}
