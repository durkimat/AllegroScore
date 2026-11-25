import { describe, expect, it } from 'vitest';
import { groupOf, orderPieces, percent, ratedCount, rateable, ratingsToCsv } from './benchmark';
import type { BenchEntry, Rating } from './benchmark';

const entry = (over: Partial<BenchEntry>): BenchEntry => ({
  id: 'x', task: 'T1', taskTitle: 'Whole score', startingPoint: 'start', startFile: 'starts/T1__start.musicxml', promptId: 'P1', prompt: 'p', condition: 'A-neon:medium', method: 'm',
  model: 'gemini-4-neon', option: 'A', title: 'Title', explanation: '', file: 'outputs/x.musicxml',
  metrics: { ruleErrors: 1, ruleWarnings: 2, sungNotes: 3, sungShortShare: 0.5, pianoNotes: 4, pianoShortShare: 0.25 },
  run: { requests: 1, promptTokens: 1, completionTokens: 1, seconds: 1 }, ...over,
});
const set = (): BenchEntry[] => [
  entry({ id: 'start', condition: 'start', file: 'starts/T1__start.musicxml' }),
  ...['a', 'b', 'c', 'd'].map((id) => entry({ id: `t1p1-${id}` })),
  ...['a', 'b', 'c'].map((id) => entry({ id: `t1p2-${id}`, promptId: 'P2' })),
  ...['a', 'b'].map((id) => entry({ id: `t3-${id}`, task: 'T3' })),
  entry({ id: 'nothing', file: '', option: '-' }),
];

describe('benchmark pieces', () => {
  it('only pieces that produced a score can be rated, not starting points or empty runs', () => {
    expect(rateable(set()).map((e) => e.id)).toHaveLength(9);
    expect(rateable(set()).some((e) => e.id === 'start' || e.id === 'nothing')).toBe(false);
  });

  it('keeps pieces that answer the same request together, shuffled inside the group, and the same for the same seed', () => {
    const a = orderPieces(set(), 7);
    expect(a).toHaveLength(9);
    const groups = a.map(groupOf);
    expect(groups).toEqual([...groups].sort()); // groups appear one after another
    expect(orderPieces(set(), 7).map((e) => e.id)).toEqual(a.map((e) => e.id));
    expect(orderPieces(set(), 8).map((e) => e.id)).not.toEqual(a.map((e) => e.id));
  });

  it('counts rated pieces and writes a spreadsheet with a blank rating for the unrated', () => {
    const ratings: Record<string, Rating> = { 't1p1-a': { interest: 4, musicality: 3, keep: 'yes', notes: 'nice, "bold" ending', at: '2026-11-24' } };
    expect(ratedCount(rateable(set()), ratings)).toBe(1);
    const csv = ratingsToCsv(set(), ratings).trim().split('\n');
    expect(csv).toHaveLength(10); // header + 9 pieces
    expect(csv[0]).toContain('interest_1to5');
    const rated = csv.find((l) => l.includes('outputs/x.musicxml') && l.includes('bold'))!;
    expect(rated).toContain(',4,3,yes,"nice, ""bold"" ending",');
    expect(csv.filter((l) => l.includes(',,,,')).length).toBeGreaterThan(0);
  });
});

describe('progress', () => {
  it('is a whole-number percentage and never divides by nothing', () => {
    expect(percent(0, 59)).toBe(0);
    expect(percent(2, 59)).toBe(3);
    expect(percent(59, 59)).toBe(100);
    expect(percent(0, 0)).toBe(0);
  });
  it('puts pieces made with a brief in their own group', () => {
    expect(groupOf({ task: 'T1', promptId: 'P1', condition: 'F2-neon:medium' })).toBe('T1-P1 briefs');
    expect(groupOf({ task: 'T1', promptId: 'P1', condition: 'B-neon:medium' })).toBe('T1-P1');
  });
});
