import type { KeySignature } from '../model';
import { type ChordCandidate, tonicOf } from './chords';

/** Tunable weights for choosing a run of chords (exported so the corpus check can try variants). */
export interface PathWeights {
  /** Added for a chord whose root and quality are the usual ones for that degree of the key. */
  inKey: number;
  /** Added for a chord whose root is a note of the key but whose quality is unusual. */
  inKeyRoot: number;
  /** Added for staying on the same chord from one beat to the next. */
  stay: number;
  /** Added for a progression that is common (a fifth down, a step up, and so on). */
  progression: number;
  /** Added for a dominant-type chord whose root is a fifth above the next chord's root (a secondary or main dominant). */
  dominant: number;
  /** Extra for a diminished seventh chord read as the leading note of a main chord other than the tonic. */
  dim7Leading: number;
}

export const DEFAULT_PATH_WEIGHTS: PathWeights = { inKey: 0.12, inKeyRoot: 0.04, stay: 0.05, progression: 0.04, dominant: 0.05, dim7Leading: 0.1 };

const MAJOR_USUAL: Record<number, string> = { 0: 'major', 2: 'minor', 4: 'minor', 5: 'major', 7: 'major', 9: 'minor', 11: 'diminished' };
const MINOR_USUAL: Record<number, string> = { 0: 'minor', 2: 'diminished', 3: 'major', 5: 'minor', 7: 'major', 8: 'major', 10: 'major', 11: 'diminished' };

const triadKind = (c: ChordCandidate): string =>
  c.quality === 'dominant7' || c.quality === 'major7' ? 'major' : c.quality === 'minor7' ? 'minor' : c.quality === 'half-diminished7' || c.quality === 'diminished7' ? 'diminished' : c.quality;

/** How well a chord belongs to the key (0 when it does not). */
export function keyPrior(c: ChordCandidate, key: KeySignature, w: PathWeights): number {
  const tonic = tonicOf(key);
  const degree = (c.root - tonic + 12) % 12;
  const minor = key.mode === 'minor';
  // a diminished seventh chord sounds the same whichever of its four notes is called the root; the usual reading is the leading note of the tonic, or of the dominant and other main chords
  if (c.quality === 'diminished7') {
    if (degree === 11) return w.inKey + w.dim7Leading;
    const target = (degree + 1) % 12;
    return target === 7 || (minor ? target === 3 || target === 5 : target === 5 || target === 2 || target === 9) ? w.inKeyRoot + w.dim7Leading : 0;
  }
  const usual = (minor ? MINOR_USUAL : MAJOR_USUAL)[degree];
  if (usual === undefined) return 0;
  const kind = triadKind(c);
  // the leading-tone and dominant chords are major or dominant-seventh in a minor key, and a major chord on the dominant is usual in both modes
  if (usual === kind || (minor && degree === 7 && kind === 'major') || (minor && degree === 11 && kind === 'diminished')) return w.inKey;
  if (!minor && degree === 7 && (c.quality === 'dominant7' || c.quality === 'major')) return w.inKey;
  return w.inKeyRoot;
}

/** Steps between roots that are common in tonal music (fifth down, step up, third down, and so on), as semitones up from one root to the next. */
const COMMON_MOVES = new Set([5, 7, 2, 9, 4, 3, 10]);
// a descending fifth (up 5), then the rest; weights are scaled below
const MOVE_WEIGHT: Record<number, number> = { 5: 1, 7: 0.6, 2: 0.5, 9: 0.5, 4: 0.3, 3: 0.3, 10: 0.4 };

function transition(a: ChordCandidate, b: ChordCandidate, w: PathWeights): number {
  if (a.root === b.root) return w.stay;
  const move = (b.root - a.root + 12) % 12;
  let s = COMMON_MOVES.has(move) ? w.progression * (MOVE_WEIGHT[move] ?? 0) : 0;
  const dominantType = a.quality === 'major' || a.quality === 'dominant7';
  if (dominantType && move === 5) s += w.dominant;
  return s;
}

/**
 * Chooses one candidate per beat so the whole run reads well: each beat's own fit, a prior for chords that belong to the key, and a bonus for common progressions. `candidates[i]` is
 * the list for beat i (possibly empty); the result has the chosen index for each beat or -1 where there is none.
 */
export function bestChordPath(candidates: ChordCandidate[][], keys: KeySignature[], w: PathWeights = DEFAULT_PATH_WEIGHTS): number[] {
  const n = candidates.length;
  const out = new Array<number>(n).fill(-1);
  let start = 0;
  while (start < n) {
    if (candidates[start]!.length === 0) { start++; continue; }
    let end = start;
    while (end + 1 < n && candidates[end + 1]!.length > 0) end++;
    // Viterbi over this unbroken stretch
    let prev = candidates[start]!.map((c) => c.score + keyPrior(c, keys[start]!, w));
    const back: number[][] = [[]];
    for (let i = start + 1; i <= end; i++) {
      const cur: number[] = [];
      const bp: number[] = [];
      candidates[i]!.forEach((c) => {
        let best = -Infinity;
        let arg = 0;
        candidates[i - 1]!.forEach((p, j) => {
          const v = prev[j]! + transition(p, c, w);
          if (v > best) { best = v; arg = j; }
        });
        cur.push(best + c.score + keyPrior(c, keys[i]!, w));
        bp.push(arg);
      });
      back.push(bp);
      prev = cur;
    }
    let k = prev.indexOf(Math.max(...prev));
    for (let i = end; i >= start; i--) {
      out[i] = k;
      if (i > start) k = back[i - start]![k]!;
    }
    start = end + 1;
  }
  return out;
}
