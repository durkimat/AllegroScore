import type { KeySignature } from '../model';

/** Pitch classes 0-11 (C = 0). */
export type ChordQuality = 'major' | 'minor' | 'diminished' | 'augmented' | 'dominant7' | 'major7' | 'minor7' | 'half-diminished7' | 'diminished7';

interface Template {
  quality: ChordQuality;
  /** Semitones above the root, root first. */
  tones: number[];
}

const TEMPLATES: Template[] = [
  { quality: 'major', tones: [0, 4, 7] },
  { quality: 'minor', tones: [0, 3, 7] },
  { quality: 'diminished', tones: [0, 3, 6] },
  { quality: 'augmented', tones: [0, 4, 8] },
  { quality: 'dominant7', tones: [0, 4, 7, 10] },
  { quality: 'major7', tones: [0, 4, 7, 11] },
  { quality: 'minor7', tones: [0, 3, 7, 10] },
  { quality: 'half-diminished7', tones: [0, 3, 6, 10] },
  { quality: 'diminished7', tones: [0, 3, 6, 9] },
];

export interface ChordMatch {
  root: number;
  quality: ChordQuality;
  /** Pitch classes of the chord (root first, as in the template). */
  tones: number[];
  /** 0 = root position, 1 = first inversion, 2 = second, 3 = third (sevenths). -1 if the bass is not a chord tone. */
  inversion: number;
  /** 0-1: how well the sounding notes fit. */
  confidence: number;
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const pcName = (pc: number): string => NAMES[((pc % 12) + 12) % 12]!;

/** One reading of some sounding notes as a chord, with how well it fits (higher is better; roughly -1 to 1, relative to the weight of the notes). */
export interface ChordCandidate extends ChordMatch {
  score: number;
}

/**
 * The best readings of some sounding pitch classes, best first. `weights` maps pitch class to how much it sounds (duration); `bass` is the lowest note's pitch class. Notes outside the
 * chord count against it (they may be non-chord tones), and missing the root or third counts more than missing the fifth, as in everyday harmonic analysis.
 */
export function chordCandidates(weights: Map<number, number>, bass: number | undefined, limit = 6): ChordCandidate[] {
  const total = [...weights.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const present = [...weights.keys()];
  if (present.length < 2 && bass === undefined) return [];
  const all: { score: number; root: number; t: Template }[] = [];
  for (let root = 0; root < 12; root++) {
    for (const t of TEMPLATES) {
      const set = new Set(t.tones.map((x) => (root + x) % 12));
      let inside = 0;
      let outside = 0;
      for (const [pc, w] of weights) {
        if (set.has(pc)) inside += w;
        else outside += w;
      }
      let score = inside - 1.2 * outside;
      const has = (i: number) => weights.has((root + t.tones[i]!) % 12);
      if (!has(0)) score -= 0.35 * total; // no root
      if (!has(1)) score -= 0.2 * total; // no third
      if (t.tones.length === 4 && !has(3)) score -= 0.25 * total; // a seventh chord without its seventh is just a triad
      if (t.tones.length === 4 && !has(1)) score -= 0.3 * total; // and one without its third is hardly a seventh chord at all
      if (bass !== undefined && root === bass) score += 0.12 * total;
      if (t.tones.length === 4) score -= 0.03 * total; // prefer the simpler reading when equal
      if (t.quality === 'augmented' || t.quality === 'diminished7') score -= 0.04 * total;
      all.push({ score, root, t });
    }
  }
  return all
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .filter((c) => c.score > 0)
    .map((c) => {
      const tones = c.t.tones.map((x) => (c.root + x) % 12);
      const inversion = bass === undefined ? 0 : tones.indexOf(bass);
      return { root: c.root, quality: c.t.quality, tones, inversion, confidence: Math.max(0, Math.min(1, c.score / total)), score: c.score / total };
    });
}

/** The single best chord for some sounding pitch classes (see `chordCandidates`). */
export function identifyChord(weights: Map<number, number>, bass: number | undefined): ChordMatch | undefined {
  const best = chordCandidates(weights, bass, 1)[0];
  if (!best) return undefined;
  return { root: best.root, quality: best.quality, tones: best.tones, inversion: best.inversion, confidence: best.confidence };
}

const MAJOR_DEGREES: Record<number, string> = { 0: 'I', 2: 'II', 4: 'III', 5: 'IV', 7: 'V', 9: 'VI', 11: 'VII' };
const MINOR_DEGREES: Record<number, string> = { 0: 'I', 2: 'II', 3: 'III', 5: 'IV', 7: 'V', 8: 'VI', 10: 'VII', 11: 'VII' };
const FLAT_NUMERALS: Record<number, string> = { 1: 'bII', 3: 'bIII', 6: 'bV', 8: 'bVI', 10: 'bVII', 4: 'III', 9: 'VI', 2: 'II', 11: 'VII' };

export function tonicOf(key: KeySignature): number {
  const major = (((key.fifths * 7) % 12) + 12) % 12;
  return key.mode === 'minor' ? (major + 9) % 12 : major;
}

export interface RomanLabel {
  /** For example `V7`, `ii6`, `I64`, `bVII`, `V7/V`. */
  roman: string;
  /** True if the chord's root is a degree of the key's scale (and its quality is the usual one). */
  diatonic: boolean;
}

const INVERSION_FIGURE: Record<string, string[]> = { triad: ['', '6', '64'], seventh: ['7', '65', '43', '42'] };

/** The chord as a Roman numeral in a key. `next` (the following chord's root) lets a chord a fifth above it be labelled a secondary dominant. */
export function romanNumeral(chord: ChordMatch, key: KeySignature, next?: { root: number }): RomanLabel {
  const tonic = tonicOf(key);
  const degree = (chord.root - tonic + 12) % 12;
  const minorKey = key.mode === 'minor';
  const base = (minorKey ? MINOR_DEGREES : MAJOR_DEGREES)[degree];
  const seventh = chord.tones.length === 4;
  const q = chord.quality;
  const lower = q === 'minor' || q === 'diminished' || q === 'minor7' || q === 'half-diminished7' || q === 'diminished7';
  const inKeyRoot = base !== undefined;
  let numeral = base ?? FLAT_NUMERALS[degree] ?? `?${degree}`;
  const accidental = numeral.startsWith('b') ? 'b' : '';
  if (accidental) numeral = numeral.slice(1);
  numeral = lower ? numeral.toLowerCase() : numeral;
  const suffix = q === 'diminished' || q === 'diminished7' ? '°' : q === 'half-diminished7' ? 'ø' : q === 'augmented' ? '+' : '';
  const figure = chord.inversion < 0 ? (seventh ? '7' : '') : (INVERSION_FIGURE[seventh ? 'seventh' : 'triad']![chord.inversion] ?? '');
  let roman = `${accidental}${numeral}${suffix}${q === 'major7' ? 'maj' : ''}${figure}`;
  // the usual quality for each degree decides "diatonic"
  const usual = minorKey
    ? { 0: 'minor', 2: 'diminished', 3: 'major', 5: 'minor', 7: 'major', 8: 'major', 10: 'major', 11: 'diminished' }[degree]
    : { 0: 'major', 2: 'minor', 4: 'minor', 5: 'major', 7: 'major', 9: 'minor', 11: 'diminished' }[degree];
  const triadQ = q === 'dominant7' ? 'major' : q === 'major7' ? 'major' : q === 'minor7' ? 'minor' : q === 'half-diminished7' || q === 'diminished7' ? 'diminished' : q;
  let diatonic = inKeyRoot && (usual === triadQ || (degree === 7 && triadQ === 'major') || (minorKey && degree === 11 && triadQ === 'diminished'));
  // a secondary dominant: a major or dominant-seventh chord a fifth above the next chord's root, that is not the key's own dominant
  if (!diatonic && next && (q === 'major' || q === 'dominant7') && (chord.root + 5) % 12 === next.root && degree !== 7) {
    const target = ((next.root - tonic + 12) % 12);
    const targetName = (minorKey ? MINOR_DEGREES : MAJOR_DEGREES)[target];
    if (targetName) {
      const lowerTarget = (minorKey ? ({ 0: 1, 2: 1, 5: 1 } as Record<number, number>)[target] : ({ 2: 1, 4: 1, 9: 1 } as Record<number, number>)[target]) === 1;
      roman = `V${seventh ? '7' : ''}/${lowerTarget ? targetName.toLowerCase() : targetName}`;
      diatonic = false;
    }
  }
  return { roman, diatonic };
}

/** A chord symbol such as `G7`, `Dm`, `F#°`, with the bass if it is not the root (`C/E`). */
export function chordSymbol(chord: ChordMatch, bass?: number): string {
  const suffix: Record<ChordQuality, string> = { major: '', minor: 'm', diminished: '°', augmented: '+', dominant7: '7', major7: 'maj7', minor7: 'm7', 'half-diminished7': 'ø7', diminished7: '°7' };
  const slash = bass !== undefined && bass !== chord.root ? `/${pcName(bass)}` : '';
  return `${pcName(chord.root)}${suffix[chord.quality]}${slash}`;
}
