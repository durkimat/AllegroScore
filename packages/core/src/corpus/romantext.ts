/**
 * A reader for RomanText (the plain-text harmonic analyses in the When in Rome corpus): which chord, in which key, from which bar and beat. It works out each chord's root as a
 * pitch class, so human analyses can be compared with the analysis engine. Chords it cannot place from a Roman numeral alone (augmented sixths, cadential 6/4 labels) are kept
 * but have no root. Licence of the analyses: see docs/PROF-SOURCES-SURVEY.md; they are read for checking only.
 */
export interface HumanChordLabel {
  /** The bar number as written in the analysis (0 is a pick-up bar). */
  bar: number;
  /** The beat within the bar (1-based, may be fractional). */
  beat: number;
  /** The key in force, such as `Bb` or `f#` (lower case = minor). */
  key: string;
  /** The Roman numeral text, as written. */
  roman: string;
  /** Root as a pitch class 0-11, or undefined if the label has no single root (augmented sixths, "Cad64"). */
  root: number | undefined;
  /** `major`, `minor`, `dominant`, `diminished`, `half-diminished`, `augmented` or undefined when unknown. */
  quality: 'major' | 'minor' | 'dominant' | 'diminished' | 'half-diminished' | 'augmented' | undefined;
  /** Whether the chord is a seventh chord. */
  seventh: boolean;
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const NUMERAL = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

/** `Bb` or `f#` as a tonic pitch class and a mode. */
export function parseKey(token: string): { tonic: number; minor: boolean } | undefined {
  const m = /^([A-Ga-g])([#b-]*)$/.exec(token);
  if (!m) return undefined;
  const letter = m[1]!;
  let tonic = LETTER[letter.toUpperCase()]!;
  for (const a of m[2]!) tonic += a === '#' ? 1 : -1;
  return { tonic: ((tonic % 12) + 12) % 12, minor: letter === letter.toLowerCase() };
}

function rootOf(numeral: string, tonic: number, minor: boolean): number | undefined {
  const m = /^([b#-]*)([ivIV]+)(o|°|ø|\+)?/.exec(numeral);
  if (!m) return undefined;
  const degree = NUMERAL.indexOf(m[2]!.toLowerCase());
  if (degree < 0) return undefined;
  let pc = (minor ? MINOR : MAJOR)[degree]!;
  // a lower-case leading-tone chord in minor uses the raised seventh
  if (minor && degree === 6 && m[2] === 'vii' && m[3]) pc = 11;
  for (const a of m[1]!) pc += a === '#' ? 1 : -1;
  return (((tonic + pc) % 12) + 12) % 12;
}

function qualityOf(numeral: string): { quality: HumanChordLabel['quality']; seventh: boolean } {
  const m = /^([b#-]*)([ivIV]+)(o|°|ø|\+)?(\d*)/.exec(numeral);
  if (!m) return { quality: undefined, seventh: false };
  const upper = m[2] === m[2]!.toUpperCase();
  const figs = m[4] ?? '';
  const seventh = /^(7|65|43|42|2)$/.test(figs);
  if (m[3] === 'o' || m[3] === '°') return { quality: 'diminished', seventh };
  if (m[3] === 'ø') return { quality: 'half-diminished', seventh: true };
  if (m[3] === '+') return { quality: 'augmented', seventh };
  const dominantLike = upper && m[2] === 'V' && seventh;
  return { quality: dominantLike ? 'dominant' : upper ? 'major' : 'minor', seventh };
}

/** Parses one chord token (without beat or key markers) into a root and quality in the given key. */
export function parseChord(token: string, key: { tonic: number; minor: boolean }): Pick<HumanChordLabel, 'root' | 'quality' | 'seventh'> {
  const t = token.replace(/\[[^\]]*\]/g, '');
  if (/^(It|Ger|Fr|Cad|Sp|N6?$)/.test(t) && !/^N/.test(t)) return { root: undefined, quality: undefined, seventh: false };
  if (/^N/.test(t)) return { root: (key.tonic + 1) % 12, quality: 'major', seventh: false };
  const slash = t.indexOf('/');
  const head = slash < 0 ? t : t.slice(0, slash);
  if (slash < 0) {
    const q = qualityOf(head);
    return { root: rootOf(head, key.tonic, key.minor), ...q };
  }
  // applied chord: V7/IV means the dominant of the chord named after the slash
  const target = parseChord(t.slice(slash + 1), key);
  if (target.root === undefined) return { root: undefined, quality: undefined, seventh: false };
  const m = /^([b#-]*)([ivIV]+)(o|°|ø|\+)?(\d*)/.exec(head);
  if (!m) return { root: undefined, quality: undefined, seventh: false };
  const degree = NUMERAL.indexOf(m[2]!.toLowerCase());
  const offset = degree === 4 ? 7 : degree === 6 ? 11 : undefined;
  if (offset === undefined) return { root: undefined, quality: undefined, seventh: false };
  return { root: (target.root + offset) % 12, ...qualityOf(head) };
}

export function parseRomanText(text: string): HumanChordLabel[] {
  const out: HumanChordLabel[] = [];
  const byBar = new Map<number, HumanChordLabel[]>();
  let key = { tonic: 0, minor: false };
  let keyName = 'C';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const rep = /^m(\d+)-(\d+)\s*=\s*m(\d+)-(\d+)/.exec(line);
    if (rep) {
      const [a, b, c] = [Number(rep[1]), Number(rep[2]), Number(rep[3])];
      for (let bar = a; bar <= b; bar++) for (const l of byBar.get(c + (bar - a)) ?? []) { const copy = { ...l, bar }; out.push(copy); byBar.set(bar, [...(byBar.get(bar) ?? []), copy]); }
      continue;
    }
    const m = /^m(\d+)\s*(.*)$/.exec(line);
    if (!m) continue;
    const bar = Number(m[1]);
    let beat = 1;
    for (const token of m[2]!.split(/\s+/).filter(Boolean)) {
      const b = /^b(\d+(?:\.\d+)?)$/.exec(token);
      if (b) { beat = Number(b[1]); continue; }
      if (token.endsWith(':') && token.length > 1) {
        const k = parseKey(token.slice(0, -1));
        if (k) { key = k; keyName = token.slice(0, -1); }
        continue;
      }
      if (/^(\|\||\|:|:\||\|)$/.test(token) || /^\|\|:?$/.test(token) || token === '=' || /^\[.*\]$/.test(token) || token.startsWith('s') && /^s\d/.test(token)) continue;
      if (!/^[b#-]*[ivIV]|^(It|Ger|Fr|Cad|N)/.test(token)) continue;
      const c = parseChord(token, key);
      const label: HumanChordLabel = { bar, beat, key: keyName, roman: token, root: c.root, quality: c.quality, seventh: c.seventh };
      out.push(label);
      byBar.set(bar, [...(byBar.get(bar) ?? []), label]);
    }
  }
  return out;
}
