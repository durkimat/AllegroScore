import type { IdGenerator } from './ids';
import type { Duration } from './duration';
import type { ClefSign, KeySignature, Measure, Part, PartTransposition, Score, ScoreEvent, TimeSignature } from './model';
import type { Pitch } from './pitch';

export interface PartSpec {
  id: string;
  name: string;
  /** One clef per staff, e.g. ['treble'] or ['treble', 'bass'] for piano. */
  clefs: ClefSign[];
  sound?: string;
  instrument?: string;
  transpose?: PartTransposition;
}

export interface NewScoreOptions {
  title?: string;
  parts: PartSpec[];
  measures: number;
  time?: TimeSignature;
  key?: KeySignature;
  tempoBpm?: number;
}

/** Creates an empty score. Pass a generator from `createSequentialIds()` for deterministic IDs in tests. */
export function createScore(options: NewScoreOptions, nextId: IdGenerator): Score {
  if (options.parts.length === 0) throw new Error('A score needs at least one part');
  if (options.measures < 1) throw new Error('A score needs at least one measure');
  const parts: Part[] = options.parts.map((p) => {
    if (p.clefs.length === 0) throw new Error(`Part '${p.id}' needs at least one staff`);
    return { id: p.id, name: p.name, ...(p.sound ? { sound: p.sound } : {}), ...(p.instrument ? { instrument: p.instrument } : {}), ...(p.transpose ? { transpose: p.transpose } : {}), staves: p.clefs.map((clef, i) => ({ id: `${p.id}.${i}`, clef })) };
  });
  const measures: Measure[] = Array.from({ length: options.measures }, (_, i): Measure => {
    const m: Measure = { id: nextId('measure'), voices: {} };
    if (i === 0) {
      m.time = options.time ?? { beats: 4, beatType: 4 };
      m.key = options.key ?? { fifths: 0, mode: 'major' };
      if (options.tempoBpm !== undefined) m.tempo = { bpm: options.tempoBpm, beatUnit: 'quarter' };
    }
    return m;
  });
  return { id: nextId('part'), title: options.title ?? 'Untitled', parts, measures };
}

/** Builds a note, chord (several pitches) or rest (no pitches). */
export function makeEvent(nextId: IdGenerator, duration: Duration, pitches: Pitch[] = [], tieToNext = false): ScoreEvent {
  return { id: nextId(pitches.length === 0 ? 'rest' : 'note'), duration, pitches, tieToNext, lyrics: {} };
}
