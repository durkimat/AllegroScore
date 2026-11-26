import { describe, expect, it } from 'vitest';
import { benchmarkSets, consistency, groupOf, hasAnchors, setLabel, withPieceRepeats, orderPieces, pairsFor, percent, prefsToCsv, ratedCount, rateable, ratingsToCsv, winTable, withRepeats } from './benchmark';
import type { BenchEntry, Preference, Rating } from './benchmark';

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

describe('pairwise preferences', () => {
  const mk = (id: string, condition: string, task = 'T1', promptId = 'P1') => entry({ id, condition, task, promptId, file: `outputs/${id}.musicxml` });
  const set = [mk('a1', 'A-neon'), mk('a2', 'A-neon'), mk('b1', 'B-neon'), mk('f1', 'F1-neon'), mk('x1', 'A-neon', 'T3')];
  it('pairs pieces from different methods within one request, and the same pairs for the same seed', () => {
    const pairs = pairsFor(set, 5);
    expect(pairs.length).toBeGreaterThan(0);
    for (const [p, q] of pairs) { expect(groupOf(p)).toBe(groupOf(q)); expect(p.condition).not.toBe(q.condition); }
    expect(pairsFor(set, 5).map(([p, q]) => `${p.id}${q.id}`)).toEqual(pairs.map(([p, q]) => `${p.id}${q.id}`));
  });
  it('caps the pairs per request', () => {
    expect(pairsFor(set, 5, 1).filter(([p]) => p.task === 'T1')).toHaveLength(1);
  });
  it('tallies wins per method, a tie counting half, and exports the choices', () => {
    const prefs: Preference[] = [{ a: 'a1', b: 'b1', choice: 'a', at: 'x' }, { a: 'b1', b: 'f1', choice: 'tie', at: 'x' }, { a: 'a2', b: 'f1', choice: 'b', at: 'x' }];
    const t = winTable(set, prefs);
    expect(t.find((r) => r.method === 'A-neon')).toMatchObject({ n: 2, wins: 1 });
    expect(t.find((r) => r.method === 'F1-neon')).toMatchObject({ n: 2, wins: 1.5 });
    expect(t.find((r) => r.method === 'B-neon')).toMatchObject({ n: 2, wins: 0.5 });
    const csv = prefsToCsv(set, prefs).split('\n');
    expect(csv[0]).toContain('preferred');
    expect(csv[1]).toContain('outputs/a1.musicxml');
    expect(csv[2]!.endsWith('tie')).toBe(true);
  });

  it('brings a few pairs back later with the order swapped, and measures consistency', () => {
    const many = Array.from({ length: 12 }, (_, i) => [mk(`p${i}`, 'A-neon'), mk(`q${i}`, 'B-neon')] as [BenchEntry, BenchEntry]);
    const items = withRepeats(many, 7, 3);
    expect(items.filter((x) => x.repeat)).toHaveLength(3);
    for (const [k, x] of items.entries()) {
      if (!x.repeat) continue;
      const orig = items.findIndex((y) => !y.repeat && y.pair[0].id === x.pair[1].id && y.pair[1].id === x.pair[0].id);
      expect(orig).toBeGreaterThanOrEqual(0);
      expect(k).toBeGreaterThan(orig + 4);
    }
    const prefs: Preference[] = [
      { a: 'p1', b: 'q1', choice: 'a', at: 'x' }, { a: 'q1', b: 'p1', choice: 'b', at: 'x', repeat: true },
      { a: 'p2', b: 'q2', choice: 'a', at: 'x' }, { a: 'q2', b: 'p2', choice: 'a', at: 'x', repeat: true },
    ];
    expect(consistency(prefs)).toEqual({ repeats: 2, same: 1 });
    expect(withRepeats(many.slice(0, 3), 7, 3).filter((x) => x.repeat)).toHaveLength(0);
  });
});


describe('the pilot set', () => {
  const pilot = (): BenchEntry[] => ['L1', 'L2'].flatMap((task) => ['F0-neon:medium', 'F1-neon:medium', 'F5-neon:medium', 'R-neon:medium', 'F0-neon:medium2', 'anchor-strong', 'anchor-plain'].map((condition, i) => entry({ id: `${task}-${i}`, task, condition, file: `outputs/${task}-${i}.musicxml` })));

  it('keeps every method and the comparison pieces of a tune in one group', () => {
    expect([...new Set(pilot().map(groupOf))]).toEqual(['L1-P1', 'L2-P1']);
    expect(pairsFor(pilot(), 1, 100).some(([a, b]) => a.condition.startsWith('anchor') !== b.condition.startsWith('anchor'))).toBe(true);
  });

  it('lists the pilot first and names each set by its folder', () => {
    const keys = ['../../../benchmarks/quality-2026-11/manifest.json', '../../../benchmarks/pilot-2026-11/manifest.json'];
    expect(benchmarkSets(keys).map(setLabel)).toEqual(['pilot-2026-11', 'quality-2026-11']);
  });

  it('adds hidden repeats later in the same group, rated apart and marked only in the export', () => {
    expect(hasAnchors(pilot())).toBe(true);
    expect(hasAnchors(set())).toBe(false);
    for (let seed = 1; seed < 40; seed++) {
      const listed = withPieceRepeats(orderPieces(pilot(), seed), seed);
      const repeats = listed.filter((p) => p.repeatOf);
      expect(repeats).toHaveLength(3);
      expect(new Set(listed.map((p) => p.id)).size).toBe(listed.length);
      for (const again of repeats) {
        const first = listed.findIndex((p) => p.id === again.repeatOf);
        const later = listed.indexOf(again);
        expect(later - first).toBeGreaterThan(2);
        expect(groupOf(listed[first]!)).toBe(groupOf(again));
      }
      expect(listed.map(groupOf)).toEqual([...listed.map(groupOf)].sort());
    }
    const listed = withPieceRepeats(orderPieces(pilot(), 5), 5);
    const csv = ratingsToCsv(pilot(), {}, listed).trim().split('\n');
    expect(csv).toHaveLength(listed.length + 1);
    expect(csv.filter((l) => l.endsWith(',yes'))).toHaveLength(3);
  });
});
