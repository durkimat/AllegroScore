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

const SHARP_NAMES: [Step, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
const FLAT_NAMES: [Step, number][] = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];

/** A MIDI note number spelled for a key: sharps in sharp keys, flats in flat keys. */
export function spellMidi(midi: number, fifths: number): Pitch {
  const [step, alter] = (fifths >= 0 ? SHARP_NAMES : FLAT_NAMES)[((midi % 12) + 12) % 12]!;
  return { step, alter, octave: Math.floor((midi - alter) / 12) - 1 };
}

