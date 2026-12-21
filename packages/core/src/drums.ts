import { toMidi } from './pitch';
import type { Part } from './model';
import { soundOf } from './sounds';

/**
 * Drums and unpitched percussion. A drum part (sound `drums`, percussion clef) stores each hit as a pitch whose MIDI number IS the General MIDI
 * percussion note (36 = bass drum, 38 = snare ...), so playback and MIDI files need no translation. The staff position and notehead are only how a
 * hit is DRAWN: MusicXML carries them as `<unpitched>` display positions, with the real instrument in `<midi-unpitched>`.
 * Positions follow the usual drum-kit layout (bass drum bottom space, snare third space, hi-hat above the staff). The table is our own choice,
 * kept deliberately plain; it is not taken from any publisher's drum key.
 */
export interface DrumInfo {
  name: string;
  /** Display position on a percussion staff, written like a treble-clef pitch. */
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  octave: number;
  notehead?: 'x' | 'diamond' | 'triangle' | 'circle-x';
}

const D = (name: string, step: DrumInfo['step'], octave: number, notehead?: DrumInfo['notehead']): DrumInfo => ({ name, step, octave, ...(notehead ? { notehead } : {}) });

export const DRUMS: Readonly<Record<number, DrumInfo>> = {
  35: D('Acoustic bass drum', 'F', 4),
  36: D('Bass drum', 'F', 4),
  37: D('Side stick', 'C', 5, 'x'),
  38: D('Snare drum', 'C', 5),
  39: D('Hand clap', 'D', 5, 'x'),
  40: D('Electric snare', 'C', 5),
  41: D('Low floor tom', 'A', 4),
  42: D('Closed hi-hat', 'G', 5, 'x'),
  43: D('High floor tom', 'A', 4),
  44: D('Pedal hi-hat', 'D', 4, 'x'),
  45: D('Low tom', 'D', 5),
  46: D('Open hi-hat', 'G', 5, 'circle-x'),
  47: D('Low-mid tom', 'D', 5),
  48: D('High-mid tom', 'E', 5),
  49: D('Crash cymbal', 'A', 5, 'x'),
  50: D('High tom', 'E', 5),
  51: D('Ride cymbal', 'F', 5, 'x'),
  52: D('Chinese cymbal', 'B', 5, 'x'),
  53: D('Ride bell', 'F', 5, 'diamond'),
  54: D('Tambourine', 'F', 5, 'triangle'),
  55: D('Splash cymbal', 'B', 5, 'x'),
  56: D('Cowbell', 'E', 5, 'triangle'),
  57: D('Crash cymbal 2', 'A', 5, 'x'),
  58: D('Vibraslap', 'G', 4, 'x'),
  59: D('Ride cymbal 2', 'F', 5, 'x'),
  60: D('High bongo', 'E', 4, 'diamond'),
  61: D('Low bongo', 'D', 4, 'diamond'),
  62: D('Muted high conga', 'B', 4, 'x'),
  63: D('Open high conga', 'B', 4),
  64: D('Low conga', 'G', 4),
  65: D('High timbale', 'F', 5, 'diamond'),
  66: D('Low timbale', 'E', 4),
  67: D('High agogo', 'C', 6, 'triangle'),
  68: D('Low agogo', 'B', 5, 'triangle'),
  69: D('Cabasa', 'G', 5, 'diamond'),
  70: D('Maracas', 'A', 5, 'diamond'),
  71: D('Short whistle', 'C', 6, 'diamond'),
  72: D('Long whistle', 'C', 6, 'diamond'),
  73: D('Short guiro', 'G', 4, 'diamond'),
  74: D('Long guiro', 'G', 4, 'diamond'),
  75: D('Claves', 'C', 6, 'x'),
  76: D('High wood block', 'D', 6, 'x'),
  77: D('Low wood block', 'C', 6, 'x'),
  78: D('Muted cuica', 'A', 4, 'diamond'),
  79: D('Open cuica', 'A', 4, 'diamond'),
  80: D('Muted triangle', 'E', 6, 'triangle'),
  81: D('Open triangle', 'E', 6, 'triangle'),
};

export const isDrumNote = (midi: number): boolean => midi in DRUMS;

/** The drum most usually written at a staff position, for turning a click on a percussion staff into a hit (and for files that give only positions). */
export function drumAtPosition(step: string, octave: number): number | undefined {
  // where two drums share a position, the main one of the pair (bass drum, snare, low floor tom, low tom, high-mid tom) comes first
  for (const n of [36, 38, 41, 45, 48]) if (DRUMS[n]!.step === step && DRUMS[n]!.octave === octave) return n;
  for (const [n, d] of Object.entries(DRUMS)) if (d.step === step && d.octave === octave && !d.notehead) return Number(n);
  for (const [n, d] of Object.entries(DRUMS)) if (d.step === step && d.octave === octave) return Number(n);
  return undefined;
}

export const isDrumPart = (part: Pick<Part, 'name' | 'sound'>): boolean => soundOf(part) === 'drums';

/** The General MIDI drum number of a hit (its pitch's MIDI number). */
export const drumNumber = (p: Parameters<typeof toMidi>[0]): number => toMidi(p);
