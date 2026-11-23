import type { Score, ScoreEvent } from './model';
import { parseVoiceKey } from './model';

export interface StaffRef {
  part: string;
  staff: number;
}

/**
 * A rectangular selection on the score: some staves, over a range of measures (0-based, inclusive).
 * This is what Prof works from: either existing music or empty bars the user wants filled.
 */
export interface Selection {
  staves: StaffRef[];
  fromMeasure: number;
  toMeasure: number;
}

export function normalizeSelection(score: Score, sel: Selection): Selection {
  const last = score.measures.length - 1;
  const from = Math.max(0, Math.min(sel.fromMeasure, sel.toMeasure));
  const to = Math.min(last, Math.max(sel.fromMeasure, sel.toMeasure));
  if (sel.staves.length === 0) throw new Error('A selection needs at least one staff');
  for (const s of sel.staves) {
    const part = score.parts.find((p) => p.id === s.part);
    if (!part || s.staff < 0 || s.staff >= part.staves.length) throw new Error(`Selection refers to unknown staff ${s.part}:${s.staff}`);
  }
  return { staves: sel.staves, fromMeasure: from, toMeasure: to };
}

/** All events inside the selection, in measure order. */
export function selectionEvents(score: Score, sel: Selection): ScoreEvent[] {
  const n = normalizeSelection(score, sel);
  const out: ScoreEvent[] = [];
  for (let mi = n.fromMeasure; mi <= n.toMeasure; mi++) {
    for (const [key, events] of Object.entries(score.measures[mi]!.voices)) {
      const v = parseVoiceKey(key);
      if (n.staves.some((s) => s.part === v.part && s.staff === v.staff)) out.push(...events);
    }
  }
  return out;
}

/** True if the selection contains no notes or rests: the "fill these empty bars" case. */
export function isEmptySelection(score: Score, sel: Selection): boolean {
  return selectionEvents(score, sel).length === 0;
}
