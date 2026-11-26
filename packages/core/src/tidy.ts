import { applyCommand } from './commands';
import type { Command } from './commands';
import { stepPitch } from './entry';
import { keyAt, locateEvent, parseVoiceKey } from './model';
import type { Score } from './model';
import type { Problem } from './validate';

/**
 * "Tidy voice leading": the rules engine fixes what it can by itself, with no AI. It looks at the rule errors, and for the notes involved tries moving each
 * a step or two in the key, keeping a move only if it leaves fewer errors around that note, and repeats. It prefers to move the lower line of a pair (the melody
 * above is left alone where it can be), skips tied notes, and never claims more than it did: what it could not fix is still in `after`. The result is a list of
 * commands to show as a proposal and to accept or reject.
 */

export interface TidyOptions {
  /** The bars to tidy (0-based, inclusive). */
  fromMeasure: number;
  toMeasure: number;
  /** Rule problems for the given bars of a score (the app passes its style-aware check; a test or benchmark can pass its own). */
  check: (score: Score, window: { fromMeasure: number; toMeasure: number }) => Problem[];
  /** Most notes it may move (default 120) and most time it may take in milliseconds (default 10000). */
  maxMoves?: number;
  maxMs?: number;
}

export interface TidyResult {
  commands: Command[];
  moved: number;
  /** Rule errors in the range before and after. */
  before: number;
  after: number;
  /** Which voices had notes moved, and how many ("T2" -> 6). */
  byPart: Record<string, number>;
  /** The errors that remain, for telling the composer. */
  remaining: Problem[];
  stoppedBy: 'clean' | 'stuck' | 'moves' | 'time';
}

const errorsOf = (problems: Problem[]) => problems.filter((p) => p.severity === 'error');

export function tidyScore(score: Score, opts: TidyOptions): TidyResult {
  const last = score.measures.length - 1;
  const from = Math.max(0, opts.fromMeasure);
  const to = Math.min(last, opts.toMeasure);
  const maxMoves = opts.maxMoves ?? 120;
  const deadline = Date.now() + (opts.maxMs ?? 10_000);
  const errorsIn = (s: Score, f: number, t: number) => errorsOf(opts.check(s, { fromMeasure: f, toMeasure: t })).length;
  let cur = score;
  const commands: Command[] = [];
  const byPart: Record<string, number> = {};
  const before = errorsOf(opts.check(cur, { fromMeasure: from, toMeasure: to })).length;
  let stoppedBy: TidyResult['stoppedBy'] = 'stuck';
  let problems = errorsOf(opts.check(cur, { fromMeasure: from, toMeasure: to }));

  while (problems.length > 0) {
    if (commands.length >= maxMoves) { stoppedBy = 'moves'; break; }
    if (Date.now() > deadline) { stoppedBy = 'time'; break; }
    // The notes involved, the lower line of each pair first, then the most-involved first.
    const lower = new Map<string, number>();
    const any = new Map<string, number>();
    for (const p of problems) {
      const [upperKey] = p.voice.split('+');
      for (const id of p.eventIds ?? []) {
        any.set(id, (any.get(id) ?? 0) + 1);
        const loc = locateEvent(cur, id);
        if (loc && loc.voice !== upperKey) lower.set(id, (lower.get(id) ?? 0) + 1);
      }
    }
    const order = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    let best: { cmd: Command; delta: number; size: number; part: string } | undefined;
    for (const ids of [order(lower), order(any)]) {
      for (const id of ids.slice(0, 40)) {
        const loc = locateEvent(cur, id);
        // a chord is left alone: moving all its notes together would rewrite a divisi the composer wrote
        if (!loc || loc.event.pitches.length !== 1 || loc.event.tieToNext || loc.event.grace) continue;
        const prev = loc.index > 0 ? cur.measures[loc.measureIndex]!.voices[loc.voice]![loc.index - 1] : undefined;
        if (prev?.tieToNext) continue;
        const f = Math.max(0, loc.measureIndex - 1);
        const t = Math.min(last, loc.measureIndex + 1);
        const baseline = errorsIn(cur, f, t);
        const key = keyAt(cur, loc.measureIndex);
        for (const k of [1, -1, 2, -2]) {
          const cmd: Command = { type: 'setPitches', eventId: id, pitches: loc.event.pitches.map((p) => stepPitch(p, k, key)) };
          const delta = errorsIn(applyCommand(cur, cmd), f, t) - baseline;
          if (delta < 0 && (!best || delta < best.delta || (delta === best.delta && Math.abs(k) < best.size))) best = { cmd, delta, size: Math.abs(k), part: parseVoiceKey(loc.voice).part };
        }
      }
      if (best) break; // moving a lower line fixed something: do that before touching the upper lines
    }
    if (!best) { stoppedBy = 'stuck'; break; }
    cur = applyCommand(cur, best.cmd);
    commands.push(best.cmd);
    byPart[best.part] = (byPart[best.part] ?? 0) + 1;
    problems = errorsOf(opts.check(cur, { fromMeasure: from, toMeasure: to }));
    if (problems.length === 0) stoppedBy = 'clean';
  }
  if (problems.length === 0) stoppedBy = 'clean';
  return { commands, moved: commands.length, before, after: problems.length, byPart, remaining: problems, stoppedBy };
}
