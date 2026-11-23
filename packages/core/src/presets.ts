import type { Command } from './commands';
import type { IdGenerator } from './ids';
import type { ClefSign, KeySignature, Part, Score, TimeSignature } from './model';
import { createScore } from './score';

/** Common instruments: a name, an ID stem and one clef per staff. */
export interface PartPreset {
  key: string;
  name: string;
  idStem: string;
  clefs: ClefSign[];
  sound: string;
}

export const PART_PRESETS: readonly PartPreset[] = [
  { key: 'soprano', name: 'Soprano', idStem: 'S', clefs: ['treble'], sound: 'choir' },
  { key: 'alto', name: 'Alto', idStem: 'A', clefs: ['treble'], sound: 'choir' },
  { key: 'tenor', name: 'Tenor', idStem: 'T', clefs: ['treble8vb'], sound: 'choir' },
  { key: 'bass', name: 'Bass', idStem: 'B', clefs: ['bass'], sound: 'choir' },
  { key: 'piano', name: 'Piano', idStem: 'Pno', clefs: ['treble', 'bass'], sound: 'piano' },
  { key: 'organ', name: 'Organ', idStem: 'Org', clefs: ['treble', 'bass'], sound: 'organ' },
  { key: 'violin', name: 'Violin', idStem: 'Vln', clefs: ['treble'], sound: 'violin' },
  { key: 'viola', name: 'Viola', idStem: 'Vla', clefs: ['alto'], sound: 'viola' },
  { key: 'cello', name: 'Cello', idStem: 'Vc', clefs: ['bass'], sound: 'cello' },
  { key: 'double-bass', name: 'Double bass', idStem: 'Cb', clefs: ['bass'], sound: 'bass' },
  { key: 'flute', name: 'Flute', idStem: 'Fl', clefs: ['treble'], sound: 'flute' },
  { key: 'oboe', name: 'Oboe', idStem: 'Ob', clefs: ['treble'], sound: 'oboe' },
  { key: 'clarinet', name: 'Clarinet', idStem: 'Cl', clefs: ['treble'], sound: 'clarinet' },
  { key: 'bassoon', name: 'Bassoon', idStem: 'Bn', clefs: ['bass'], sound: 'bassoon' },
  { key: 'horn', name: 'Horn', idStem: 'Hn', clefs: ['treble'], sound: 'horn' },
  { key: 'trumpet', name: 'Trumpet', idStem: 'Tpt', clefs: ['treble'], sound: 'trumpet' },
  { key: 'trombone', name: 'Trombone', idStem: 'Tbn', clefs: ['bass'], sound: 'trombone' },
  { key: 'guitar', name: 'Guitar', idStem: 'Gtr', clefs: ['treble8vb'], sound: 'guitar' },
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
    return { id, name: (counts.get(k) ?? 1) > 1 ? `${preset.name} ${n}` : preset.name, clefs: preset.clefs, sound: preset.sound };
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
