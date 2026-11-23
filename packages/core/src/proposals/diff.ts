import type { Score, ScoreEvent } from '../model';
import type { EventDiff } from '../notation/apply';
import type { StaffRef } from '../selection';

export interface ProposalRange {
  /** 0-based inclusive. */
  fromMeasure: number;
  toMeasure: number;
  staves: StaffRef[];
}

const sameEvent = (a: ScoreEvent, b: ScoreEvent): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Compares two scores inside a range and reports which events changed, were added or removed (matched by event ID).
 * Used for proposals, and again after the user edits inside a proposal.
 */
export function diffScores(base: Score, next: Score, range: ProposalRange): EventDiff {
  const diff: EventDiff = { changed: [], added: [], removed: [] };
  const baseById = new Map<string, ScoreEvent>();
  const nextById = new Map<string, ScoreEvent>();
  const collect = (score: Score, into: Map<string, ScoreEvent>) => {
    for (const m of score.measures) {
      const mi = score.measures.indexOf(m);
      if (mi < range.fromMeasure || mi > range.toMeasure) continue;
      for (const [key, events] of Object.entries(m.voices)) {
        const [part, staff] = key.split(':');
        if (!range.staves.some((s) => s.part === part && s.staff === Number(staff))) continue;
        for (const e of events) into.set(e.id, e);
      }
    }
  };
  collect(base, baseById);
  collect(next, nextById);
  for (const [id, e] of nextById) {
    const old = baseById.get(id);
    if (!old) diff.added.push(id);
    else if (!sameEvent(old, e)) diff.changed.push(id);
  }
  for (const id of baseById.keys()) if (!nextById.has(id)) diff.removed.push(id);
  return diff;
}

/**
 * True if nothing a proposal depends on has changed since `base`: for every measure/voice in its range, the event list is the
 * same object (scores share structure, so this is a cheap reference check) or has equal content.
 * Measures are matched by ID, so inserting bars elsewhere does not make a proposal stale.
 */
export function rangeUnchanged(base: Score, current: Score, range: ProposalRange): boolean {
  for (let mi = range.fromMeasure; mi <= range.toMeasure; mi++) {
    const bm = base.measures[mi];
    if (!bm) return false;
    const cm = current.measures.find((m) => m.id === bm.id);
    if (!cm) return false;
    for (const s of range.staves) {
      const prefix = `${s.part}:${s.staff}:`;
      const keys = new Set([...Object.keys(bm.voices), ...Object.keys(cm.voices)].filter((k) => k.startsWith(prefix)));
      for (const k of keys) {
        const a = bm.voices[k] ?? [];
        const b = cm.voices[k] ?? [];
        if (a !== b && JSON.stringify(a) !== JSON.stringify(b)) return false;
      }
    }
  }
  return true;
}

