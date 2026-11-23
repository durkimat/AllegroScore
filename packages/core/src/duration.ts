/** Ticks per quarter note. 960 divides evenly by 3 and 5 for triplets/quintuplets and matches common MIDI practice. */
export const TICKS_PER_QUARTER = 960;
export const TICKS_PER_WHOLE = TICKS_PER_QUARTER * 4;

export type DurationBase = 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd';
export type Dots = 0 | 1 | 2;

export interface Duration {
  base: DurationBase;
  dots: Dots;
}

const BASE_TICKS: Record<DurationBase, number> = {
  whole: TICKS_PER_WHOLE,
  half: TICKS_PER_WHOLE / 2,
  quarter: TICKS_PER_WHOLE / 4,
  eighth: TICKS_PER_WHOLE / 8,
  '16th': TICKS_PER_WHOLE / 16,
  '32nd': TICKS_PER_WHOLE / 32,
};

export function durationTicks(d: Duration): number {
  const base = BASE_TICKS[d.base];
  return d.dots === 0 ? base : d.dots === 1 ? (base * 3) / 2 : (base * 7) / 4;
}

/** Length of a measure in ticks for a time signature such as 3/4 or 6/8. */
export function measureTicks(beats: number, beatType: number): number {
  return (beats * TICKS_PER_WHOLE) / beatType;
}

export const dur = (base: DurationBase, dots: Dots = 0): Duration => ({ base, dots });
