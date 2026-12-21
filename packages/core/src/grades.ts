import { eventTicks, keyAt, measureLength, parseVoiceKey, timeAt } from './model';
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
 * Range widths also use Trinity's brass and singing syllabuses (sight-reading parameters; the brass one from the 2023 online edition, the singing one from March 2023).
 * The breath limits are NOT from any exam board: no syllabus gave them. They are our estimates and are marked so in the messages.
 */
export type Grade = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const GRADES: readonly Grade[] = [1, 2, 3, 4, 5, 6, 7, 8];

export type Family = 'strings' | 'woodwind' | 'brass' | 'voice' | 'keyboard' | 'guitar' | 'other';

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

/**
 * How wide a range (in semitones) a part may use at each grade, by kind of instrument. Strings follow the ABRSM ranges table in widths. For winds, brass and voices the
 * boards only publish the range of their SIGHT-READING test, which both boards set below the exam grade (Trinity: about two grades), so we use the next grade's figure
 * (our judgement). Grade 8 and "full" mean the instrument's whole comfortable range.
 */
const RANGE_SPANS: Partial<Record<Family, readonly number[]>> = {
  strings: [19, 26, 28, 31, 33, 33, 36, 99],
  woodwind: [12, 19, 19, 24, 24, 99, 99, 99],
  brass: [9, 12, 16, 19, 21, 24, 99, 99],
  voice: [7, 7, 9, 12, 14, 14, 16, 99],
};

/** The bands for a grade, with the range width for this kind of instrument. */
export function profileFor(grade: Grade, family: Family): GradeProfile {
  const base = GRADE_PROFILES[grade];
  const spans = RANGE_SPANS[family];
  return spans ? { ...base, rangeSpan: spans[grade - 1]! } : base;
}

export function isGrade(n: unknown): n is Grade {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 8;
}

/** The grade each part has been given (parts without one are left out). */
export function partGrades(score: Score): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of score.parts) if (p.grade !== undefined) out[p.id] = p.grade;
  return out;
}

/** What kind of instrument a part is, from its sound. */
export function familyOf(part: Part): Family {
  const sound = soundOf({ name: part.name, ...(part.sound ? { sound: part.sound } : {}) });
  if (['violin', 'viola', 'cello', 'bass'].includes(sound)) return 'strings';
  if (['flute', 'piccolo', 'oboe', 'cor-anglais', 'clarinet', 'bassoon', 'sax', 'soprano-sax', 'tenor-sax', 'baritone-sax', 'recorder'].includes(sound)) return 'woodwind';
  if (['horn', 'trumpet', 'muted-trumpet', 'trombone', 'tuba'].includes(sound)) return 'brass';
  if (['choir', 'voice'].includes(sound)) return 'voice';
  if (['piano', 'electric-piano', 'harpsichord', 'celesta', 'organ', 'accordion', 'harp'].includes(sound)) return 'keyboard';
  if (sound === 'guitar' || sound === 'electric-guitar') return 'guitar';
  return 'other';
}

/**
 * Most notes sounding at one time in a keyboard or guitar part, by grade. From the "part writing" columns of the LCME piano (2026) and classical guitar (2022) sight-reading
 * parameters (single line and hands separately at grade 1, two parts at 2 and 3, three or four parts from 4 to 6, up to six at 8) and, for guitar, from the positions: the
 * boards set sight-reading below the exam grade, so each grade here uses the next grade's figure (our judgement, as for the range widths).
 */
const MAX_AT_ONCE: Partial<Record<Family, readonly number[]>> = {
  keyboard: [2, 2, 3, 4, 4, 5, 6, 6],
  guitar: [2, 2, 3, 3, 4, 4, 4, 6],
};
/** Highest sounding note on a guitar by grade, from the highest position in the sight-reading parameters (first position at grade 1, up to the tenth at grade 8; one grade on, as above). */
const GUITAR_HIGHEST: readonly number[] = [68, 69, 69, 70, 74, 75, 77, 88];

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


/**
 * Known awkward spots on particular instruments, from the "Extreme Orchestration" textbook (Freund and Cutler, 2024) as written up in the `playability.*` library entries.
 * DRAFT GUIDANCE: not yet checked by a player. Which grades they matter for is our own judgement (a hazard that stops mattering at `upTo` is one a strong player
 * handles). Pitches here are WRITTEN pitch, as the instrument's player reads them; the score holds sounding pitch, so we convert first.
 */
interface HazardCtx {
  /** Written MIDI pitches of the note or chord. */
  written: number[];
  /** Written pitch of the previous note in this voice, if any, and whether it was joined to this one by a slur. */
  prev?: { written: number; slurred: boolean };
  trill: boolean;
  grade: Grade;
}
type Hazard = (c: HazardCtx) => string | undefined;

const B = (name: string): number => toMidi(parsePitch(name));
const HAZARDS: Record<string, Hazard[]> = {
  flute: [
    (c) => (c.trill && c.written[0]! > B('G6') ? 'a trill above G6 is awkward on the flute' : undefined),
    (c) => (c.written.some((x) => x > B('D7')) ? 'notes this high are extremely demanding on the flute' : undefined),
    (c) => (c.grade <= 5 && c.written.some((x) => x > B('A6')) ? 'above A6 the flute is shrill and hard to control' : undefined),
  ],
  clarinet: [
    (c) => (c.grade <= 4 && c.prev && (c.prev.written <= B('Bb4')) !== (c.written[0]! <= B('Bb4')) && Math.abs(c.prev.written - c.written[0]!) <= 7 ? 'crossing the clarinet break (around B♭4 to B4) is tricky' : undefined),
    (c) => (c.prev?.slurred && c.prev.written - c.written[0]! >= 16 ? 'a slurred downward leap of a tenth or more is almost impossible on the clarinet' : undefined),
    (c) => (c.trill && c.written[0]! > B('G6') ? 'a trill in the extreme top of the clarinet is hard' : undefined),
  ],
  oboe: [
    (c) => (c.written.some((x) => x > B('A6')) ? 'above A6 is only possible on the oboe by biting the reed' : undefined),
    (c) => (c.trill && [B('Bb3'), B('B3'), B('C4'), B('C#4')].includes(c.written[0]!) ? 'this trill does not work on the oboe' : undefined),
    (c) => (c.trill && c.written[0]! > B('F6') ? 'trills above F6 are troublesome on the oboe' : undefined),
  ],
  bassoon: [
    (c) => (c.trill && (c.written[0]! < B('G2') || c.written[0]! > B('A4') || [1, 3, 6].includes(c.written[0]! % 12)) ? 'this trill is a risk on the bassoon (avoid below G2, above A4 and on D♭, E♭ or G♭)' : undefined),
    (c) => (c.grade <= 5 && c.written.some((x) => x > B('G4')) ? 'fingerings get cumbersome above G4 on the bassoon' : undefined),
  ],
  'alto-sax': [
    (c) => (c.written.some((x) => x > B('F#6')) ? 'above written F♯6 is the altissimo register, which is for confident solo players' : undefined),
    (c) => (c.grade <= 5 && c.written.some((x) => x <= B('C#4')) ? 'the bottom notes of the saxophone are hard to play softly' : undefined),
  ],
  trumpet: [
    (c) => (c.written.some((x) => x > B('D6')) ? 'most orchestral trumpeters are not comfortable above D6' : c.grade <= 7 && c.written.some((x) => x > B('C6')) ? 'the trumpet tone loses its roundness above C6' : undefined),
    (c) => (c.trill && c.written[0]! < B('C4') ? 'trills and fast passages in the bottom of the trumpet have no alternate fingerings' : undefined),
    (c) => (c.grade <= 6 && c.prev && Math.abs(c.prev.written - c.written[0]!) >= 14 ? 'a leap of a ninth or more is risky on the trumpet' : undefined),
  ],
  horn: [
    (c) => (c.written.some((x) => x > B('C6')) ? 'above written C6 the horn is weak and hard to control' : c.grade <= 6 && c.written.some((x) => x > B('A5')) ? 'above written A5 the horn is bright and hard to play quietly' : undefined),
    (c) => (c.written.some((x) => x < B('F#2')) ? 'below about written F♯2 the horn is muddy and slow to respond' : undefined),
    (c) => (c.grade <= 6 && c.prev && Math.abs(c.prev.written - c.written[0]!) >= 14 ? 'a leap of a ninth or more is risky on the horn' : undefined),
  ],
  trombone: [
    (c) => (c.grade <= 6 && c.written.some((x) => x > B('D5')) ? 'above D5 the trombone is cautious and at the edge of what most players do' : undefined),
    (c) => (c.written.some((x) => x < B('E2')) ? 'pedal notes below E2 are reliable only on a bass trombone' : undefined),
  ],
  tuba: [
    (c) => (c.written.some((x) => x >= B('C4')) ? 'this high the tuba is tenuous and awkward in sound' : undefined),
    (c) => (c.written.some((x) => x < B('D1')) ? 'below D1 the tuba needs care and responds slowly' : undefined),
  ],
  violin: [(c) => stringStops(c)],
  viola: [(c) => stringStops(c)],
  cello: [(c) => stringStops(c)],
  'double-bass': [(c) => (c.written.length > 1 ? 'chords are not practical on the double bass' : undefined)],
};
HAZARDS['clarinet-a'] = HAZARDS.clarinet!;
for (const sax of ['soprano-sax', 'tenor-sax', 'baritone-sax']) HAZARDS[sax] = HAZARDS['alto-sax']!;
HAZARDS['trumpet-c'] = HAZARDS.trumpet!;
HAZARDS['bass-clarinet'] = HAZARDS.clarinet!;

function stringStops(c: HazardCtx): string | undefined {
  const w = [...c.written].sort((a, b) => a - b);
  if (w.length < 2) return undefined;
  if (w.length === 2 && w[1]! - w[0]! === 7 && c.grade <= 6) return 'a perfect fifth is the hardest double stop to play in tune';
  if (w.length === 2 && w[1]! - w[0]! > 16 && c.grade <= 7) return 'a double stop wider than a tenth is very hard';
  if (w.length >= 3 && w.slice(1).every((x, i) => x - w[i]! === 7)) return 'stacked fifths cannot be played as a chord';
  return undefined;
}

const GRADE_NOTE = ' (draft guidance, not yet checked by a player)';

const GRADE_LABEL = (g: Grade): string => `grade ${g}`;

/**
 * Finds what is harder than the given grade in one part. `grades` maps part id to grade (default: the grades set on the parts); parts without one are not checked.
 * Every problem is a warning: a harder passage is allowed, you just get told. Each message says what is too hard and what grade it fits.
 */
export function gradeProblems(score: Score, grades: Record<string, number> = partGrades(score)): Problem[] {
  const problems: Problem[] = [];
  for (const part of score.parts) {
    const g = grades[part.id];
    if (g === undefined) continue;
    if (!isGrade(g)) throw new Error(`Part '${part.id}' has grade ${g}; a grade is a whole number from 1 to 8`);
    const family = familyOf(part);
    const profile = profileFor(g, family);
    const range = rangeOf(part);
    const label = GRADE_LABEL(g);
    const add = (measureIndex: number, voice: string, code: string, message: string, eventIds?: string[]) => {
      const m = score.measures[measureIndex]!;
      problems.push({ severity: 'warning', code, measureId: m.id, measureNumber: measureIndex + 1, voice, message: `${part.name}, ${label}: ${message}`, ...(eventIds ? { eventIds } : {}) });
    };
    const hazards = HAZARDS[part.instrument ?? ''] ?? [];
    const shift = part.transpose?.semitones ?? 0;
    const breathes = family === 'woodwind' || family === 'brass' || family === 'voice';
    let span: { low: number; high: number } | undefined;
    if (range && family !== 'keyboard' && family !== 'guitar') {
      const mid = (range.low + range.high) / 2;
      const half = Math.min(profile.rangeSpan, range.high - range.low) / 2;
      span = profile.rangeSpan >= range.high - range.low ? range : { low: Math.round(mid - half), high: Math.round(mid + half) };
    }
    // each voice of this part
    const keys = new Set<string>();
    for (const m of score.measures) for (const k of Object.keys(m.voices)) if (parseVoiceKey(k).part === part.id) keys.add(k);
    for (const key of keys) {
      let prevMidi: number | undefined;
      let prevWritten: number | undefined;
      let slurOpen = false;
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
          if (midis.length > profile.maxChordNotes && family === 'strings') add(bar, key, 'grade-chord', `${midis.length}-note chords are harder than this grade allows (at most ${profile.maxChordNotes})`, [e.id]);
          if (midis.length > 1 && (family === 'woodwind' || family === 'brass' || family === 'voice')) add(bar, key, 'grade-chord', 'this instrument plays one note at a time', [e.id]);
          const top = Math.max(...midis);
          const bottom = Math.min(...midis);
          if (span && (top > span.high || bottom < span.low)) add(bar, key, 'grade-range', 'a note outside the range this grade is given', [e.id]);
          if (family === 'guitar' && top > GUITAR_HIGHEST[g - 1]!) add(bar, key, 'grade-range', 'a note higher than the positions this grade uses on the guitar', [e.id]);
          if (midis.some((x) => !allowedInKey(x, keySig, profile.chromatic))) add(bar, key, 'grade-chromatic', profile.chromatic === 'none' ? 'a note outside the key is harder than this grade allows' : 'a note outside the key and its usual minor extras is harder than this grade allows', [e.id]);
          if (family !== 'keyboard' && prevMidi !== undefined && Math.abs(midis[0]! - prevMidi) > profile.maxLeap) add(bar, key, 'grade-leap', `a jump of ${Math.abs(midis[0]! - prevMidi)} semitones is wider than this grade allows (${profile.maxLeap})`, [e.id]);
          if (hazards.length > 0) {
            const written = midis.map((x) => x - shift);
            const ctx: HazardCtx = { written, trill: e.ornament === 'trill', grade: g, ...(prevWritten !== undefined ? { prev: { written: prevWritten, slurred: slurOpen } } : {}) };
            for (const h of hazards) {
              const msg = h(ctx);
              if (msg) add(bar, key, 'grade-hazard', msg + GRADE_NOTE, [e.id]);
            }
            prevWritten = written[0]!;
          }
          slurOpen = e.slurStart ? true : e.slurStop ? false : slurOpen;
          prevMidi = midis[0]!;
          if (breathes) {
            sinceRest += len / Q;
            if (sinceRest > profile.maxBreathBeats) {
              add(bar, key, 'grade-breath', `no rest or breathing place for more than ${profile.maxBreathBeats} beats (our own estimate, not an exam-board figure)`, [e.id]);
              sinceRest = 0;
            }
            // a written breath or break is a place to breathe
            if (e.articulations?.includes('breath') || e.articulations?.includes('caesura')) sinceRest = 0;
          }
        }
      }
    }
    const most = MAX_AT_ONCE[family]?.[g - 1];
    if (most !== undefined) {
      // how many notes sound together at the start of each note, across all the voices of this part
      const spans: { start: number; end: number; n: number; bar: number; id: string; voice: string }[] = [];
      let barStart = 0;
      for (let bar = 0; bar < score.measures.length; bar++) {
        for (const key of keys) {
          let at = barStart;
          for (const e of score.measures[bar]!.voices[key] ?? []) {
            const len = eventTicks(e);
            if (!e.grace && e.pitches.length > 0) spans.push({ start: at, end: at + len, n: e.pitches.length, bar, id: e.id, voice: key });
            at += len;
          }
        }
        barStart += measureLength(score, bar);
      }
      for (const sp of spans) {
        const together = spans.filter((o) => o.start <= sp.start && o.end > sp.start).reduce((a, o) => a + o.n, 0);
        if (together > most && !problems.some((p) => p.code === 'grade-texture' && p.eventIds?.[0] === sp.id)) {
          const m = score.measures[sp.bar]!;
          problems.push({ severity: 'warning', code: 'grade-texture', measureId: m.id, measureNumber: sp.bar + 1, voice: sp.voice, message: `${part.name}, ${GRADE_LABEL(g)}: ${together} notes sounding together is more than this grade allows (${most})`, eventIds: [sp.id] });
        }
      }
    }
  }
  return problems;
}
