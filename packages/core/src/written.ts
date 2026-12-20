import { CommandError } from './commands';
import type { KeySignature, Part, PartTransposition, Score, ScoreEvent } from './model';
import { keyAt } from './model';
import { parsePitch, toMidi } from './pitch';
import type { Pitch } from './pitch';
import type { PartPreset } from './presets';
import { PART_PRESETS } from './presets';
import { invertDirection, transposeKey, transposePitch } from './transpose';

/**
 * Written pitch and sounding pitch. The score always holds sounding (concert) pitch. A transposing part (B-flat clarinet, alto saxophone, horn in F, double bass, piccolo...)
 * is shown and exported in written pitch, which is its sounding pitch moved by the opposite of its transposition. Everything else (playback, the rule checks, the analysis,
 * what Prof and an assistant read) works on sounding pitch, so a part's transposition never changes what the music is.
 */

export const isTransposing = (part: Pick<Part, 'transpose'>): boolean => part.transpose !== undefined && (part.transpose.steps !== 0 || part.transpose.semitones !== 0);


/** The same pitch spelled with at most one accidental, when moving by an interval would need a double sharp or flat. */
function respell(p: Pitch, semitoneShift: number): Pitch {
  const midi = toMidi(p) + semitoneShift;
  const pc = ((midi % 12) + 12) % 12;
  const names: Pitch[] = [
    { step: 'C', alter: 0, octave: 0 }, { step: 'C', alter: 1, octave: 0 }, { step: 'D', alter: 0, octave: 0 }, { step: 'E', alter: -1, octave: 0 }, { step: 'E', alter: 0, octave: 0 }, { step: 'F', alter: 0, octave: 0 },
    { step: 'F', alter: 1, octave: 0 }, { step: 'G', alter: 0, octave: 0 }, { step: 'A', alter: -1, octave: 0 }, { step: 'A', alter: 0, octave: 0 }, { step: 'B', alter: -1, octave: 0 }, { step: 'B', alter: 0, octave: 0 },
  ];
  const base = names[pc]!;
  const octave = Math.floor((midi - base.alter) / 12) - 1;
  return { step: base.step, alter: base.alter, octave };
}

/** Moves a pitch by an interval, spelled by letter distance, or by the nearest plain spelling when that would need a double sharp or flat. */
export function movePitch(p: Pitch, i: PartTransposition): Pitch {
  try {
    return transposePitch(p, i);
  } catch (e) {
    if (!(e instanceof CommandError)) throw e;
    return respell(p, i.semitones);
  }
}

/** A sounding pitch as the part writes it. */
export function writtenPitch(p: Pitch, part: Pick<Part, 'transpose'>): Pitch {
  return part.transpose && isTransposing(part) ? movePitch(p, invertDirection(part.transpose)) : p;
}

/** A pitch as the part writes it, as the sounding pitch. */
export function soundingPitch(p: Pitch, part: Pick<Part, 'transpose'>): Pitch {
  return part.transpose && isTransposing(part) ? movePitch(p, part.transpose) : p;
}

/** Fewest-accidentals key signature for a tonic that cannot be spelled directly. */
function nearestKey(key: KeySignature, semitones: number): KeySignature {
  const mod = (n: number, m: number) => ((n % m) + m) % m;
  // each step round the circle of fifths adds 7 semitones: find the fifths count with the same pitch class and the fewest accidentals
  const target = mod(key.fifths * 7 + semitones, 12);
  let best = mod(target * 7, 12);
  if (best > 6) best -= 12;
  return { fifths: best, mode: key.mode };
}

/** The key signature a transposing part shows for a sounding key. */
export function writtenKey(key: KeySignature, part: Pick<Part, 'transpose'>): KeySignature {
  if (!part.transpose || !isTransposing(part)) return key;
  const back = invertDirection(part.transpose);
  try {
    return transposeKey(key, back);
  } catch (e) {
    if (!(e instanceof CommandError)) throw e;
    return nearestKey(key, back.semitones);
  }
}

/** The sounding key for a key signature as a transposing part writes it. */
export function soundingKey(key: KeySignature, part: Pick<Part, 'transpose'>): KeySignature {
  if (!part.transpose || !isTransposing(part)) return key;
  try {
    return transposeKey(key, part.transpose);
  } catch (e) {
    if (!(e instanceof CommandError)) throw e;
    return nearestKey(key, part.transpose.semitones);
  }
}

/** The written key at a bar of a transposing part. */
export const writtenKeyAt = (score: Score, part: Pick<Part, 'transpose'>, measureIndex: number): KeySignature => writtenKey(keyAt(score, measureIndex), part);

export function writtenEvent(e: ScoreEvent, part: Pick<Part, 'transpose'>): ScoreEvent {
  return e.pitches.length === 0 || !isTransposing(part) ? e : { ...e, pitches: e.pitches.map((p) => writtenPitch(p, part)) };
}

/* ---------- instruments: ranges and the preset a part was made from ---------- */

export interface InstrumentRangeMidi {
  low: number;
  high: number;
  comfortLow: number;
  comfortHigh: number;
}

export const presetOf = (part: Pick<Part, 'instrument'>): PartPreset | undefined => (part.instrument ? PART_PRESETS.find((p) => p.key === part.instrument) : undefined);

/** Sounding range of a preset in MIDI numbers, if it has one. */
export function presetRange(preset: PartPreset): InstrumentRangeMidi | undefined {
  const r = preset.range;
  return r ? { low: toMidi(parsePitch(r.low)), high: toMidi(parsePitch(r.high)), comfortLow: toMidi(parsePitch(r.comfortLow)), comfortHigh: toMidi(parsePitch(r.comfortHigh)) } : undefined;
}

/** The instrument facts a writer needs, in a line of words: sounding range and how the part is written. Empty when the part has no known instrument. */
export function instrumentFacts(part: Part): string | undefined {
  const preset = presetOf(part);
  const r = preset?.range;
  if (!preset || !r) return undefined;
  const written = part.transpose && isTransposing(part)
    ? `; its music is written ${Math.abs(part.transpose.semitones)} semitone${Math.abs(part.transpose.semitones) === 1 ? '' : 's'} ${part.transpose.semitones < 0 ? 'higher' : 'lower'} than it sounds (the notation you read and write is always the SOUNDING pitch)`
    : '';
  return `${part.name}${part.name === preset.name ? '' : ` (${preset.name})`}: sounding range ${r.low}-${r.high}, comfortable ${r.comfortLow}-${r.comfortHigh}${written}`;
}
