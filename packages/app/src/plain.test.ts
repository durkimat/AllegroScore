import { describe, expect, it } from 'vitest';
import { plain, plainLine } from './plain';

const names = new Map([['a1', 'Alto 1'], ['t1', 'Tenor 1'], ['S', 'Soprano']]);

describe('rule messages in plain words', () => {
  it('names the bar and the parts first and keeps the theory term', () => {
    const p = plain('m2 a1/t1: parallel fifths (D4-G3 to E4-A3)', names);
    expect(p).toMatchObject({ where: 'Bar 2', title: 'Alto 1 and Tenor 1 move in parallel fifths', notes: 'D4-G3, then E4-A3' });
    expect(p.why).toMatch(/two separate lines/);
  });

  it('covers a run of bars, a single part and a bar of the wrong length', () => {
    expect(plain('m2-3 a1/t1: double each other in octaves for 5 notes. Fine if you mean it', names).where).toBe('Bars 2 to 3');
    expect(plain('m4 S: a tritone leap (F4 to B4) is awkward to sing and hear', names).title).toBe('Soprano: a hard jump between notes');
    expect(plain('m1 S: duration 3 beats (quarter=1), expected 4', names).notes).toBe('it has 3 quarter-note beats and needs 4');
  });

  it('says so when one part has both voices, and leaves unknown messages readable', () => {
    expect(plain('m1 S/S: voices cross (C4 is below D4)', names).title).toBe('Two Soprano voices cross over');
    expect(plainLine('m1 S: something new', names)).toBe('Bar 1: Soprano: Something new');
    expect(plainLine('The model reply was empty')).toBe('The model reply was empty');
  });
});
