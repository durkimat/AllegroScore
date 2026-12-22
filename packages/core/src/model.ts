import { durationTicks, measureTicks } from './duration';
import type { Passage } from './passages';
import type { Duration } from './duration';
import type { Pitch } from './pitch';

export type ClefSign = 'treble' | 'bass' | 'alto' | 'tenor' | 'treble8vb' | 'treble8va' | 'percussion';

export interface TimeSignature {
  beats: number;
  beatType: number;
}

export interface KeySignature {
  /** Sharps (positive) or flats (negative): -7..7. */
  fifths: number;
  mode: 'major' | 'minor';
}

export interface LyricSyllable {
  text: string;
  /** Position of the syllable within its word. */
  syllabic: 'single' | 'begin' | 'middle' | 'end';
  /** True if the syllable is held over following notes (melisma). */
  melisma?: boolean;
}

export const DYNAMICS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sfz'] as const;
export type Dynamic = (typeof DYNAMICS)[number];
export const isDynamic = (v: string): v is Dynamic => (DYNAMICS as readonly string[]).includes(v);

/** Hairpins: `cresc` and `dim` start a hairpin at this event, `stop` ends the current one here. */
export const HAIRPINS = ['cresc', 'dim', 'stop'] as const;
export type Hairpin = (typeof HAIRPINS)[number];

/** Articulations and fermata. Notation marks: `!stacc !acc !ten !marc !ferm`. */
/** `breath` and `caesura` come after the note they are written on: a short gap for a breath, a longer break for a caesura. */
export const ARTICULATIONS = ['staccato', 'accent', 'tenuto', 'marcato', 'fermata', 'breath', 'caesura'] as const;
export type Articulation = (typeof ARTICULATIONS)[number];
export const ARTICULATION_MARK: Record<Articulation, string> = { staccato: 'stacc', accent: 'acc', tenuto: 'ten', marcato: 'marc', fermata: 'ferm', breath: 'breath', caesura: 'caes' };
export const MARK_ARTICULATION: Record<string, Articulation> = Object.fromEntries(Object.entries(ARTICULATION_MARK).map(([a, m]) => [m, a as Articulation]));

/** Ornaments on a note. Notation marks: `!trill !mord !imord !turn !arp !trem1 !trem2 !trem3` (arpeggio = rolled chord; tremolo N = N slashes on a single note). */
export const ORNAMENTS = ['trill', 'mordent', 'inverted-mordent', 'turn', 'arpeggio', 'tremolo1', 'tremolo2', 'tremolo3'] as const;
export type Ornament = (typeof ORNAMENTS)[number];
export const ORNAMENT_MARK: Record<Ornament, string> = { trill: 'trill', mordent: 'mord', 'inverted-mordent': 'imord', turn: 'turn', arpeggio: 'arp', tremolo1: 'trem1', tremolo2: 'trem2', tremolo3: 'trem3' };
export const MARK_ORNAMENT: Record<string, Ornament> = Object.fromEntries(Object.entries(ORNAMENT_MARK).map(([o, mk]) => [mk, o as Ornament]));

/** Grace notes take no time in the bar. `acciaccatura` is the slashed (crushed) kind, `appoggiatura` the unslashed leaning note. */
export type GraceKind = 'acciaccatura' | 'appoggiatura';

/** A tuplet ratio: `actual` notes in the time of `normal` (3:2 = triplet, 5:4 = quintuplet). */
export interface TupletRatio {
  actual: number;
  normal: number;
}

/** A note, chord or rest. `pitches` empty means rest. */
export interface ScoreEvent {
  id: string;
  duration: Duration;
  pitches: Pitch[];
  tieToNext: boolean;
  /** Verse number (1-based) to syllable. */
  lyrics: Record<number, LyricSyllable>;
  /** A grace note: its `duration` is only how it is written; it takes no time in the bar. */
  grace?: GraceKind;
  ornament?: Ornament;
  /** Cross-staff note: drawn on this other staff (0-based index) of the same part, but it stays in its own staff's voice. */
  crossStaff?: number;
  /** Stem direction, when it is not left to the engraver. */
  stem?: 'up' | 'down';
  /** `break`: start a new beam here; `none`: give this note its own flag. */
  beam?: 'break' | 'none';
  /** A glissando from this note to the next. */
  gliss?: boolean;
  /** A cue note: small, for the player to read, not played. */
  cue?: boolean;
  /** An octave line starts here (8va: sounds an octave above what is written; 8vb: below) or ends after this note. Pitches are what sounds. */
  ottava?: '8va' | '8vb';
  ottavaStop?: boolean;
  /** A word or phrase above the note ("dolce", "rit."). */
  text?: string;
  /** Piano pedal mark at this event. */
  pedal?: 'start' | 'stop' | 'change';
  /** Articulations on this event, in the canonical order of `ARTICULATIONS`. */
  articulations?: Articulation[];
  /** A dynamic marking that takes effect at this event. */
  dynamic?: Dynamic;
  hairpin?: Hairpin;
  /** A slur starts on / ends on this event. (One level of slurs; nested slurs are simplified on import with a warning.) */
  slurStart?: boolean;
  slurStop?: boolean;
  /** A second, outer slur level (a phrase mark over note-group slurs). MusicXML slur number 2; notation `(2` and `)2`. */
  slur2Start?: boolean;
  slur2Stop?: boolean;
  /** Set on every member of a tuplet. `duration` is the written value; the sounding length is scaled by normal/actual. */
  tuplet?: TupletRatio;
  /** First and last member of a tuplet bracket. */
  tupletStart?: boolean;
  tupletStop?: boolean;
}

/** Tuplet ratios whose members have a whole number of ticks at every supported written duration. */
export function isSupportedTuplet(t: TupletRatio): boolean {
  if (!Number.isInteger(t.actual) || !Number.isInteger(t.normal) || t.actual < 2 || t.normal < 1 || t.actual === t.normal) return false;
  return (['whole', 'half', 'quarter', 'eighth', '16th', '32nd'] as const).every((base) => (durationTicks({ base, dots: 0 }) * t.normal) % t.actual === 0);
}

/** Sounding length of an event in ticks, taking any tuplet into account. */
export function eventTicks(e: Pick<ScoreEvent, 'duration' | 'tuplet'> & { grace?: GraceKind }): number {
  if (e.grace) return 0;
  const written = durationTicks(e.duration);
  return e.tuplet ? (written * e.tuplet.normal) / e.tuplet.actual : written;
}

export interface Staff {
  id: string;
  clef: ClefSign;
}

/**
 * How a part is written compared with how it sounds, as an interval: sounding = written + this (MusicXML's `<transpose>`).
 * A B-flat clarinet is {steps: -1, semitones: -2} (it sounds a major second below its written notes).
 * The score itself always holds sounding (concert) pitches; a transposing part is shown and exported in written pitch.
 */
export interface PartTransposition {
  steps: number;
  semitones: number;
}

export interface Part {
  id: string;
  name: string;
  /** The instrument preset this part was made from (a key of `PART_PRESETS`): where its range and transposition come from. */
  instrument?: string;
  /** Set for transposing instruments (B-flat clarinet, alto saxophone, horn in F, double bass...). Omitted = written as it sounds. */
  transpose?: PartTransposition;
  /** Playback sound (a key from `SOUNDS`). Omitted = guessed from the name. */
  sound?: string;
  /** How hard this part may be, 1 (easiest) to 8 (see `grades.ts`). Omitted = not graded: nothing is checked. */
  grade?: number;
  /** One staff for most parts, two for piano. */
  staves: Staff[];
}

/** Addresses one voice on one staff of one part, e.g. soprano 1 or the piano's left hand. */
export interface VoiceRef {
  part: string;
  staff: number;
  voice: number;
}

export type Barline = 'double' | 'final';

/** A volta bracket ("1.", "2.", "1, 2."). `start` opens at this bar, `stop` closes after it, `both` is a one-bar ending. */
export interface Ending {
  numbers: string;
  role: 'start' | 'stop' | 'both';
}

/** Key for per-staff data such as clef changes: `S1:0`. */
export const staffKey = (part: string, staff: number): string => `${part}:${staff}`;

export interface HarmonyMark { at: number; symbol: string }

export const JUMPS = ['dc', 'ds', 'dc-fine', 'ds-fine', 'dc-coda', 'ds-coda'] as const;
export type Jump = (typeof JUMPS)[number];
export const JUMP_WORDS: Record<Jump, string> = { dc: 'D.C.', ds: 'D.S.', 'dc-fine': 'D.C. al Fine', 'ds-fine': 'D.S. al Fine', 'dc-coda': 'D.C. al Coda', 'ds-coda': 'D.S. al Coda' };

export interface Measure {
  id: string;
  /** Changes take effect from this measure; omitted means "same as before". */
  time?: TimeSignature;
  key?: KeySignature;
  tempo?: { bpm: number; beatUnit: 'quarter'; /** A tempo word such as "Allegro". */ text?: string };
  /** The bar's length in ticks when it differs from the time signature: a pick-up (anacrusis) or a short last bar. */
  length?: number;
  /** Clef changes at the start of this bar, per staff (`staffKey`). */
  clefs?: Record<string, ClefSign>;
  /** A repeat sign opens at the start of this bar / closes at its end. */
  repeatStart?: boolean;
  /** Start a new system (line) at this bar. */
  systemBreak?: boolean;
  /** Start a new page at this bar (print layout; the editing view stays one continuous page). */
  pageBreak?: boolean;
  repeatEnd?: boolean;
  /** The signs a jump goes to or stops at: segno and coda stand at the start of their bar, "To Coda" and "Fine" at its end. */
  segno?: boolean;
  coda?: boolean;
  toCoda?: boolean;
  fine?: boolean;
  /** "D.C." (from the beginning) or "D.S." (from the segno) at the end of this bar, and how it finishes. */
  jump?: Jump;
  /** Special barline at the end of this bar (a repeat end draws its own). */
  barline?: Barline;
  ending?: Ending;
  /** Chord symbols for this bar, in order: where each starts (ticks into the bar) and how it is written ("Am7", "F/A"). The chord in force continues until the next one, into later bars. */
  harmony?: HarmonyMark[];
  /** Rehearsal mark shown above the bar ("A", "B", "12"). */
  rehearsal?: string;
  /** Events per voice, keyed by `voiceKey()`. Missing voice = empty. */
  voices: Record<string, ScoreEvent[]>;
}

export interface PartMix {
  volume?: number;
  pan?: number;
}

/** Keeps a part's mix within range and leaves out what is at its normal value; undefined when nothing is left. */
export function cleanMix(m: PartMix): PartMix | undefined {
  const volume = Number.isFinite(m.volume) ? Math.max(0, Math.min(1.5, m.volume!)) : 1;
  const pan = Number.isFinite(m.pan) ? Math.max(-1, Math.min(1, m.pan!)) : 0;
  if (volume === 1 && pan === 0) return undefined;
  return { ...(volume !== 1 ? { volume } : {}), ...(pan !== 0 ? { pan } : {}) };
}

export interface Score {
  id: string;
  title: string;
  /** Who wrote it, printed under the title. */
  composer?: string;
  /** The musical style the score is written in (a key from `STYLES`). It decides which theory checks apply. Omitted = common practice. */
  style?: string;
  /** How loud each part is (1 = as written) and where it sits (-1 left to 1 right), by part id. Saved with the score; not part of undo/redo. */
  mix?: Record<string, PartMix>;
  /** Marked stretches of the score with their own style, notes and decision log. Not part of undo/redo. */
  passages?: Passage[];
  parts: Part[];
  measures: Measure[];
}

export function voiceKey(v: VoiceRef): string {
  return `${v.part}:${v.staff}:${v.voice}`;
}

export function parseVoiceKey(key: string): VoiceRef {
  const [part, staff, voice] = key.split(':');
  if (part === undefined || staff === undefined || voice === undefined) throw new Error(`Invalid voice key '${key}'`);
  return { part, staff: Number(staff), voice: Number(voice) };
}

export function findPart(score: Score, partId: string): Part {
  const part = score.parts.find((p) => p.id === partId);
  if (!part) throw new Error(`Unknown part '${partId}'`);
  return part;
}

export function measureIndexById(score: Score, measureId: string): number {
  const i = score.measures.findIndex((m) => m.id === measureId);
  if (i < 0) throw new Error(`Unknown measure '${measureId}'`);
  return i;
}

export interface EventLocation {
  measureIndex: number;
  voice: string;
  index: number;
  event: ScoreEvent;
}

/** Finds an event by ID anywhere in the score. Returns undefined if absent. */
export function locateEvent(score: Score, eventId: string): EventLocation | undefined {
  for (let measureIndex = 0; measureIndex < score.measures.length; measureIndex++) {
    const measure = score.measures[measureIndex]!;
    for (const [voice, events] of Object.entries(measure.voices)) {
      const index = events.findIndex((e) => e.id === eventId);
      if (index >= 0) return { measureIndex, voice, index, event: events[index]! };
    }
  }
  return undefined;
}

/** Time signature in force at a measure (walks back to the last change). Defaults to 4/4 if none is set. */
export function timeAt(score: Score, measureIndex: number): TimeSignature {
  for (let i = Math.min(measureIndex, score.measures.length - 1); i >= 0; i--) {
    const t = score.measures[i]?.time;
    if (t) return t;
  }
  return { beats: 4, beatType: 4 };
}

export function keyAt(score: Score, measureIndex: number): KeySignature {
  for (let i = Math.min(measureIndex, score.measures.length - 1); i >= 0; i--) {
    const k = score.measures[i]?.key;
    if (k) return k;
  }
  return { fifths: 0, mode: 'major' };
}

/** Tempo (quarter-note BPM) in force at a measure, if any has been set. */
export function tempoAt(score: Score, measureIndex: number): number | undefined {
  for (let i = Math.min(measureIndex, score.measures.length - 1); i >= 0; i--) {
    const t = score.measures[i]?.tempo;
    if (t) return t.bpm;
  }
  return undefined;
}

/** The clef of a staff at a bar: the latest change at or before it, else the staff's own clef. */
export function clefAt(score: Score, partId: string, staffIndex: number, measureIndex: number): ClefSign {
  const key = staffKey(partId, staffIndex);
  for (let i = Math.min(measureIndex, score.measures.length - 1); i >= 0; i--) {
    const c = score.measures[i]?.clefs?.[key];
    if (c) return c;
  }
  return findPart(score, partId).staves[staffIndex]!.clef;
}

/** Length of a bar in ticks: its own `length` if it has one (pick-up bars), otherwise from the time signature in force. */
export function measureLength(score: Score, measureIndex: number): number {
  const own = score.measures[measureIndex]?.length;
  if (own !== undefined) return own;
  const t = timeAt(score, measureIndex);
  return measureTicks(t.beats, t.beatType);
}
