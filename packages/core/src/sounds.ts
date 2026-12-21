import type { Part } from './model';

/** Playback sounds. `program` is the General MIDI program number (1-128) written to MusicXML and MIDI files. */
export interface SoundInfo {
  key: string;
  name: string;
  program: number;
}

export const SOUNDS: readonly SoundInfo[] = [
  { key: 'piano', name: 'Piano', program: 1 },
  { key: 'organ', name: 'Organ', program: 20 },
  { key: 'choir', name: 'Choir (aah)', program: 53 },
  { key: 'voice', name: 'Solo voice (ooh)', program: 54 },
  { key: 'strings', name: 'String ensemble', program: 49 },
  { key: 'violin', name: 'Violin', program: 41 },
  { key: 'viola', name: 'Viola', program: 42 },
  { key: 'cello', name: 'Cello', program: 43 },
  { key: 'bass', name: 'Double bass', program: 44 },
  { key: 'flute', name: 'Flute', program: 74 },
  { key: 'oboe', name: 'Oboe', program: 69 },
  { key: 'clarinet', name: 'Clarinet', program: 72 },
  { key: 'bassoon', name: 'Bassoon', program: 71 },
  { key: 'horn', name: 'Horn', program: 61 },
  { key: 'trumpet', name: 'Trumpet', program: 57 },
  { key: 'trombone', name: 'Trombone', program: 58 },
  { key: 'guitar', name: 'Guitar', program: 25 },
  { key: 'sax', name: 'Saxophone', program: 66 },
  { key: 'tuba', name: 'Tuba', program: 59 },
  /** Drums and percussion play on the General MIDI drum channel; each note's pitch number picks the drum (see `drums.ts`). */
  { key: 'drums', name: 'Drum kit', program: 1 },
];

export const soundInfo = (key: string): SoundInfo | undefined => SOUNDS.find((s) => s.key === key);

/** The sound for a General MIDI program: exact match, else the nearest family, else undefined. */
export function soundForProgram(program: number): string | undefined {
  const exact = SOUNDS.find((s) => s.program === program);
  if (exact) return exact.key;
  if (program >= 1 && program <= 8) return 'piano';
  if (program >= 17 && program <= 24) return 'organ';
  if (program >= 25 && program <= 32) return 'guitar';
  if (program >= 41 && program <= 52) return 'strings';
  if (program >= 53 && program <= 56) return 'choir';
  if (program >= 57 && program <= 64) return program <= 58 ? 'trumpet' : 'horn';
  if (program >= 65 && program <= 80) return 'flute';
  return undefined;
}

const NAME_HINTS: [RegExp, string][] = [
  [/drum|percussion|\bkit\b/i, 'drums'],
  [/soprano|alto|tenor|bass(?!oon)|choir|chorus|sopran|vocal|voice|sing/i, 'choir'],
  [/organ/i, 'organ'],
  [/violin/i, 'violin'], [/viola/i, 'viola'], [/cello/i, 'cello'], [/double bass|contrabass/i, 'bass'], [/string/i, 'strings'],
  [/flute|piccolo/i, 'flute'], [/oboe/i, 'oboe'], [/clarinet/i, 'clarinet'], [/bassoon/i, 'bassoon'],
  [/horn/i, 'horn'], [/trumpet/i, 'trumpet'], [/trombone/i, 'trombone'], [/sax/i, 'sax'], [/tuba|euphonium|sousaphone/i, 'tuba'], [/guitar/i, 'guitar'], [/piano|keyboard/i, 'piano'],
];

/** The sound a part plays: its own choice, else a guess from its name, else piano. */
export function soundOf(part: Pick<Part, 'name' | 'sound'>): string {
  if (part.sound && soundInfo(part.sound)) return part.sound;
  return NAME_HINTS.find(([re]) => re.test(part.name))?.[1] ?? 'piano';
}
