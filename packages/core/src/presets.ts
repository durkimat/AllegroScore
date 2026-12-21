import type { Command } from './commands';
import type { IdGenerator } from './ids';
import type { ClefSign, KeySignature, Part, PartTransposition, Score, TimeSignature } from './model';
import { createScore } from './score';

/** Common instruments: a name, an ID stem and one clef per staff. */
export interface PartPreset {
  key: string;
  name: string;
  idStem: string;
  clefs: ClefSign[];
  sound: string;
  /** Written-to-sounding interval of a transposing instrument. */
  transpose?: PartTransposition;
  /**
   * Sounding (concert-pitch) range in scientific pitch names: the extreme notes a good player reaches, and the comfortable range an average player is happy in.
   * Typical textbook values, not yet checked against a cited source.
   */
  range?: { low: string; high: string; comfortLow: string; comfortHigh: string };
}

export const PART_PRESETS: readonly PartPreset[] = [
  { key: 'soprano', name: 'Soprano', idStem: 'S', clefs: ['treble'], sound: 'choir', range: { low: 'A3', high: 'B5', comfortLow: 'C4', comfortHigh: 'G5' } },
  { key: 'alto', name: 'Alto', idStem: 'A', clefs: ['treble'], sound: 'choir', range: { low: 'F3', high: 'E5', comfortLow: 'G3', comfortHigh: 'D5' } },
  { key: 'tenor', name: 'Tenor', idStem: 'T', clefs: ['treble8vb'], sound: 'choir', range: { low: 'A2', high: 'A4', comfortLow: 'C3', comfortHigh: 'G4' } },
  { key: 'bass', name: 'Bass', idStem: 'B', clefs: ['bass'], sound: 'choir', range: { low: 'D2', high: 'E4', comfortLow: 'E2', comfortHigh: 'D4' } },
  { key: 'piano', name: 'Piano', idStem: 'Pno', clefs: ['treble', 'bass'], sound: 'piano', range: { low: 'A0', high: 'C8', comfortLow: 'A0', comfortHigh: 'C8' } },
  { key: 'organ', name: 'Organ', idStem: 'Org', clefs: ['treble', 'bass'], sound: 'organ', range: { low: 'C2', high: 'C7', comfortLow: 'C2', comfortHigh: 'C7' } },
  { key: 'violin', name: 'Violin', idStem: 'Vln', clefs: ['treble'], sound: 'violin', range: { low: 'G3', high: 'E7', comfortLow: 'G3', comfortHigh: 'A6' } },
  { key: 'viola', name: 'Viola', idStem: 'Vla', clefs: ['alto'], sound: 'viola', range: { low: 'C3', high: 'E6', comfortLow: 'C3', comfortHigh: 'A5' } },
  { key: 'cello', name: 'Cello', idStem: 'Vc', clefs: ['bass'], sound: 'cello', range: { low: 'C2', high: 'A5', comfortLow: 'C2', comfortHigh: 'E5' } },
  { key: 'double-bass', name: 'Double bass', idStem: 'Cb', clefs: ['bass'], sound: 'bass', transpose: { steps: -7, semitones: -12 }, range: { low: 'E1', high: 'G3', comfortLow: 'E1', comfortHigh: 'D3' } },
  { key: 'piccolo', name: 'Piccolo', idStem: 'Picc', clefs: ['treble'], sound: 'piccolo', transpose: { steps: 7, semitones: 12 }, range: { low: 'D5', high: 'C8', comfortLow: 'E5', comfortHigh: 'A7' } },
  { key: 'flute', name: 'Flute', idStem: 'Fl', clefs: ['treble'], sound: 'flute', range: { low: 'C4', high: 'C7', comfortLow: 'D4', comfortHigh: 'A6' } },
  { key: 'oboe', name: 'Oboe', idStem: 'Ob', clefs: ['treble'], sound: 'oboe', range: { low: 'Bb3', high: 'A6', comfortLow: 'C4', comfortHigh: 'D6' } },
  { key: 'clarinet', name: 'Clarinet in B\u266d', idStem: 'Cl', clefs: ['treble'], sound: 'clarinet', transpose: { steps: -1, semitones: -2 }, range: { low: 'D3', high: 'Bb6', comfortLow: 'D3', comfortHigh: 'Bb5' } },
  { key: 'clarinet-a', name: 'Clarinet in A', idStem: 'ClA', clefs: ['treble'], sound: 'clarinet', transpose: { steps: -2, semitones: -3 }, range: { low: 'C#3', high: 'A6', comfortLow: 'C#3', comfortHigh: 'A5' } },
  { key: 'bass-clarinet', name: 'Bass clarinet in B\u266d', idStem: 'BCl', clefs: ['treble'], sound: 'clarinet', transpose: { steps: -8, semitones: -14 }, range: { low: 'D2', high: 'F5', comfortLow: 'D2', comfortHigh: 'Bb4' } },
  { key: 'bassoon', name: 'Bassoon', idStem: 'Bn', clefs: ['bass'], sound: 'bassoon', range: { low: 'Bb1', high: 'E5', comfortLow: 'C2', comfortHigh: 'C5' } },
  { key: 'soprano-sax', name: 'Soprano saxophone in B\u266d', idStem: 'SSx', clefs: ['treble'], sound: 'soprano-sax', transpose: { steps: -1, semitones: -2 }, range: { low: 'Ab3', high: 'Eb6', comfortLow: 'Bb3', comfortHigh: 'C6' } },
  { key: 'alto-sax', name: 'Alto saxophone in E\u266d', idStem: 'ASx', clefs: ['treble'], sound: 'sax', transpose: { steps: -5, semitones: -9 }, range: { low: 'Db3', high: 'Ab5', comfortLow: 'Eb3', comfortHigh: 'F5' } },
  { key: 'tenor-sax', name: 'Tenor saxophone in B\u266d', idStem: 'TSx', clefs: ['treble'], sound: 'tenor-sax', transpose: { steps: -8, semitones: -14 }, range: { low: 'Ab2', high: 'Eb5', comfortLow: 'Bb2', comfortHigh: 'C5' } },
  { key: 'baritone-sax', name: 'Baritone saxophone in E\u266d', idStem: 'BSx', clefs: ['treble'], sound: 'baritone-sax', transpose: { steps: -12, semitones: -21 }, range: { low: 'Db2', high: 'Ab4', comfortLow: 'Eb2', comfortHigh: 'F4' } },
  { key: 'horn', name: 'Horn in F', idStem: 'Hn', clefs: ['treble'], sound: 'horn', transpose: { steps: -4, semitones: -7 }, range: { low: 'F2', high: 'F5', comfortLow: 'C3', comfortHigh: 'C5' } },
  { key: 'trumpet', name: 'Trumpet in B\u266d', idStem: 'Tpt', clefs: ['treble'], sound: 'trumpet', transpose: { steps: -1, semitones: -2 }, range: { low: 'E3', high: 'Bb5', comfortLow: 'Bb3', comfortHigh: 'F5' } },
  { key: 'trumpet-c', name: 'Trumpet in C', idStem: 'TptC', clefs: ['treble'], sound: 'trumpet', range: { low: 'F#3', high: 'C6', comfortLow: 'C4', comfortHigh: 'G5' } },
  { key: 'trombone', name: 'Trombone', idStem: 'Tbn', clefs: ['bass'], sound: 'trombone', range: { low: 'E2', high: 'F5', comfortLow: 'F2', comfortHigh: 'Bb4' } },
  { key: 'tuba', name: 'Tuba', idStem: 'Tba', clefs: ['bass'], sound: 'tuba', range: { low: 'D1', high: 'F4', comfortLow: 'F1', comfortHigh: 'D4' } },
  { key: 'guitar', name: 'Guitar', idStem: 'Gtr', clefs: ['treble8vb'], sound: 'guitar', range: { low: 'E2', high: 'E6', comfortLow: 'E2', comfortHigh: 'E5' } },
  { key: 'recorder', name: 'Recorder', idStem: 'Rec', clefs: ['treble'], sound: 'recorder', range: { low: 'C5', high: 'D7', comfortLow: 'C5', comfortHigh: 'C7' } },
  { key: 'cor-anglais', name: 'Cor anglais', idStem: 'CorA', clefs: ['treble'], sound: 'cor-anglais', transpose: { steps: -4, semitones: -7 }, range: { low: 'E3', high: 'C6', comfortLow: 'G3', comfortHigh: 'G5' } },
  { key: 'harp', name: 'Harp', idStem: 'Hp', clefs: ['treble', 'bass'], sound: 'harp', range: { low: 'C1', high: 'G7', comfortLow: 'C1', comfortHigh: 'G7' } },
  { key: 'harpsichord', name: 'Harpsichord', idStem: 'Hpd', clefs: ['treble', 'bass'], sound: 'harpsichord', range: { low: 'F1', high: 'F6', comfortLow: 'F1', comfortHigh: 'F6' } },
  { key: 'celesta', name: 'Celesta', idStem: 'Cel', clefs: ['treble', 'bass'], sound: 'celesta', transpose: { steps: 7, semitones: 12 }, range: { low: 'C4', high: 'C8', comfortLow: 'C4', comfortHigh: 'C8' } },
  { key: 'timpani', name: 'Timpani', idStem: 'Timp', clefs: ['bass'], sound: 'timpani', range: { low: 'D2', high: 'C4', comfortLow: 'F2', comfortHigh: 'F3' } },
  { key: 'glockenspiel', name: 'Glockenspiel', idStem: 'Glk', clefs: ['treble'], sound: 'glockenspiel', transpose: { steps: 14, semitones: 24 }, range: { low: 'G5', high: 'C8', comfortLow: 'G5', comfortHigh: 'C8' } },
  { key: 'xylophone', name: 'Xylophone', idStem: 'Xyl', clefs: ['treble'], sound: 'xylophone', transpose: { steps: 7, semitones: 12 }, range: { low: 'F4', high: 'C8', comfortLow: 'F4', comfortHigh: 'C7' } },
  { key: 'vibraphone', name: 'Vibraphone', idStem: 'Vib', clefs: ['treble'], sound: 'vibraphone', range: { low: 'F3', high: 'F6', comfortLow: 'F3', comfortHigh: 'F6' } },
  { key: 'marimba', name: 'Marimba', idStem: 'Mar', clefs: ['treble', 'bass'], sound: 'marimba', range: { low: 'C2', high: 'C7', comfortLow: 'C2', comfortHigh: 'C7' } },
  { key: 'tubular-bells', name: 'Tubular bells', idStem: 'Bells', clefs: ['treble'], sound: 'tubular-bells', range: { low: 'C4', high: 'F5', comfortLow: 'C4', comfortHigh: 'F5' } },
  { key: 'drums', name: 'Drum kit', idStem: 'Dr', clefs: ['percussion'], sound: 'drums' },
  { key: 'melody', name: 'Melody', idStem: 'Mel', clefs: ['treble'], sound: 'piano' },
];

/** An ID not used by any part in the score, starting from the stem (S, S2, S3, ...). */
export function uniquePartId(score: Score, stem: string): string {
  const used = new Set(score.parts.map((p) => p.id));
  if (!used.has(stem)) return stem;
  for (let n = 2; ; n++) if (!used.has(`${stem}${n}`)) return `${stem}${n}`;
}

export function presetByKey(key: string): PartPreset {
  const p = PART_PRESETS.find((x) => x.key === key);
  if (!p) throw new Error(`Unknown instrument '${key}'`);
  return p;
}

/** Command that adds an instrument to the end of the score. */
export function addPartFromPreset(score: Score, key: string, name?: string): Command {
  const preset = presetByKey(key);
  const id = uniquePartId(score, preset.idStem);
  const number = score.parts.filter((p) => p.id.startsWith(preset.idStem)).length + 1;
  const part: Part = {
    id,
    name: name ?? (number > 1 ? `${preset.name} ${number}` : preset.name),
    sound: preset.sound,
    instrument: preset.key,
    ...(preset.transpose ? { transpose: preset.transpose } : {}),
    staves: preset.clefs.map((clef, i) => ({ id: `${id}.${i}`, clef })),
  };
  return { type: 'addPart', part };
}

export interface ScoreTemplate {
  key: string;
  name: string;
  /** Instrument preset keys, top to bottom. Repeated keys get numbered names (Soprano 1, Soprano 2, ...). */
  parts: string[];
}

export const SCORE_TEMPLATES: readonly ScoreTemplate[] = [
  { key: 'melody', name: 'Single melody', parts: ['melody'] },
  { key: 'piano', name: 'Piano', parts: ['piano'] },
  { key: 'satb', name: 'Choir (SATB)', parts: ['soprano', 'alto', 'tenor', 'bass'] },
  { key: 'satb-piano', name: 'Choir (SATB) and piano', parts: ['soprano', 'alto', 'tenor', 'bass', 'piano'] },
  { key: 'ssaattbb-piano', name: 'Choir (8 parts) and piano', parts: ['soprano', 'soprano', 'alto', 'alto', 'tenor', 'tenor', 'bass', 'bass', 'piano'] },
  { key: 'quartet', name: 'String quartet', parts: ['violin', 'violin', 'viola', 'cello'] },
  { key: 'voice-piano', name: 'Voice and piano', parts: ['soprano', 'piano'] },
];

export interface NewFromTemplateOptions {
  title?: string;
  bars?: number;
  time?: TimeSignature;
  key?: KeySignature;
  tempoBpm?: number;
}

/** A new empty score for a template. Repeated instruments get ids S, S2 and names Soprano 1, Soprano 2. */
export function createScoreFromTemplate(templateKey: string, options: NewFromTemplateOptions, nextId: IdGenerator): Score {
  const t = SCORE_TEMPLATES.find((x) => x.key === templateKey);
  if (!t) throw new Error(`Unknown template '${templateKey}'`);
  const counts = new Map<string, number>();
  for (const k of t.parts) counts.set(k, (counts.get(k) ?? 0) + 1);
  const seen = new Map<string, number>();
  const used = new Set<string>();
  const parts = t.parts.map((k) => {
    const preset = presetByKey(k);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    let id = n === 1 ? preset.idStem : `${preset.idStem}${n}`;
    while (used.has(id)) id += '_';
    used.add(id);
    return { id, name: (counts.get(k) ?? 1) > 1 ? `${preset.name} ${n}` : preset.name, clefs: preset.clefs, sound: preset.sound, instrument: preset.key, ...(preset.transpose ? { transpose: preset.transpose } : {}) };
  });
  return createScore(
    {
      title: options.title ?? 'Untitled',
      parts,
      measures: options.bars ?? 8,
      ...(options.time ? { time: options.time } : {}),
      ...(options.key ? { key: options.key } : {}),
      ...(options.tempoBpm !== undefined ? { tempoBpm: options.tempoBpm } : {}),
    },
    nextId,
  );
}
