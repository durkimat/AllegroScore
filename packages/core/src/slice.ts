import { clefAt, keyAt, parseVoiceKey, staffKey, tempoAt, timeAt } from './model';
import type { Measure, Score } from './model';

export interface SliceOptions {
  /** 0-based inclusive. */
  fromMeasure: number;
  toMeasure: number;
  /** Part IDs to keep (in score order). Default: all parts. */
  parts?: string[];
  /** Put the tempo in force at the start on the first bar (default true). Print sections turn it off so it is not repeated on every page. */
  carryTempo?: boolean;
}

/**
 * Extracts a sub-score: some measures of some parts. IDs are preserved, and the first measure carries the key, time and tempo
 * in force at that point. Used for focus views (phones) and for rendering a selection with its surroundings.
 */
export function sliceScore(score: Score, options: SliceOptions): Score {
  const { fromMeasure, toMeasure } = options;
  if (fromMeasure < 0 || toMeasure >= score.measures.length || fromMeasure > toMeasure) {
    throw new Error(`Invalid measure range ${fromMeasure}..${toMeasure} for a score of ${score.measures.length} measures`);
  }
  const keep = options.parts ? new Set(options.parts) : undefined;
  if (keep) for (const id of keep) if (!score.parts.some((p) => p.id === id)) throw new Error(`Unknown part '${id}'`);
  const parts = score.parts.filter((p) => !keep || keep.has(p.id));
  const measures: Measure[] = score.measures.slice(fromMeasure, toMeasure + 1).map((m, i) => {
    const voices: Measure['voices'] = {};
    for (const [key, events] of Object.entries(m.voices)) if (!keep || keep.has(parseVoiceKey(key).part)) voices[key] = events;
    const out: Measure = { ...m, voices };
    if (i === 0) {
      out.key = keyAt(score, fromMeasure);
      out.time = timeAt(score, fromMeasure);
      const bpm = tempoAt(score, fromMeasure);
      if (bpm !== undefined && options.carryTempo !== false) out.tempo = { bpm, beatUnit: 'quarter' };
      // Clefs in force at the start (a clef change before this point would otherwise be lost).
      if (fromMeasure > 0) {
        const clefs: Record<string, ReturnType<typeof clefAt>> = { ...(m.clefs ?? {}) };
        for (const p of parts) p.staves.forEach((_, si) => { clefs[staffKey(p.id, si)] ??= clefAt(score, p.id, si, fromMeasure); });
        out.clefs = clefs;
      }
    }
    return out;
  });
  return { ...score, parts, measures };
}
