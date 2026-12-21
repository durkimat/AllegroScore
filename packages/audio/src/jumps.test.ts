import { describe, expect, it } from 'vitest';
import { applyCommand, createScoreFromTemplate, createSequentialIds, parseMusicXml, writeMusicXml } from '@allegroscore/core';
import type { MeasurePatch, Score } from '@allegroscore/core';
import { playOrder } from './playback';

function bars(n: number, patches: Record<number, MeasurePatch>): Score {
  let s = createScoreFromTemplate('melody', { title: 'J', bars: n, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } }, createSequentialIds());
  for (const [bar, patch] of Object.entries(patches)) s = applyCommand(s, { type: 'setMeasure', measureId: s.measures[Number(bar) - 1]!.id, patch });
  return s;
}
const order = (s: Score) => playOrder(s).map((i) => i + 1);

describe('D.C., D.S., coda and Fine', () => {
  it('plays D.C. from the start, and stops at Fine only after jumping', () => {
    expect(order(bars(4, { 4: { jump: 'dc' } }))).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(order(bars(4, { 2: { fine: true }, 4: { jump: 'dc-fine' } }))).toEqual([1, 2, 3, 4, 1, 2]);
  });
  it('plays D.S. from the segno, and leaves for the coda at "To Coda"', () => {
    expect(order(bars(6, { 2: { segno: true }, 3: { toCoda: true }, 4: { jump: 'ds-coda' }, 5: { coda: true } }))).toEqual([1, 2, 3, 4, 2, 3, 5, 6]);
  });
  it('takes repeats before the jump but not after it, and the second ending after it', () => {
    const s = bars(4, { 1: { repeatStart: true }, 2: { repeatEnd: true, ending: { numbers: '1', role: 'both' } }, 3: { ending: { numbers: '2', role: 'both' } }, 4: { jump: 'dc' } });
    expect(order(s)).toEqual([1, 2, 1, 3, 4, 1, 3, 4]);
  });
  it('goes on when a sign is missing', () => {
    expect(order(bars(3, { 2: { jump: 'ds' } }))).toEqual([1, 2, 1, 2, 3]);
    expect(order(bars(3, { 2: { toCoda: true }, 3: { jump: 'dc-coda' } }))).toEqual([1, 2, 3, 1, 2, 3]);
  });
  it('is saved in MusicXML and read back, without turning the words into note text', () => {
    const s = bars(6, { 2: { segno: true }, 3: { toCoda: true }, 4: { jump: 'ds-coda', fine: true }, 5: { coda: true } });
    const back = parseMusicXml(writeMusicXml(s), createSequentialIds(900));
    const signs = (x: Score) => x.measures.map((m) => [m.segno, m.coda, m.toCoda, m.fine, m.jump]);
    expect(signs(back.score)).toEqual(signs(s));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures.flatMap((m) => Object.values(m.voices).flat()).some((e) => e.text)).toBe(false);
  });
});
