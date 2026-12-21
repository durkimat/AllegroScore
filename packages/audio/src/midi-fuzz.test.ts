// Random MIDI files (odd time signatures, every grid, overlapping and off-grid notes, drums, lyrics): whatever arrives, the import gives a valid score.
import { describe, expect, it } from 'vitest';
import { createSequentialIds, parseMidi, validateScore } from '@allegroscore/core';

let seed = 1;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (n: number): number => Math.floor(rand() * n);
const vl = (n: number): number[] => { const o = [n & 0x7f]; while ((n >>= 7) > 0) o.unshift((n & 0x7f) | 0x80); return o; };
describe('MIDI import on random files', () => {
  it('always gives a valid score', () => {
    const bad: string[] = [];
    for (let run = 1; run <= 900; run++) {
      seed = run * 7919;
      const ev: { t: number; b: number[] }[] = [];
      const [num, pow] = ([[4, 2], [3, 2], [3, 3], [6, 3], [5, 3], [7, 4], [2, 1], [12, 3], [5, 2], [1, 2]] as const)[int(10)]!;
      if (rand() < 0.8) ev.push({ t: 0, b: [0xff, 0x58, 4, num, pow, 24, 8] });
      if (rand() < 0.2) ev.push({ t: int(4000), b: [0xff, 0x58, 4, 1 + int(7), 1 + int(3), 24, 8] });
      const tracks = 1 + int(3);
      const slot = [1, 40, 60, 80, 96, 120, 160][int(7)]!;
      const n = 1 + int(60);
      const offsetStart = rand() < 0.4 ? int(3000) : 0;
      for (let i = 0; i < n; i++) {
        const t = Math.max(0, offsetStart + int(40) * slot + (rand() < 0.5 ? int(30) - 15 : 0));
        const len = 1 + int(8) * slot + int(20);
        const ch = rand() < 0.2 ? 9 : int(tracks);
        const p = 30 + int(60);
        ev.push({ t, b: [0x90 | ch, p, 1 + int(126)] }, { t: t + len, b: [0x80 | ch, p, 0] });
        if (rand() < 0.1) ev.push({ t, b: [0xff, 5, 2, 0x6c, 0x20] });
        if (rand() < 0.05) ev.push({ t, b: [0xc0 | ch, int(100)] });
      }
      ev.sort((a, b) => a.t - b.t);
      let last = 0;
      const body = [...ev.flatMap((e) => { const d = e.t - last; last = e.t; return [...vl(d), ...e.b]; }), 0, 0xff, 0x2f, 0];
      const bytes = Uint8Array.from([0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,0x01,0xe0,0x4d,0x54,0x72,0x6b, ...[24,16,8,0].map((s)=>(body.length>>>s)&0xff), ...body]);
      const grid = (['eighth', '16th', '32nd'] as const)[int(3)]!;
      try {
        const problems = validateScore(parseMidi(bytes, createSequentialIds(), { grid }).score);
        if (problems.length) bad.push(`file ${run} (${grid}, ${num}/${2 ** pow}): ${problems[0]!.message}`);
      } catch (e) {
        bad.push(`file ${run} (${grid}, ${num}/${2 ** pow}): ${(e as Error).message}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);
});
