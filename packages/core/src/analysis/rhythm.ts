import type { Score } from '../model';
import { soundOf } from '../sounds';
import { soundingNotes } from './analyse';

/** How busy and how independent the parts are over some bars: the measures behind "everything moves together" and "endless decoration". */
export interface RhythmFacts {
  /** Parts measured (the sung or played parts; the piano is left out when anything else is present). */
  parts: string[];
  /** Per part: how many separate attacks, and the share of them shorter than a quarter. */
  perPart: { part: string; attacks: number; shortShare: number }[];
  /** Of the moments where three or more parts sound, the share where (nearly) all of them start a note together. 1 means block chords. */
  lockstep: number;
  /** How unevenly the attacks are spread over the parts (standard deviation over mean). 0 means every part is equally busy. */
  spread: number;
  /** Share of (part, bar) cells with eight or more attacks. */
  busyShare: number;
  /** Share of attacks lasting a half note or longer. */
  longShare: number;
  /** Per bar (0-based) and part: number of attacks starting in that bar. */
  perBar: { bar: number; attacks: Record<string, number>; lockstep: number }[];
}

/** Rhythm and texture facts from the engine alone (no model). `parts` limits which parts count; the default is every part except the piano. */
export function rhythmFacts(score: Score, range: { fromMeasure: number; toMeasure: number; parts?: string[] }): RhythmFacts {
  const nonPiano = score.parts.filter((p) => soundOf(p) !== 'piano').map((p) => p.id);
  const parts = range.parts ?? (nonPiano.length > 0 ? nonPiano : score.parts.map((p) => p.id));
  const wanted = new Set(parts);
  const all = soundingNotes(score, range.fromMeasure, range.toMeasure).filter((n) => wanted.has(n.part));
  // one attack per part and start time (a chord is one attack)
  const byKey = new Map<string, { part: string; start: number; end: number; bar: number }>();
  for (const n of all) {
    const k = `${n.part}|${n.start}`;
    const a = byKey.get(k);
    if (a) a.end = Math.max(a.end, n.end);
    else byKey.set(k, { part: n.part, start: n.start, end: n.end, bar: n.bar });
  }
  const attacks = [...byKey.values()];
  const lockAt = (from: number, to: number): number => {
    const times = [...new Set(attacks.filter((a) => a.bar >= from && a.bar <= to).map((a) => a.start))].sort((a, b) => a - b);
    let counted = 0;
    let locked = 0;
    for (const t of times) {
      const sounding = new Set(all.filter((n) => n.start <= t && t < n.end).map((n) => n.part));
      const starting = new Set(attacks.filter((a) => a.start === t).map((a) => a.part));
      if (sounding.size >= 3) {
        counted++;
        if (starting.size / sounding.size >= 0.8) locked++;
      }
    }
    return counted === 0 ? 0 : locked / counted;
  };
  const counts = new Map<string, number>();
  const shorts = new Map<string, number>();
  for (const a of attacks) {
    counts.set(a.part, (counts.get(a.part) ?? 0) + 1);
    if (a.end - a.start < 960) shorts.set(a.part, (shorts.get(a.part) ?? 0) + 1);
  }
  const values = parts.map((p) => counts.get(p) ?? 0);
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length));
  const cell = new Map<string, number>();
  for (const a of attacks) cell.set(`${a.part}|${a.bar}`, (cell.get(`${a.part}|${a.bar}`) ?? 0) + 1);
  const bars = range.toMeasure - range.fromMeasure + 1;
  const perBar: RhythmFacts['perBar'] = [];
  for (let bar = range.fromMeasure; bar <= range.toMeasure; bar++) {
    const row: Record<string, number> = {};
    for (const p of parts) row[p] = cell.get(`${p}|${bar}`) ?? 0;
    perBar.push({ bar, attacks: row, lockstep: lockAt(bar, bar) });
  }
  return {
    parts,
    perPart: parts.map((part) => ({ part, attacks: counts.get(part) ?? 0, shortShare: counts.get(part) ? (shorts.get(part) ?? 0) / counts.get(part)! : 0 })),
    lockstep: lockAt(range.fromMeasure, range.toMeasure),
    spread: mean === 0 ? 0 : sd / mean,
    busyShare: [...cell.values()].filter((c) => c >= 8).length / Math.max(1, parts.length * bars),
    longShare: attacks.length === 0 ? 0 : attacks.filter((a) => a.end - a.start >= 1920).length / attacks.length,
    perBar,
  };
}
