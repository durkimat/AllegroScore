import type { Score } from '../model';
import { keyAt, timeAt } from '../model';
import { soundOf } from '../sounds';
import { soundingNotes } from './analyse';
import { tonicOf } from './chords';

/**
 * Reading a melody to suggest a style. The engine measures a few plain facts about a line (its scale, range, steps and leaps, rhythm and metre) and scores a set of styles against them,
 * giving the reasons in words so a composer can see why. It offers several contrasting styles and never decides: choosing is the composer's job. The fit rules are simple on purpose and
 * can be refined as the corpus statistics (docs/coverage/corpus-gap-report.md) grow.
 */
export interface MelodyProfile {
  /** Number of notes measured. */
  notes: number;
  /** The key's mode, from the key signature. */
  mode: 'major' | 'minor';
  /** Highest minus lowest note, in semitones. */
  range: number;
  /** Share of moves by step (a second or less) and by leap (a fourth or more). */
  stepwise: number;
  leaps: number;
  /** Share of notes outside the key's notes (counting the minor key's raised sixth and seventh). */
  chromatic: number;
  /** True when the notes use at most five different scale degrees (a pentatonic-like tune). */
  pentatonic: boolean;
  /** Time signature facts. */
  triple: boolean;
  compound: boolean;
  /** Share of notes that are dotted, that start between beats, and that last a half note or longer. */
  dotted: number;
  offBeat: number;
  long: number;
  /** Notes per quarter-note beat. */
  density: number;
  /** In a minor key, whether the raised seventh (leading note) appears; in a major key whether the seventh is lowered. */
  leadingNote: 'present' | 'absent';
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 9, 10, 11];

/** The facts about a melody: one part, in bars `fromMeasure` to `toMeasure` (the top singing part by default). */
export function melodyProfile(score: Score, range: { fromMeasure: number; toMeasure: number; part?: string }): MelodyProfile | undefined {
  const all = soundingNotes(score, range.fromMeasure, range.toMeasure);
  let part = range.part;
  if (!part) {
    const singing = score.parts.filter((p) => soundOf(p) !== 'piano');
    const mean = (id: string) => { const ns = all.filter((n) => n.part === id); return ns.length ? ns.reduce((a, n) => a + n.midi, 0) / ns.length : -1; };
    part = (singing.length ? singing : score.parts).map((p) => p.id).sort((a, b) => mean(b) - mean(a))[0];
  }
  const line = all.filter((n) => n.part === part && n.staff === 0).sort((a, b) => a.start - b.start);
  // a melody is one note at a time: keep the highest note when several start together
  const notes = line.filter((n, i) => i === 0 || n.start !== line[i - 1]!.start || n.midi > line[i - 1]!.midi).filter((n, i, arr) => arr.findIndex((m) => m.start === n.start) === i);
  if (notes.length < 4) return undefined;
  const key = keyAt(score, range.fromMeasure);
  const tonic = tonicOf(key);
  const time = timeAt(score, range.fromMeasure);
  const scale = new Set((key.mode === 'minor' ? MINOR : MAJOR).map((x) => (tonic + x) % 12));
  const midis = notes.map((n) => n.midi);
  let steps = 0;
  let leaps = 0;
  for (let i = 1; i < midis.length; i++) {
    const d = Math.abs(midis[i]! - midis[i - 1]!);
    if (d <= 2) steps++;
    else if (d >= 5) leaps++;
  }
  const moves = Math.max(1, midis.length - 1);
  const degrees = new Set(midis.map((m) => (((m - tonic) % 12) + 12) % 12));
  const beat = 960;
  const barLen = timeAt(score, range.fromMeasure);
  void barLen;
  const dur = (n: { start: number; end: number }) => n.end - n.start;
  const first = notes[0]!.start;
  const last = notes.at(-1)!.end;
  const seventh = (tonic + (key.mode === 'minor' ? 11 : 10)) % 12;
  return {
    notes: notes.length,
    mode: key.mode === 'minor' ? 'minor' : 'major',
    range: Math.max(...midis) - Math.min(...midis),
    stepwise: steps / moves,
    leaps: leaps / moves,
    chromatic: notes.filter((n) => !scale.has(((n.midi % 12) + 12) % 12)).length / notes.length,
    pentatonic: degrees.size <= 5,
    triple: time.beats === 3,
    compound: time.beatType === 8 && time.beats >= 6 && time.beats % 3 === 0,
    dotted: notes.filter((n) => [1.5, 0.75, 0.375].some((r) => Math.abs(dur(n) / beat - r) < 0.02 || Math.abs(dur(n) / beat - r * 2) < 0.02)).length / notes.length,
    offBeat: notes.filter((n) => n.start % beat !== 0).length / notes.length,
    long: notes.filter((n) => dur(n) >= 1900).length / notes.length,
    density: notes.length / Math.max(1, (last - first) / beat),
    leadingNote: midis.some((m) => (((m % 12) + 12) % 12) === seventh) ? 'present' : 'absent',
  };
}

export interface StyleSuggestion {
  /** The style, in plain words. */
  name: string;
  /** The library entry that describes it. */
  entry: string;
  /** The score style (see `STYLES` in knowledge.ts) that goes with it, when there is one. */
  styleId?: string;
  /** Techniques that characterise it, to put in front of Prof. */
  techniques: string[];
  /** 0 to 1: how well the melody fits (a comparison between styles, not a probability). */
  fit: number;
  /** Why, in words the composer can check. */
  why: string[];
}

interface StyleRule { name: string; entry: string; styleId?: string; techniques: string[]; score: (p: MelodyProfile, why: string[]) => number }
const note = (cond: boolean, points: number, why: string[], text: string): number => { if (cond) why.push(text); return cond ? points : 0; };

const STYLES: StyleRule[] = [
  { name: 'Renaissance polyphony (modal, imitative)', styleId: 'renaissance', entry: 'style.renaissance-polyphony', techniques: ['texture.imitation', 'harmony.modal-writing', 'counterpoint.first-species'],
    score: (p, w) => note(p.stepwise >= 0.65, 2, w, 'mostly stepwise') + note(p.range <= 12, 1, w, 'narrow range') + note(p.leadingNote === 'absent', 2, w, 'no leading note, so it can be modal') + note(p.dotted < 0.1, 1, w, 'even, undotted rhythm') + note(p.chromatic < 0.03, 1, w, 'no chromatic notes') + note(p.density <= 1.5, 1, w, 'moves at an even, moderate pace') },
  { name: 'Baroque (continuous motion, sequences, walking bass)', styleId: 'baroque', entry: 'style.baroque-conventions', techniques: ['melody.sequence', 'texture.piano-bass-patterns', 'rhythm.single-voice-decoration'],
    score: (p, w) => note(!p.compound || p.density >= 2, 1, w, 'a steady stream of notes') + note(p.density >= 1.5, 2, w, 'busy enough for continuous motion') + note(p.stepwise >= 0.5, 1, w, 'mostly stepwise, good for sequences') + note(p.chromatic < 0.12, 1, w, 'diatonic') + note(p.range >= 9, 1, w, 'a good range for runs') },
  { name: 'Classical (balanced phrases, light accompaniment)', styleId: 'classical', entry: 'style.classical-conventions', techniques: ['form.antecedent-consequent', 'accompaniment.alberti-bass', 'galant.do-re-mi'],
    score: (p, w) => note(p.mode === 'major', 2, w, 'in a major key') + note(p.chromatic < 0.05, 2, w, 'diatonic') + note(p.range <= 16, 1, w, 'a singable range') + note(p.leaps <= 0.3, 1, w, 'a balance of steps and leaps') + note(!p.compound, 1, w, 'a simple metre') },
  { name: 'Romantic (long line, rich harmony, flowing accompaniment)', styleId: 'romantic', entry: 'style.romantic-conventions', techniques: ['texture.piano-arpeggiated-accompaniment', 'harmony.chromatic-mediant', 'harmony.borrowed-chord'],
    score: (p, w) => note(p.chromatic >= 0.06, 2, w, 'some chromatic notes') + note(p.range >= 12, 2, w, 'a wide range') + note(p.mode === 'minor', 1, w, 'in a minor key') + note(p.long >= 0.15, 1, w, 'long notes to sing out') + note(p.leaps >= 0.15, 1, w, 'expressive leaps') },
  { name: 'Folk song or hymn (simple, strophic)', styleId: 'popular', entry: 'style.folk-conventions', techniques: ['melody.pentatonic', 'texture.drone', 'harmony.harmonise-chorale-melody'],
    score: (p, w) => note(p.pentatonic, 3, w, 'built from five notes or fewer') + note(p.range <= 12, 2, w, 'narrow range') + note(p.stepwise >= 0.6, 1, w, 'mostly stepwise') + note(p.chromatic < 0.03, 1, w, 'no chromatic notes') + note(p.offBeat < 0.3, 1, w, 'on the beat') },
  { name: 'Lullaby or barcarolle (rocking, lilting)', entry: 'style.lullaby', techniques: ['rhythm.compound-time', 'texture.piano-arpeggiated-accompaniment', 'rhythm.triplets'],
    score: (p, w) => note(p.compound, 4, w, 'in a rocking compound metre') + note(p.triple, 2, w, 'in triple time') + note(p.stepwise >= 0.55, 1, w, 'smooth, mostly stepwise') + note(p.leaps <= 0.2, 1, w, 'few leaps') + note(p.range <= 14, 1, w, 'a gentle range') },
  { name: 'March or processional (steady, pointed)', entry: 'style.march', techniques: ['rhythm.dotted-rhythms', 'texture.piano-bass-patterns', 'style.march'],
    score: (p, w) => note(!p.triple && !p.compound, 2, w, 'in duple time') + note(p.dotted >= 0.12, 2, w, 'dotted rhythms') + note(p.offBeat < 0.25, 1, w, 'on the beat') + note(p.leaps >= 0.15, 1, w, 'bold leaps') + note(p.mode === 'major', 1, w, 'in a major key') },
  { name: 'Jazz or pop (syncopated, chord-led)', styleId: 'jazz', entry: 'jazz.ii-v-i', techniques: ['jazz.chord-symbols-and-extensions', 'pop.schemas-four-chord', 'rhythm.syncopation'],
    score: (p, w) => note(p.offBeat >= 0.3, 3, w, 'many notes between the beats') + note(p.long >= 0.1, 1, w, 'held notes') + note(p.chromatic >= 0.04 && p.chromatic < 0.25, 1, w, 'a few blue or passing notes') + note(p.leaps >= 0.2, 1, w, 'leaps typical of a lead line') },
  { name: 'Minimalist or process music (repeating, gradual change)', styleId: 'modern', entry: 'style.minimalism-process-music', techniques: ['texture.ostinato', 'texture.cumulative-entry', 'melody.motif-development'],
    score: (p, w) => note(p.pentatonic || p.chromatic < 0.02, 2, w, 'a small, repeatable set of notes') + note(p.stepwise >= 0.6, 1, w, 'a stepwise figure that can repeat') + note(p.density >= 2, 1, w, 'a steady stream of notes') + note(p.range <= 10, 1, w, 'a compact range') },
];

/** The styles that best fit a melody, best first, each with the reasons. Offers `count` contrasting styles. */
export function suggestStyles(profile: MelodyProfile, count = 3): StyleSuggestion[] {
  const scored = STYLES.map((s) => {
    const why: string[] = [];
    const points = s.score(profile, why);
    return { name: s.name, entry: s.entry, ...(s.styleId ? { styleId: s.styleId } : {}), techniques: s.techniques, fit: Math.min(1, points / 8), why };
  });
  return scored.sort((a, b) => b.fit - a.fit || a.name.localeCompare(b.name)).slice(0, count);
}

/** The suggestion as lines for a model or a panel. */
export function styleSuggestionLines(profile: MelodyProfile, count = 3): string[] {
  return suggestStyles(profile, count).map((s, i) => `${i + 1}. ${s.name}: ${s.why.join('; ') || 'a weak fit'} (see ${s.entry}).`);
}
