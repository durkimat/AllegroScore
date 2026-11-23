import { eventTicks, measureLength, parseVoiceKey } from './model';
import type { Score } from './model';

export interface Problem {
  severity: 'error' | 'warning' | 'info';
  /** `measure-duration`, or the ID of a voice-leading rule (see `rules.ts`). */
  code: string;
  measureId: string;
  measureNumber: number;
  /** The voice key, or for rules between two lines the keys joined with `+`. */
  voice: string;
  message: string;
  /** Events involved, when the problem concerns particular notes. */
  eventIds?: string[];
}

export interface ValidationOptions {
  /**
   * Strict (default): every voice that has events must fill its measure exactly.
   * Set false to allow irregular bars (pick-ups, cadenzas); they are then reported as warnings instead.
   */
  strictMeasureDuration?: boolean;
}

/** Checks that each voice's events add up to the measure length. Empty voices are allowed (treated as not yet written). */
export function validateScore(score: Score, options: ValidationOptions = {}): Problem[] {
  const strict = options.strictMeasureDuration ?? true;
  const problems: Problem[] = [];
  score.measures.forEach((measure, mi) => {
    const expected = measureLength(score, mi);
    for (const [voice, events] of Object.entries(measure.voices)) {
      if (events.length === 0) continue;
      const actual = events.reduce((sum, e) => sum + eventTicks(e), 0);
      if (actual !== expected) {
        const ref = parseVoiceKey(voice);
        problems.push({
          severity: strict ? 'error' : 'warning',
          code: 'measure-duration',
          measureId: measure.id,
          measureNumber: mi + 1,
          voice,
          message: `m${mi + 1} ${ref.part}: duration ${actual / 960} beats (quarter=1), expected ${expected / 960}`,
        });
      }
    }
  });
  return problems;
}
