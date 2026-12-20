import { eventTicks, keyAt, parseVoiceKey, timeAt } from './model';
import type { KeySignature, Part, Score } from './model';
import { parsePitch, toMidi } from './pitch';
import { PART_PRESETS } from './presets';
import { soundOf } from './sounds';
import type { Problem } from './validate';
import { TICKS_PER_QUARTER } from './duration';

/**
 * Difficulty grades for a single part, 1 (easiest) to 8.
 *
 * This is OUR scale, not a copy of any exam board's. It follows the order in which the UK graded-exam syllabuses introduce things (keys, range, note values, time signatures,
 * chromatic notes, chords) and takes its numbers from reading three of them: ABRSM Bowed Strings Practical Grades from 2024 (sight-reading parameters, keys and ranges tables),
 * and Trinity College London's Woodwind syllabus for graded exams from November 2022 (sight-reading parameters and keys-and-ranges tables) and its digital-grades technical work
 * documents. The exam boards own their tables and we do not reproduce them: the values below are our own rounded, simplified bands.
 * The breath limits are NOT from any exam board: no syllabus gave them. They are our estimates and are marked so in the messages.
 */
export type Grade = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const GRADES: readonly Grade[] = [1, 2, 3, 4, 5, 6, 7, 8];

export type Family = 'strings' | 'woodwind' | 'brass' | 'voice' | 'other';

export interface GradeProfile {
  /** Most sharps or flats in the key signature. */
  maxKeyAccidentals: number;
  /** The widest stretch of notes the part may use, in semitones, centred on the middle of the instrument's comfortable range. From grade 8 the whole comfortable range is allowed. */
  rangeSpan: number;
  /** The shortest note value allowed, in ticks. */
  shortestNote: number;
  /** The biggest jump between neighbouring notes, in semitones. */
  maxLeap: number;
  /** Notes outside the key: none, only the usual extras of a minor key (raised sixth and seventh), or anything. */
  chromatic: 'none' | 'minor-extras' | 'any';
  /** Triplets and other tuplets are allowed. */
  tuplets: boolean;
  /** Time signatures allowed (as `beats/beatType`). */
  timeSignatures: readonly string[];
  /** Most notes in a chord for a part that can play chords (strings only; 1 = no chords). */
  maxChordNotes: number;
  /** Longest stretch of playing without a rest, in quarter-note beats, for parts that must breathe. OUR estimate. */
  maxBreathBeats: number;
}

const Q = TICKS_PER_QUARTER;
const SIMPLE = ['2/4', '3/4', '4/4'];
const WITH_HALF = [...SIMPLE, '2/2', '3/2'];
const WITH_COMPOUND = [...WITH_HALF, '6/8', '3/8'];
const WITH_ASYM = [...WITH_COMPOUND, '9/8', '5/4', '5/8', '6/4'];
const ALL_TIMES = [...WITH_ASYM, '7/8', '7/4', '12/8', '4/8', '2/8'];

export const GRADE_PROFILES: Record<Grade, GradeProfile> = {
  1: { maxKeyAccidentals: 1, rangeSpan: 12, shortestNote: Q, maxLeap: 7, chromatic: 'none', tuplets: false, timeSignatures: SIMPLE, maxChordNotes: 1, maxBreathBeats: 16 },
  2: { maxKeyAccidentals: 1, rangeSpan: 14, shortestNote: Q, maxLeap: 9, chromatic: 'none', tuplets: false, timeSignatures: SIMPLE, maxChordNotes: 1, maxBreathBeats: 16 },
  3: { maxKeyAccidentals: 2, rangeSpan: 17, shortestNote: Q / 2, maxLeap: 12, chromatic: 'minor-extras', tuplets: false, timeSignatures: WITH_HALF, maxChordNotes: 1, maxBreathBeats: 20 },
  4: { maxKeyAccidentals: 3, rangeSpan: 19, shortestNote: Q / 2, maxLeap: 12, chromatic: 'any', tuplets: false, timeSignatures: WITH_COMPOUND, maxChordNotes: 2, maxBreathBeats: 24 },
  5: { maxKeyAccidentals: 4, rangeSpan: 24, shortestNote: Q / 4, maxLeap: 14, chromatic: 'any', tuplets: false, timeSignatures: WITH_COMPOUND, maxChordNotes: 3, maxBreathBeats: 28 },
  6: { maxKeyAccidentals: 4, rangeSpan: 28, shortestNote: Q / 4, maxLeap: 17, chromatic: 'any', tuplets: true, timeSignatures: WITH_ASYM, maxChordNotes: 3, maxBreathBeats: 32 },
  7: { maxKeyAccidentals: 5, rangeSpan: 33, shortestNote: Q / 4, maxLeap: 19, chromatic: 'any', tuplets: true, timeSignatures: WITH_ASYM, maxChordNotes: 4, maxBreathBeats: 40 },
  8: { maxKeyAccidentals: 6, rangeSpan: 99, shortestNote: Q / 8, maxLeap: 36, chromatic: 'any', tuplets: true, timeSignatures: ALL_TIMES, maxChordNotes: 4, maxBreathBeats: 48 },
};

export function isGrade(n: unknown): n is Grade {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 8;
}

/** What kind of instrument a part is, from its sound. */
export function familyOf(part: Part): Family {
  const sound = soundOf({ name: part.name, ...(part.sound ? { sound: part.sound } : {}) });
  if (['violin', 'viola', 'cello', 'bass'].includes(sound)) return 'strings';
  if (['flute', 'oboe', 'clarinet', 'bassoon', 'sax', 'recorder'].includes(sound)) return 'woodwind';
  if (['horn', 'trumpet', 'trombone', 'tuba'].includes(sound)) return 'brass';
  if (['choir', 'voice'].includes(sound)) return 'voice';
  return 'other';
}

const rangeOf = (part: Part): { low: number; high: number } | undefined => {
  const preset = PART_PRESETS.find((p) => p.key === part.instrument);
  if (!preset?.range) return undefined;
  return { low: toMidi(parsePitch(preset.range.comfortLow)), high: toMidi(parsePitch(preset.range.comfortHigh)) };
};

const MAJOR = new Set([0, 2, 4, 5, 7, 9, 11]);
const NATURAL_MINOR = new Set([0, 2, 3, 5, 7, 8, 10]);
const MINOR_EXTRAS = new Set([0, 2, 3, 5, 7, 8, 9, 10, 11]);
/** The pitch classes of the key's scale, as semitones above its tonic. */
function tonicOf(key: KeySignature): number {
  const major = (((key.fifths * 7) % 12) + 12) % 12;
  return key.mode === 'major' ? major : (major + 9) % 12;
}
function allowedInKey(midi: number, key: KeySignature, chromatic: GradeProfile['chromatic']): boolean {
  if (chromatic === 'any') return true;
  const degree = (((midi - tonicOf(key)) % 12) + 12) % 12;
  if (key.mode === 'major') return MAJOR.has(degree);
  return (chromatic === 'minor-extras' ? MINOR_EXTRAS : NATURAL_MINOR).has(degree);
}

const GRADE_LABEL = (g: Grade): string => `grade ${g}`;

/**
 * Finds what is harder than the given grade in one part. `grades` maps part id to grade; parts without one are not checked.
 * Every problem is a warning: a harder passage is allowed, you just get told. Each message says what is too hard and what grade it fits.
 */
export function gradeProblems(score: Score, grades: Record<string, number>): Problem[] {
  const problems: Problem[] = [];
  for (const part of score.parts) {
    const g = grades[part.id];
    if (g === undefined) continue;
    if (!isGrade(g)) throw new Error(`Part '${part.id}' has grade ${g}; a grade is a whole number from 1 to 8`);
    const profile = GRADE_PROFILES[g];
    const family = familyOf(part);
    const range = rangeOf(part);
    const label = GRADE_LABEL(g);
    const add = (measureIndex: number, voice: string, code: string, message: string, eventIds?: string[]) => {
      const m = score.measures[measureIndex]!;
      problems.push({ severity: 'warning', code, measureId: m.id, measureNumber: measureIndex + 1, voice, message: `${part.name}, ${label}: ${message}`, ...(eventIds ? { eventIds } : {}) });
    };
    const breathes = family === 'woodwind' || family === 'brass' || family === 'voice';
    let span: { low: number; high: number } | undefined;
    if (range) {
      const mid = (range.low + range.high) / 2;
      const half = Math.min(profile.rangeSpan, range.high - range.low) / 2;
      span = profile.rangeSpan >= range.high - range.low ? range : { low: Math.round(mid - half), high: Math.round(mid + half) };
    }
    // each voice of this part
    const keys = new Set<string>();
    for (const m of score.measures) for (const k of Object.keys(m.voices)) if (parseVoiceKey(k).part === part.id) keys.add(k);
    for (const key of keys) {
      let prevMidi: number | undefined;
      let lastKeyFlagged = -2;
      let lastTimeFlagged = -2;
      let sinceRest = 0;
      for (let bar = 0; bar < score.measures.length; bar++) {
        const m = score.measures[bar]!;
        const keySig = keyAt(score, bar);
        const time = timeAt(score, bar);
        if (Math.abs(keySig.fifths) > profile.maxKeyAccidentals && lastKeyFlagged !== bar - 1 && (m.key || bar === 0)) add(bar, key, 'grade-key', `a key with ${Math.abs(keySig.fifths)} ${keySig.fifths > 0 ? 'sharps' : 'flats'} is harder than this grade allows (at most ${profile.maxKeyAccidentals})`);
        if (Math.abs(keySig.fifths) > profile.maxKeyAccidentals) lastKeyFlagged = bar;
        const ts = `${time.beats}/${time.beatType}`;
        if (!profile.timeSignatures.includes(ts) && lastTimeFlagged !== bar - 1 && (m.time || bar === 0)) add(bar, key, 'grade-time', `${ts} time is harder than this grade allows`);
        if (!profile.timeSignatures.includes(ts)) lastTimeFlagged = bar;
        for (const e of m.voices[key] ?? []) {
          if (e.grace) continue;
          const len = eventTicks(e);
          if (e.pitches.length === 0) {
            if (len >= Q / 2) sinceRest = 0;
            continue;
          }
          if (e.tuplet && !profile.tuplets) add(bar, key, 'grade-tuplet', 'triplets and other tuplets are harder than this grade allows', [e.id]);
          if (len > 0 && len < profile.shortestNote && !e.tuplet) add(bar, key, 'grade-rhythm', 'a note this short is harder than this grade allows', [e.id]);
          const midis = e.pitches.map(toMidi);
          if (midis.length > profile.maxChordNotes && (family === 'strings' || family === 'other')) add(bar, key, 'grade-chord', `${midis.length}-note chords are harder than this grade allows (at most ${profile.maxChordNotes})`, [e.id]);
          if (midis.length > 1 && family !== 'strings' && family !== 'other') add(bar, key, 'grade-chord', 'this instrument plays one note at a time', [e.id]);
          const top = Math.max(...midis);
          const bottom = Math.min(...midis);
          if (span && (top > span.high || bottom < span.low)) add(bar, key, 'grade-range', 'a note outside the range this grade is given', [e.id]);
          if (midis.some((x) => !allowedInKey(x, keySig, profile.chromatic))) add(bar, key, 'grade-chromatic', profile.chromatic === 'none' ? 'a note outside the key is harder than this grade allows' : 'a note outside the key and its usual minor extras is harder than this grade allows', [e.id]);
          if (prevMidi !== undefined && Math.abs(midis[0]! - prevMidi) > profile.maxLeap) add(bar, key, 'grade-leap', `a jump of ${Math.abs(midis[0]! - prevMidi)} semitones is wider than this grade allows (${profile.maxLeap})`, [e.id]);
          prevMidi = midis[0]!;
          if (breathes) {
            sinceRest += len / Q;
            if (sinceRest > profile.maxBreathBeats) {
              add(bar, key, 'grade-breath', `no rest or breathing place for more than ${profile.maxBreathBeats} beats (our own estimate, not an exam-board figure)`, [e.id]);
              sinceRest = 0;
            }
          }
        }
      }
    }
  }
  return problems;
}
