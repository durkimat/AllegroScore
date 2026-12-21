import type { Part } from './model';

/** Playback sounds. `program` is the General MIDI program number (1-128) written to MusicXML and MIDI files. */
export interface SoundInfo {
  key: string;
  name: string;
  program: number;
  group: string;
}

/** Drums and percussion on the drum kit play on the General MIDI drum channel; each note's pitch number picks the drum (see `drums.ts`). */
export const SOUNDS: readonly SoundInfo[] = [
  { key: 'piano', name: 'Piano', program: 1, group: 'Keyboards' },
  { key: 'electric-piano', name: 'Electric piano', program: 5, group: 'Keyboards' },
  { key: 'harpsichord', name: 'Harpsichord', program: 7, group: 'Keyboards' },
  { key: 'celesta', name: 'Celesta', program: 9, group: 'Keyboards' },
  { key: 'organ', name: 'Organ', program: 20, group: 'Keyboards' },
  { key: 'accordion', name: 'Accordion', program: 22, group: 'Keyboards' },
  { key: 'choir', name: 'Choir (aah)', program: 53, group: 'Voices' },
  { key: 'voice', name: 'Solo voice (ooh)', program: 54, group: 'Voices' },
  { key: 'violin', name: 'Violin', program: 41, group: 'Strings' },
  { key: 'viola', name: 'Viola', program: 42, group: 'Strings' },
  { key: 'cello', name: 'Cello', program: 43, group: 'Strings' },
  { key: 'bass', name: 'Double bass', program: 44, group: 'Strings' },
  { key: 'strings', name: 'String ensemble', program: 49, group: 'Strings' },
  { key: 'tremolo-strings', name: 'Strings, tremolo', program: 45, group: 'Strings' },
  { key: 'pizzicato-strings', name: 'Strings, pizzicato', program: 46, group: 'Strings' },
  { key: 'harp', name: 'Harp', program: 47, group: 'Strings' },
  { key: 'piccolo', name: 'Piccolo', program: 73, group: 'Woodwind' },
  { key: 'flute', name: 'Flute', program: 74, group: 'Woodwind' },
  { key: 'recorder', name: 'Recorder', program: 75, group: 'Woodwind' },
  { key: 'oboe', name: 'Oboe', program: 69, group: 'Woodwind' },
  { key: 'cor-anglais', name: 'Cor anglais', program: 70, group: 'Woodwind' },
  { key: 'clarinet', name: 'Clarinet', program: 72, group: 'Woodwind' },
  { key: 'bassoon', name: 'Bassoon', program: 71, group: 'Woodwind' },
  { key: 'soprano-sax', name: 'Soprano saxophone', program: 65, group: 'Woodwind' },
  { key: 'sax', name: 'Saxophone (alto)', program: 66, group: 'Woodwind' },
  { key: 'tenor-sax', name: 'Tenor saxophone', program: 67, group: 'Woodwind' },
  { key: 'baritone-sax', name: 'Baritone saxophone', program: 68, group: 'Woodwind' },
  { key: 'horn', name: 'Horn', program: 61, group: 'Brass' },
  { key: 'trumpet', name: 'Trumpet', program: 57, group: 'Brass' },
  { key: 'muted-trumpet', name: 'Trumpet, muted', program: 60, group: 'Brass' },
  { key: 'trombone', name: 'Trombone', program: 58, group: 'Brass' },
  { key: 'tuba', name: 'Tuba', program: 59, group: 'Brass' },
  { key: 'brass-section', name: 'Brass section', program: 62, group: 'Brass' },
  { key: 'timpani', name: 'Timpani', program: 48, group: 'Percussion' },
  { key: 'glockenspiel', name: 'Glockenspiel', program: 10, group: 'Percussion' },
  { key: 'vibraphone', name: 'Vibraphone', program: 12, group: 'Percussion' },
  { key: 'marimba', name: 'Marimba', program: 13, group: 'Percussion' },
  { key: 'xylophone', name: 'Xylophone', program: 14, group: 'Percussion' },
  { key: 'tubular-bells', name: 'Tubular bells', program: 15, group: 'Percussion' },
  { key: 'drums', name: 'Drum kit', program: 1, group: 'Percussion' },
  { key: 'guitar', name: 'Guitar', program: 25, group: 'Guitars and bass' },
  { key: 'electric-guitar', name: 'Electric guitar', program: 28, group: 'Guitars and bass' },
  { key: 'acoustic-bass', name: 'Acoustic bass', program: 33, group: 'Guitars and bass' },
  { key: 'electric-bass', name: 'Electric bass', program: 34, group: 'Guitars and bass' },
  { key: 'banjo', name: 'Banjo', program: 106, group: 'Guitars and bass' },
];

/** The groups sounds are listed under, in order. */
export const SOUND_GROUPS: readonly string[] = ['Keyboards', 'Voices', 'Strings', 'Woodwind', 'Brass', 'Percussion', 'Guitars and bass'];

export const soundInfo = (key: string): SoundInfo | undefined => SOUNDS.find((s) => s.key === key);

/** The sound for a General MIDI program: exact match, else the nearest family, else undefined. */
export function soundForProgram(program: number): string | undefined {
  const exact = SOUNDS.find((s) => s.program === program);
  if (exact) return exact.key;
  if (program >= 1 && program <= 8) return 'piano';
  if (program >= 17 && program <= 24) return 'organ';
  if (program >= 25 && program <= 32) return 'guitar';
  if (program >= 33 && program <= 40) return 'electric-bass';
  if (program >= 41 && program <= 52) return 'strings';
  if (program >= 53 && program <= 56) return 'choir';
  if (program >= 57 && program <= 64) return 'brass-section';
  if (program >= 65 && program <= 80) return 'flute';
  return undefined;
}

const NAME_HINTS: [RegExp, string][] = [
  [/drum|percussion|\bkit\b/i, 'drums'],
  [/bass clarinet/i, 'clarinet'], [/cor anglais|english horn/i, 'cor-anglais'], [/electric bass|bass guitar/i, 'electric-bass'],
  [/soprano sax/i, 'soprano-sax'], [/tenor sax/i, 'tenor-sax'], [/bari(tone)? sax/i, 'baritone-sax'], [/sax/i, 'sax'],
  [/double bass|contrabass/i, 'bass'],
  [/soprano|alto|tenor|bass(?!oon)|choir|chorus|sopran|vocal|voice|sing/i, 'choir'],
  [/timpani|kettle/i, 'timpani'], [/glock/i, 'glockenspiel'], [/vibraphone|vibes/i, 'vibraphone'], [/marimba/i, 'marimba'], [/xylo/i, 'xylophone'], [/tubular|chimes/i, 'tubular-bells'],
  [/celest/i, 'celesta'], [/harpsichord/i, 'harpsichord'], [/accordion/i, 'accordion'], [/harp/i, 'harp'], [/banjo/i, 'banjo'],
  [/organ/i, 'organ'],
  [/violin/i, 'violin'], [/viola/i, 'viola'], [/cello/i, 'cello'], [/double bass|contrabass/i, 'bass'], [/string/i, 'strings'],
  [/piccolo/i, 'piccolo'], [/recorder/i, 'recorder'], [/flute/i, 'flute'], [/oboe/i, 'oboe'], [/clarinet/i, 'clarinet'], [/bassoon/i, 'bassoon'],
  [/horn/i, 'horn'], [/trumpet/i, 'trumpet'], [/trombone/i, 'trombone'], [/tuba|euphonium|sousaphone/i, 'tuba'], [/electric guitar/i, 'electric-guitar'], [/guitar/i, 'guitar'], [/piano|keyboard/i, 'piano'],
];

/** The sound a part plays: its own choice, else a guess from its name, else piano. */
export function soundOf(part: Pick<Part, 'name' | 'sound'>): string {
  if (part.sound && soundInfo(part.sound)) return part.sound;
  return NAME_HINTS.find(([re]) => re.test(part.name))?.[1] ?? 'piano';
}
