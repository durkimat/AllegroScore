import { isDrumPart } from './drums';
import { CommandError } from './commands';
import { transposeChordSymbol } from './chords';
import type { Command } from './commands';
import { keyToText, textToKey } from './notation/shared';
import { nextEventInVoice } from './entry';
import type { KeySignature, Score } from './model';
import { STEPS, toMidi } from './pitch';
import type { Pitch, Step } from './pitch';
import { normalizeSelection } from './selection';
import type { Selection } from './selection';
import { parseVoiceKey } from './model';
import { updateEvent } from './edit';

/** A musical interval as letter steps and semitones, positive up, negative down. A major third is {steps: 2, semitones: 4}. */
export interface Interval {
  steps: number;
  semitones: number;
}

export const INTERVALS = {
  'minor 2nd': { steps: 1, semitones: 1 },
  'major 2nd': { steps: 1, semitones: 2 },
  'minor 3rd': { steps: 2, semitones: 3 },
  'major 3rd': { steps: 2, semitones: 4 },
  'perfect 4th': { steps: 3, semitones: 5 },
  'augmented 4th': { steps: 3, semitones: 6 },
  'diminished 5th': { steps: 4, semitones: 6 },
  'perfect 5th': { steps: 4, semitones: 7 },
  'minor 6th': { steps: 5, semitones: 8 },
  'major 6th': { steps: 5, semitones: 9 },
  'minor 7th': { steps: 6, semitones: 10 },
  'major 7th': { steps: 6, semitones: 11 },
  octave: { steps: 7, semitones: 12 },
} as const satisfies Record<string, Interval>;
export type IntervalName = keyof typeof INTERVALS;

export const invertDirection = (i: Interval): Interval => ({ steps: -i.steps, semitones: -i.semitones });

const STEP_SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Moves a pitch by an interval, spelling it by letter distance (so E-flat up a major third is G, not F-sharp-sharp). */
export function transposePitch(p: Pitch, i: Interval): Pitch {
  const index = p.octave * 7 + STEPS.indexOf(p.step) + i.steps;
  const octave = Math.floor(index / 7);
  const step = STEPS[index - octave * 7]!;
  const alter = toMidi(p) + i.semitones - (12 * (octave + 1) + STEP_SEMITONES[step]);
  if (Math.abs(alter) > 2) {
    throw new CommandError(`Transposing would need more than a double sharp or flat on ${p.step}${p.octave}; try the enharmonic interval.`);
  }
  return { step, octave, alter };
}

/** The key signature after transposing. Throws if the result needs more than 7 sharps or flats. */
export function transposeKey(key: KeySignature, i: Interval): KeySignature {
  const [tonicName, mode] = keyToText(key).split(' ') as [string, string];
  const tonic = transposePitch({ step: tonicName[0] as Step, alter: tonicName[1] === '#' ? 1 : tonicName[1] === 'b' ? -1 : 0, octave: 4 }, i);
  const name = `${tonic.step}${tonic.alter === 1 ? '#' : tonic.alter === -1 ? 'b' : ''}`;
  const next = tonic.alter >= -1 && tonic.alter <= 1 ? textToKey(name, mode) : undefined;
  if (!next) throw new CommandError('Transposing the key signature would need more than 7 sharps or flats. Try the enharmonic interval (for example a diminished 5th instead of an augmented 4th).');
  return next;
}

/**
 * Transposes every pitched event in the selected region (all voices) by an interval. Key signatures are left alone.
 * A tie that would leave the region is removed, since its two notes would no longer match.
 */
export function transposeRegion(score: Score, selection: Selection, interval: Interval): Command {
  const sel = normalizeSelection(score, selection);
  const inRegion = new Set<string>();
  const drumParts = new Set(score.parts.filter(isDrumPart).map((p) => p.id));
  const targets: { id: string }[] = [];
  for (let m = sel.fromMeasure; m <= sel.toMeasure; m++) {
    for (const [key, events] of Object.entries(score.measures[m]!.voices)) {
      const v = parseVoiceKey(key);
      if (!sel.staves.some((s) => s.part === v.part && s.staff === v.staff)) continue;
      if (drumParts.has(v.part)) continue; // moving a drum part would change which drum each hit is
      for (const e of events) {
        inRegion.add(e.id);
        if (e.pitches.length > 0) targets.push({ id: e.id });
      }
    }
  }
  const commands: Command[] = targets.map(({ id }) => {
    const e = score.measures.flatMap((m) => Object.values(m.voices).flat()).find((x) => x.id === id)!;
    const next = nextEventInVoice(score, id);
    const leaves = e.tieToNext && (!next || !inRegion.has(next.id));
    return updateEvent(score, id, { pitches: e.pitches.map((p) => transposePitch(p, interval)), ...(leaves ? { tieToNext: false } : {}) });
  });
  return { type: 'batch', label: 'Transpose', commands };
}

/** Transposes the whole score: every note, and (optionally) every key signature change. */
export function transposeScore(score: Score, interval: Interval, options: { keys?: boolean } = {}): Command {
  const staves = score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
  const commands: Command[] = [transposeRegion(score, { staves, fromMeasure: 0, toMeasure: score.measures.length - 1 }, interval)];
  if (options.keys ?? true) {
    for (const m of score.measures) if (m.key) commands.push({ type: 'setKey', measureId: m.id, key: transposeKey(m.key, interval) });
  }
  // Chord symbols sound with the notes, so they always move with them.
  for (const m of score.measures) if (m.harmony?.length) commands.push({ type: 'setChords', measureId: m.id, chords: m.harmony.map((h) => ({ at: h.at, symbol: transposeChordSymbol(h.symbol, interval) })) });
  return { type: 'batch', label: 'Transpose score', commands };
}
