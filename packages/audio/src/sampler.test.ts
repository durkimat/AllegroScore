import { describe, expect, it } from 'vitest';
import { SampleLibrary, findZones, pickZone, playbackRate, sampleGain } from './sampler';
import type { SamplePack } from './sampler';

const pack: SamplePack = {
  id: 'p', name: 'P', sounds: ['piano'], licence: { name: 'CC BY 3.0', credit: 'someone' },
  zones: [
    { file: 'c4-soft.wav', root: 60, lo: 58, hi: 62, loVel: 1, hiVel: 70 },
    { file: 'c4-loud.wav', root: 60, lo: 58, hi: 62, loVel: 71, hiVel: 127 },
    { file: 'e4-soft.wav', root: 64, lo: 63, hi: 66, loVel: 1, hiVel: 70 },
    { file: 'e4-rr1.wav', root: 64, lo: 63, hi: 66, loVel: 71, hiVel: 127 },
    { file: 'e4-rr2.wav', root: 64, lo: 63, hi: 66, loVel: 71, hiVel: 127 },
  ],
};

describe('zones', () => {
  it('picks by key and velocity, and transposes from the recorded note', () => {
    expect(findZones(pack, 60, 30).map((z) => z.file)).toEqual(['c4-soft.wav']);
    expect(findZones(pack, 61, 100).map((z) => z.file)).toEqual(['c4-loud.wav']);
    expect(playbackRate(60, 60)).toBe(1);
    expect(playbackRate(72, 60)).toBe(2);
    expect(playbackRate(61, 60)).toBeCloseTo(1.05946, 4);
  });
  it('cycles equal candidates (round robin) and never repeats the same one twice running', () => {
    const turn = new Map<string, number>();
    const seq = [0, 1, 2, 3].map(() => pickZone(pack, 64, 100, turn)!.file);
    expect(seq).toEqual(['e4-rr1.wav', 'e4-rr2.wav', 'e4-rr1.wav', 'e4-rr2.wav']);
  });
  it('falls back to the nearest sample outside every range, and to nothing for an empty pack', () => {
    expect(pickZone(pack, 90, 100, new Map())!.root).toBe(64);
    expect(pickZone({ ...pack, zones: [] }, 60, 64, new Map())).toBeUndefined();
  });
  it('louder notes are louder, and a louder recording is louder at the same velocity', () => {
    expect(sampleGain(100, 0.3)).toBeGreaterThan(sampleGain(40, 0.3));
    expect(sampleGain(80, 0.4)).toBeGreaterThan(sampleGain(80, 0.2));
    expect(sampleGain(127, 0.38)).toBeLessThan(1);
  });
});

describe('SampleLibrary', () => {
  const files = new Map(pack.zones.map((z) => [z.file, new Uint8Array([1, 2, 3]).buffer]));
  const lib = (failOn?: string, log: string[] = []) =>
    new SampleLibrary({
      fetch: (async (url: string) => {
        const name = url.split('/').pop()!;
        log.push(url);
        return name === failOn ? new Response('nope', { status: 404 }) : new Response(files.get(name)!);
      }) as unknown as typeof fetch,
      decode: async () => ({ duration: 1 }) as unknown as AudioBuffer,
      parallel: 2,
    });

  it('has no instrument until the pack is loaded, then has one, and reports progress', async () => {
    const log: string[] = [];
    const l = lib(undefined, log);
    l.register(pack, 'http://x/packs/p/');
    expect(l.sounds).toEqual(['piano']);
    expect(l.status('piano')).toBe('none');
    expect(l.instrument('piano')).toBeUndefined();
    const seen: number[] = [];
    l.subscribe(() => seen.push(l.progress('piano')));
    await l.load(['piano', 'piano', 'choir']); // repeats and sounds without a pack are fine
    expect(l.status('piano')).toBe('ready');
    expect(l.instrument('piano')).toBeDefined();
    expect(l.progress('piano')).toBe(1);
    expect(log).toHaveLength(5); // each file once
    expect(log[0]).toBe('http://x/packs/p/c4-soft.wav');
    expect(Math.max(...seen)).toBe(1);
    await l.load(['piano']);
    expect(log).toHaveLength(5); // not downloaded again
  });

  it('a failed download leaves the synthesiser in charge, records the failure, and can be retried', async () => {
    let fail: string | undefined = 'e4-rr2.wav';
    const l = new SampleLibrary({
      fetch: (async (url: string) => (url.endsWith(fail ?? '#') ? new Response('', { status: 404 }) : new Response(new Uint8Array([1]).buffer))) as unknown as typeof fetch,
      decode: async () => ({}) as unknown as AudioBuffer,
    });
    l.register(pack, 'http://x/p');
    await l.load(['piano']);
    expect(l.status('piano')).toBe('failed');
    expect(l.instrument('piano')).toBeUndefined();
    fail = undefined;
    await l.load(['piano']);
    expect(l.status('piano')).toBe('ready');
  });

  it('reads a pack from its pack.json address', async () => {
    const l = new SampleLibrary({ fetch: (async () => new Response(JSON.stringify(pack))) as unknown as typeof fetch });
    await l.registerFromUrl('http://x/packs/p/pack.json');
    expect(l.packFor('piano')!.name).toBe('P');
    await expect(new SampleLibrary({ fetch: (async () => new Response('', { status: 404 })) as unknown as typeof fetch }).registerFromUrl('http://x/none.json')).rejects.toThrow(/404/);
  });
});
