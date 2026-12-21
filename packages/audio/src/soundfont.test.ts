import { describe, expect, it } from 'vitest';
import { SOUNDS } from '@allegroscore/core';
import { NEEDS_SECURE_PAGE, MELODIC_CHANNELS, SoundfontEngine, panController, soundSlot } from './soundfont';
import type { SynthLike } from './soundfont';

function fakeSynth() {
  const calls: string[] = [];
  const synth: SynthLike = {
    isReady: Promise.resolve(),
    soundBankManager: { addSoundBank: async (_b, id) => { calls.push(`bank:${id}`); } },
    connect: () => { calls.push('connect'); },
    disconnect: () => { calls.push('disconnect'); },
    programChange: (c, p) => { calls.push(`program:${c}:${p}`); },
    controllerChange: (c, n, v) => { calls.push(`cc:${c}:${n}:${v}`); },
    noteOn: (c, m, v, o) => { calls.push(`on:${c}:${m}:${v}:${o?.time}`); },
    noteOff: (c, m, o) => { calls.push(`off:${c}:${m}:${o?.time}`); },
    stopAll: () => { calls.push('stopAll'); },
  };
  return { synth, calls };
}
const okFetch = (bytes = 8) => (async () => new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-length': String(bytes) } })) as unknown as typeof fetch;
/** A context that records how nodes are linked, by name. */
function fakeContext() {
  const links: string[] = [];
  const destination = { name: 'speakers' };
  let made = 0;
  const createGain = () => {
    const name = `gain${++made}`;
    return { name, gain: { value: 1 }, connect: (to: { name?: string }) => { links.push(`${name}>${to.name}`); }, disconnect: (from: { name?: string }) => { links.push(`${name}x${from.name}`); } };
  };
  return { ctx: { destination, createGain } as unknown as AudioContext, links };
}
const ctx = fakeContext().ctx;
const node = { name: 'out1' } as unknown as AudioNode;

describe('sound slots', () => {
  it('give every sound its own melodic channel and its General MIDI program', () => {
    const melodic = SOUNDS.filter((s) => s.key !== 'drums');
    const slots = melodic.map((s) => soundSlot(s.key)!);
    expect(new Set(slots.map((s) => s.channel)).size).toBe(slots.length);
    expect(slots.every((s) => s.channel !== 9)).toBe(true);
    // the drum kit is the exception: General MIDI keeps channel 10 (9 counting from 0) for it
    expect(soundSlot('drums')).toEqual({ channel: 9, program: 0 });
    expect(soundSlot('choir')).toEqual({ channel: MELODIC_CHANNELS[SOUNDS.findIndex((s) => s.key === 'choir')], program: 52 });
    // one channel each must be enough for every sound, and no group's drum channel is used
    expect(melodic.length).toBeLessThanOrEqual(MELODIC_CHANNELS.length);
    expect(slots.every((s) => s.channel % 16 !== 9)).toBe(true);
    expect(soundSlot('nonsense')).toBeUndefined();
  });
});

describe('SoundfontEngine', () => {
  it('stays quiet until ready, then schedules each note with its start and end time', async () => {
    const { synth, calls } = fakeSynth();
    const e = new SoundfontEngine({ url: '/bank.sf3', processorUrl: '/p.js', fetch: okFetch(), createSynth: async () => synth });
    expect(e.instrument('choir')).toBeUndefined();
    await e.attach(ctx, node);
    expect(e.status).toBe('ready');
    expect(calls).toContain('bank:main');
    const ch = soundSlot('choir')!.channel;
    expect(calls).toContain(`program:${ch}:52`);
    e.instrument('choir')!.play(ctx, node, { midi: 64, velocity: 80, start: 1.5, end: 2.25 });
    expect(calls).toContain(`on:${ch}:64:80:1.5`);
    expect(calls).toContain(`off:${ch}:64:2.25`);
    e.stopAll();
    expect(calls.at(-1)).toBe('stopAll');
  });
  it('connects the synthesiser once, keeps it linked to the speakers, and moves only the last link to each new output', async () => {
    const { synth, calls } = fakeSynth();
    const { ctx: audio, links } = fakeContext();
    const e = new SoundfontEngine({ url: '/bank.sf3', processorUrl: '/p.js', fetch: okFetch(), createSynth: async () => synth });
    await e.attach(audio, node);
    // gain1 is the synthesiser's bus (turned up), gain2 the silent link that keeps the browser running it
    expect(links).toEqual(['gain1>gain2', 'gain2>speakers', 'gain1>out1']);
    await e.attach(audio, { name: 'out2' } as unknown as AudioNode);
    expect(links.slice(3)).toEqual(['gain1xout1', 'gain1>out2']);
    expect(calls.filter((c) => c === 'connect')).toHaveLength(1);
    expect(calls.filter((c) => c === 'disconnect')).toHaveLength(0);
  });
  it('falls back (no instrument, status failed) when the download or the start fails', async () => {
    const bad = new SoundfontEngine({ url: '/x', processorUrl: '/p.js', fetch: (async () => new Response('no', { status: 404 })) as unknown as typeof fetch, createSynth: async () => fakeSynth().synth });
    await bad.attach(ctx, node);
    expect(bad.status).toBe('failed');
    expect(bad.error).toMatch(/404/);
    expect(bad.instrument('piano')).toBeUndefined();
  });
  it('says whether the bank is there, and treats a home-page answer as missing', async () => {
    const html = (async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
    expect(await new SoundfontEngine({ url: '/b', processorUrl: '/p', fetch: html }).available()).toBe(false);
    expect(await new SoundfontEngine({ url: '/b', processorUrl: '/p', fetch: okFetch() }).available()).toBe(true);
  });
});

describe('a page that is not secure', () => {
  it('says why the bank cannot play, without downloading it', async () => {
    let fetched = 0;
    const engine = new SoundfontEngine({ url: 'bank.sf3', processorUrl: 'p.js', fetch: (async () => { fetched++; return new Response(new ArrayBuffer(4)); }) as unknown as typeof fetch });
    await engine.attach({} as AudioContext, {} as AudioNode);
    expect(engine.status).toBe('failed');
    expect(engine.error).toBe(NEEDS_SECURE_PAGE);
    expect(fetched).toBe(0);
  });
});

describe('pan in the sound bank', () => {
  it('gives an off-centre sound a channel of its own, reused for the same place', async () => {
    const { synth, calls } = fakeSynth();
    const e = new SoundfontEngine({ url: '/bank.sf3', processorUrl: '/p.js', fetch: okFetch(), createSynth: async () => synth });
    await e.attach(ctx, node);
    const centre = e.instrument('choir');
    expect(e.instrument('choir', 0.05)).toBe(centre);
    const left = e.instrument('choir', -0.5)!;
    expect(left).not.toBe(centre);
    expect(e.instrument('choir', -0.52)).toBe(left);
    expect(e.instrument('choir', 0.5)).not.toBe(left);
    expect(calls.filter((c) => /^cc:\d+:10:/.test(c)).length).toBeGreaterThanOrEqual(2);
    expect(panController(-1)).toBe(1);
    expect(panController(0)).toBe(64);
    expect(panController(1)).toBe(127);
  });
});
