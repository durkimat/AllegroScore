import { keyAt, parseVoiceKey, tempoAt, timeAt } from './model';
import type { Measure, Score } from './model';

export interface SliceOptions {
  /** 0-based inclusive. */
  fromMeasure: number;
  toMeasure: number;
  /** Part IDs to keep (in score order). Default: all parts. */
  parts?: string[];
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
      if (bpm !== undefined) out.tempo = { bpm, beatUnit: 'quarter' };
    }
    return out;
  });
  return { ...score, parts, measures };
}
