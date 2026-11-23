import { durationTicks, measureTicks } from './duration';
import { timeAt, parseVoiceKey } from './model';
import type { Score } from './model';

export interface Problem {
  severity: 'error' | 'warning';
  code: 'measure-duration';
  measureId: string;
  measureNumber: number;
  voice: string;
  message: string;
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
    const t = timeAt(score, mi);
    const expected = measureTicks(t.beats, t.beatType);
    for (const [voice, events] of Object.entries(measure.voices)) {
      if (events.length === 0) continue;
      const actual = events.reduce((sum, e) => sum + durationTicks(e.duration), 0);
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
