export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

/** A sounding pitch: letter, chromatic alteration (-2..2) and scientific octave (C4 = middle C). */
export interface Pitch {
  step: Step;
  alter: number;
  octave: number;
}

const STEP_SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const STEPS: readonly Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

export function isStep(value: string): value is Step {
  return (STEPS as readonly string[]).includes(value);
}

/** MIDI note number (C4 = 60). */
export function toMidi(p: Pitch): number {
  return 12 * (p.octave + 1) + STEP_SEMITONES[p.step] + p.alter;
}

export function pitchToString(p: Pitch): string {
  const acc = p.alter > 0 ? '#'.repeat(p.alter) : p.alter < 0 ? 'b'.repeat(-p.alter) : '';
  return `${p.step}${acc}${p.octave}`;
}

/** Parses scientific pitch notation such as `C4`, `F#5`, `Bb3`, `Ebb2`, `Cn4`. Throws on invalid input. */
export function parsePitch(text: string): Pitch {
  const m = /^([A-G])(##|bb|#|b|n)?(-?\d)$/.exec(text);
  if (!m) throw new Error(`Invalid pitch '${text}'`);
  const acc = m[2] ?? '';
  const alter = acc === '##' ? 2 : acc === '#' ? 1 : acc === 'bb' ? -2 : acc === 'b' ? -1 : 0;
  return { step: m[1] as Step, alter, octave: Number(m[3]) };
}
