import type { HarmonyMark } from './model';
import type { Step } from './pitch';
import { toMidi } from './pitch';
import type { PartTransposition } from './model';
import { movePitch } from './written';

/**
 * Chord symbols as a lead sheet writes them (C, Am7, F/A, Bbmaj7, G7sus4...). A bar can carry them (`Measure.harmony`), independent of the notes: they are what the band plays,
 * the harmony a tune sits on. They are held in sounding (concert) pitch, so they never change with an instrument's transposition.
 */

export type ChordKind =
  | 'major' | 'minor' | 'diminished' | 'augmented' | 'sus4' | 'sus2' | 'six' | 'minor6' | 'dominant7' | 'major7' | 'minor7' | 'half-diminished' | 'diminished7'
  | 'dominant9' | 'minor9' | 'major9' | 'power' | 'add9';

export interface ChordRoot { step: Step; alter: number }
export interface ParsedChord { root: ChordRoot; kind: ChordKind; bass?: ChordRoot }

/** Semitones above the root, and the suffix the symbol is written with. */
const KINDS: Record<ChordKind, { suffix: string; tones: number[]; xml: string }> = {
  major: { suffix: '', tones: [0, 4, 7], xml: 'major' },
  minor: { suffix: 'm', tones: [0, 3, 7], xml: 'minor' },
  diminished: { suffix: 'dim', tones: [0, 3, 6], xml: 'diminished' },
  augmented: { suffix: 'aug', tones: [0, 4, 8], xml: 'augmented' },
  sus4: { suffix: 'sus4', tones: [0, 5, 7], xml: 'suspended-fourth' },
  sus2: { suffix: 'sus2', tones: [0, 2, 7], xml: 'suspended-second' },
  six: { suffix: '6', tones: [0, 4, 7, 9], xml: 'major-sixth' },
  minor6: { suffix: 'm6', tones: [0, 3, 7, 9], xml: 'minor-sixth' },
  dominant7: { suffix: '7', tones: [0, 4, 7, 10], xml: 'dominant' },
  major7: { suffix: 'maj7', tones: [0, 4, 7, 11], xml: 'major-seventh' },
  minor7: { suffix: 'm7', tones: [0, 3, 7, 10], xml: 'minor-seventh' },
  'half-diminished': { suffix: 'm7b5', tones: [0, 3, 6, 10], xml: 'half-diminished' },
  diminished7: { suffix: 'dim7', tones: [0, 3, 6, 9], xml: 'diminished-seventh' },
  dominant9: { suffix: '9', tones: [0, 4, 7, 10, 2], xml: 'dominant-ninth' },
  minor9: { suffix: 'm9', tones: [0, 3, 7, 10, 2], xml: 'minor-ninth' },
  major9: { suffix: 'maj9', tones: [0, 4, 7, 11, 2], xml: 'major-ninth' },
  power: { suffix: '5', tones: [0, 7], xml: 'power' },
  add9: { suffix: 'add9', tones: [0, 4, 7, 2], xml: 'major' },
};

const SUFFIXES: [string, ChordKind][] = [
  ['', 'major'], ['maj', 'major'], ['M', 'major'], ['m', 'minor'], ['min', 'minor'], ['-', 'minor'], ['dim', 'diminished'], ['°', 'diminished'], ['o', 'diminished'],
  ['aug', 'augmented'], ['+', 'augmented'], ['sus4', 'sus4'], ['sus', 'sus4'], ['sus2', 'sus2'], ['6', 'six'], ['m6', 'minor6'], ['min6', 'minor6'], ['7', 'dominant7'], ['dom7', 'dominant7'],
  ['maj7', 'major7'], ['M7', 'major7'], ['Δ', 'major7'], ['Δ7', 'major7'], ['m7', 'minor7'], ['min7', 'minor7'], ['-7', 'minor7'], ['m7b5', 'half-diminished'], ['ø', 'half-diminished'], ['ø7', 'half-diminished'],
  ['dim7', 'diminished7'], ['°7', 'diminished7'], ['9', 'dominant9'], ['m9', 'minor9'], ['min9', 'minor9'], ['maj9', 'major9'], ['M9', 'major9'], ['5', 'power'], ['add9', 'add9'], ['add2', 'add9'],
];
const SUFFIX_TO_KIND = new Map(SUFFIXES);

const rootOf = (letter: string, acc: string | undefined): ChordRoot => ({ step: letter.toUpperCase() as Step, alter: acc === '#' || acc === '♯' ? 1 : acc === 'b' || acc === '♭' ? -1 : 0 });

/** Reads a chord symbol, or returns undefined if it is not one we know. */
export function parseChordSymbol(text: string): ParsedChord | undefined {
  const m = /^([A-Ga-g])([#b♯♭]?)([^/]*)(?:\/([A-Ga-g])([#b♯♭]?))?$/.exec(text.trim().replace(/\s+/g, ''));
  if (!m) return undefined;
  const kind = SUFFIX_TO_KIND.get(m[3]!);
  if (!kind) return undefined;
  return { root: rootOf(m[1]!, m[2]), kind, ...(m[4] ? { bass: rootOf(m[4], m[5]) } : {}) };
}

const rootText = (r: ChordRoot) => `${r.step}${r.alter > 0 ? '#'.repeat(r.alter) : 'b'.repeat(-r.alter)}`;

/** The one way a chord is written in a score ("Bbmaj7", "F/A"), whatever spelling it was typed in. */
export function formatChordSymbol(c: ParsedChord): string {
  return `${rootText(c.root)}${KINDS[c.kind].suffix}${c.bass ? `/${rootText(c.bass)}` : ''}`;
}

/** Tidies a typed symbol: undefined if it is not a chord. */
export function normaliseChordSymbol(text: string): string | undefined {
  const c = parseChordSymbol(text);
  return c ? formatChordSymbol(c) : undefined;
}

const pcOf = (r: ChordRoot) => (((toMidi({ step: r.step, alter: r.alter, octave: 4 }) % 12) + 12) % 12);
export const chordRootPc = (c: ParsedChord): number => pcOf(c.root);
/** The pitch classes (0-11) the chord is built from, root first. */
export const chordPitchClasses = (c: ParsedChord): number[] => KINDS[c.kind].tones.map((t) => (pcOf(c.root) + t) % 12);
export const chordIntervals = (kind: ChordKind): number[] => KINDS[kind].tones;
export const chordXmlKind = (kind: ChordKind): string => KINDS[kind].xml;

/** The chord kind for a MusicXML `<kind>` name (and the `text` attribute, which tells 6 from major etc.), with whether an added ninth was declared. */
export function chordKindFromXml(name: string, addedNinth = false): ChordKind | undefined {
  if (name === 'major' && addedNinth) return 'add9';
  return (Object.keys(KINDS) as ChordKind[]).find((k) => k !== 'add9' && KINDS[k].xml === name);
}

/** The chord moved by an interval, for transposing a score. */
export function transposeChord(c: ParsedChord, interval: PartTransposition): ParsedChord {
  const move = (r: ChordRoot): ChordRoot => { const p = movePitch({ step: r.step, alter: r.alter, octave: 4 }, interval); return { step: p.step, alter: p.alter }; };
  return { root: move(c.root), kind: c.kind, ...(c.bass ? { bass: move(c.bass) } : {}) };
}

/** The symbol moved by an interval. Unreadable symbols are returned unchanged. */
export function transposeChordSymbol(symbol: string, interval: PartTransposition): string {
  const c = parseChordSymbol(symbol);
  return c ? formatChordSymbol(transposeChord(c, interval)) : symbol;
}

/** A bar's chords as text for notation: `C Am7@3` (beat numbers start at 1; a chord on beat 1 has no @). */
export function chordsText(marks: HarmonyMark[], beatTicks: number): string {
  return marks.map((h) => (h.at === 0 ? h.symbol : `${h.symbol}@${Math.round((h.at / beatTicks + 1) * 100) / 100}`)).join(' ');
}

/** The reverse of `chordsText`: marks for a bar, or an error message naming what could not be read. */
export function parseChordsText(text: string, beatTicks: number): { marks: HarmonyMark[] } | { error: string } {
  const marks: HarmonyMark[] = [];
  for (const token of text.split(/\s+/).filter(Boolean)) {
    const [sym, beat] = token.split('@') as [string, string | undefined];
    const symbol = normaliseChordSymbol(sym);
    if (!symbol) return { error: `'${sym}' is not a chord symbol I know` };
    const b = beat === undefined ? 1 : Number(beat);
    if (!Number.isFinite(b) || b < 1) return { error: `'${token}': the beat after @ must be 1 or more` };
    marks.push({ at: Math.round((b - 1) * beatTicks), symbol });
  }
  return { marks };
}

export interface BarShape { length: number; beat: number }

/**
 * Chords for several bars from one line of text: bars are separated by `|`, and the chords of a bar share it evenly (`C | Am | F G | G7` gives F the
 * first half of bar 3 and G the second), unless a chord says where it falls with `@beat` (`C Am@3`). A bar left empty, or written `-`, has no chords.
 * Fewer bars of chords than bars given is fine (the rest have none); more is an error.
 */
export function parseChordBars(text: string, bars: BarShape[]): { bars: HarmonyMark[][] } | { error: string } {
  const parts = text.split('|').map((p) => p.trim());
  while (parts.length > 0 && parts.at(-1) === '') parts.pop();
  if (parts.length > bars.length) return { error: `There are chords for ${parts.length} bars but only ${bars.length} selected` };
  const out: HarmonyMark[][] = [];
  for (let i = 0; i < bars.length; i++) {
    const part = parts[i] ?? '';
    const tokens = part === '-' ? [] : part.split(/\s+/).filter(Boolean);
    const bar = bars[i]!;
    if (tokens.some((t) => t.includes('@'))) {
      const r = parseChordsText(tokens.join(' '), bar.beat);
      if ('error' in r) return { error: `Bar ${i + 1}: ${r.error}` };
      out.push(r.marks);
      continue;
    }
    const beats = Math.max(1, Math.round(bar.length / bar.beat));
    if (tokens.length > beats) return { error: `Bar ${i + 1} has ${tokens.length} chords but only ${beats} beats` };
    const marks: HarmonyMark[] = [];
    for (let k = 0; k < tokens.length; k++) {
      const symbol = normaliseChordSymbol(tokens[k]!);
      if (!symbol) return { error: `Bar ${i + 1}: '${tokens[k]}' is not a chord symbol I know (examples: C, Am7, F/A, Bbmaj7)` };
      marks.push({ at: Math.round((k * beats) / tokens.length) * bar.beat, symbol });
    }
    out.push(marks);
  }
  return { bars: out };
}

/** The text `parseChordBars` reads back to the same chords. */
export function chordBarsText(bars: HarmonyMark[][], shapes: BarShape[]): string {
  const text = bars.map((marks, i) => {
    if (marks.length === 0) return '-';
    const { length, beat } = shapes[i]!;
    const beats = Math.max(1, Math.round(length / beat));
    const even = marks.length <= beats && marks.every((m, k) => m.at === Math.round((k * beats) / marks.length) * beat);
    return even ? marks.map((m) => m.symbol).join(' ') : chordsText(marks, beat);
  });
  while (text.length > 0 && text.at(-1) === '-') text.pop();
  return text.join(' | ');
}
