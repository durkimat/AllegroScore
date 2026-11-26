import { describe, expect, it } from 'vitest';
import { bestChordPath, keyPrior, DEFAULT_PATH_WEIGHTS } from './chord-path';
import { type ChordCandidate, chordCandidates } from './chords';

const cMajor = { fifths: 0, mode: 'major' as const };
const cand = (root: number, quality: ChordCandidate['quality'], score: number): ChordCandidate => ({ root, quality, tones: [], inversion: 0, confidence: score, score });
const weights = (pcs: number[]) => new Map(pcs.map((p) => [p, 1] as [number, number]));

describe('chord path', () => {
  it('prefers the key\'s own chord over an equally good reading outside it', () => {
    const inKey = cand(7, 'major', 0.5);
    const outside = cand(6, 'major', 0.5);
    expect(keyPrior(inKey, cMajor, DEFAULT_PATH_WEIGHTS)).toBeGreaterThan(keyPrior(outside, cMajor, DEFAULT_PATH_WEIGHTS));
    expect(bestChordPath([[outside, inKey]], [cMajor])).toEqual([1]);
  });

  it('reads a diminished seventh as the leading note of the tonic, not its other notes', () => {
    // B D F Ab sounds like four diminished sevenths; in C the usual reading is B
    const found = chordCandidates(weights([11, 2, 5, 8]), undefined, 8).filter((c) => c.quality === 'diminished7');
    expect(found.length).toBeGreaterThan(1);
    const picks = bestChordPath([found], [cMajor]);
    expect(found[picks[0]!]!.root).toBe(11);
  });

  it('leaves beats with no chord as gaps and keeps the rest together', () => {
    const a = cand(0, 'major', 0.5);
    expect(bestChordPath([[a], [], [a]], [cMajor, cMajor, cMajor])).toEqual([0, -1, 0]);
  });
});
