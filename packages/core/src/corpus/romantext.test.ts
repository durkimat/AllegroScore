import { describe, expect, it } from 'vitest';
import { parseChord, parseKey, parseRomanText } from './romantext';

describe('RomanText reader', () => {
  it('reads keys and plain, inverted and seventh chords', () => {
    expect(parseKey('Bb')).toEqual({ tonic: 10, minor: false });
    expect(parseKey('f#')).toEqual({ tonic: 6, minor: true });
    const C = { tonic: 0, minor: false };
    expect(parseChord('V7', C)).toMatchObject({ root: 7, quality: 'dominant', seventh: true });
    expect(parseChord('ii6', C)).toMatchObject({ root: 2, quality: 'minor', seventh: false });
    expect(parseChord('IV', C).root).toBe(5);
    expect(parseChord('viio7', C)).toMatchObject({ root: 11, quality: 'diminished', seventh: true });
    expect(parseChord('viiø65', C)).toMatchObject({ root: 11, quality: 'half-diminished', seventh: true });
  });
  it('reads minor keys, flat chords and applied chords', () => {
    const a = { tonic: 9, minor: true };
    expect(parseChord('i', a).root).toBe(9);
    expect(parseChord('VI', a).root).toBe(5); // F in A minor
    expect(parseChord('V', a).root).toBe(4);
    expect(parseChord('bII6', { tonic: 0, minor: false }).root).toBe(1);
    expect(parseChord('V7/IV', { tonic: 0, minor: false }).root).toBe(0); // dominant of F is C
    expect(parseChord('viio7/V', { tonic: 0, minor: false }).root).toBe(6); // F# is the leading tone of G
  });
  it('gives augmented sixths and cadential labels no root', () => {
    expect(parseChord('Fr43', { tonic: 0, minor: false }).root).toBeUndefined();
    expect(parseChord('Ger65', { tonic: 0, minor: false }).root).toBeUndefined();
  });
  it('places labels by bar and beat, tracks key changes and repeats', () => {
    const labels = parseRomanText('Composer: x\n\nTime Signature: 4/4\n\nm1 C: I b3 V\nm2 b2 G: I6 b3.5 V7\nm3-4 = m1-2');
    expect(labels.map((l) => [l.bar, l.beat, l.roman, l.root])).toEqual([
      [1, 1, 'I', 0], [1, 3, 'V', 7], [2, 2, 'I6', 7], [2, 3.5, 'V7', 2], [3, 1, 'I', 0], [3, 3, 'V', 7], [4, 2, 'I6', 7], [4, 3.5, 'V7', 2],
    ]);
  });
});
