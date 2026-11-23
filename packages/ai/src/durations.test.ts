import { describe, expect, it } from 'vitest';
import { annotateDurationErrors, padShortBars, restsFor } from './durations';

const notation = '#allegro 0.2\nm3\nS: C5q D5q E5q F5q\nA: !mf (G4q{Glo-} A4q) [C4 E4]h.\nm4\nA: G4h G4q\nB: C3w';

describe('bar length helpers', () => {
  it('shows how a line that is too long adds up', () => {
    const [a] = annotateDurationErrors(notation, ['m3 A: duration 4.5 beats (quarter=1), expected 4']);
    expect(a).toContain('Running total');
    expect(a).toContain('G4q=1');
    expect(a).toContain('[C4 E4]h.=5');
    expect(a).toContain('must total exactly 4');
  });
  it('leaves other errors, unknown lines and tuplet lines alone', () => {
    expect(annotateDurationErrors(notation, ['m3 Q: unknown part'])).toEqual(['m3 Q: unknown part']);
    expect(annotateDurationErrors(notation, ['m9 A: duration 3 beats (quarter=1), expected 4'])).toEqual(['m9 A: duration 3 beats (quarter=1), expected 4']);
    const t = '#allegro 0.2\nm1\nA: 3:2< C5e D5e E5e > C5q';
    expect(annotateDurationErrors(t, ['m1 A: duration 3 beats (quarter=1), expected 4'])[0]).not.toContain('Running');
  });
  it('writes rests of any missing length that can be written', () => {
    expect(restsFor(1)).toEqual(['Rq']);
    expect(restsFor(3)).toEqual(['Rh.']);
    expect(restsFor(2.5)).toEqual(['Rh', 'Re']);
    expect(restsFor(0.1)).toBeUndefined();
  });
  it('pads a short bar with rests, but only when every complaint is "too short"', () => {
    const r = padShortBars(notation, ['m4 A: duration 3 beats (quarter=1), expected 4']);
    expect(r!.notation).toContain('A: G4h G4q Rq');
    expect(r!.padded).toEqual(['bar 4 A']);
    expect(padShortBars(notation, ['m3 A: duration 5 beats (quarter=1), expected 4'])).toBeUndefined();
    expect(padShortBars(notation, ['m4 A: duration 3 beats (quarter=1), expected 4', 'm3 S: bad token'])).toBeUndefined();
    expect(padShortBars(notation, [])).toBeUndefined();
  });
});
