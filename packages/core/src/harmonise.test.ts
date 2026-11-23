import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS, analyse, applyCommand, applyNotation, checkRules, createScore, createSequentialIds, harmonise, harmonisationFor, resolveRules, validateScore,
} from './index';
import type { Score } from './index';

const nextId = createSequentialIds(100);
const ALL = ['S', 'A', 'T', 'B'].map((part) => ({ part, staff: 0 }));
const TARGETS: [{ part: string; staff: number }, { part: string; staff: number }, { part: string; staff: number }] = [ALL[1]!, ALL[2]!, ALL[3]!];

function withMelody(melody: string, bars: number, key: { fifths: number; mode: 'major' | 'minor' }, time?: { beats: number; beatType: number }): Score {
  let s = createScore({ parts: ['S', 'A', 'T', 'B'].map((id, i) => ({ id, name: ['Soprano', 'Alto', 'Tenor', 'Bass'][i]!, clefs: [id === 'B' ? 'bass' : id === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })), measures: bars }, createSequentialIds());
  s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key });
  if (time) s = applyCommand(s, { type: 'setTime', measureId: s.measures[0]!.id, time });
  const r = applyNotation(s, `#allegro 0.2\n${melody}`, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: [ALL[0]!] } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}

/** Applies the harmonisation and returns the score and the rule errors found (in chorale style). */
function check(score: Score, bars: number) {
  const h = harmonise(score, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: bars - 1 });
  if ('error' in h) throw new Error(h.error);
  const r = applyNotation(score, h.notation, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: TARGETS } });
  expect(r.errors).toEqual([]);
  const done = applyCommand(score, { type: 'batch', commands: r.commands });
  expect(validateScore(done)).toEqual([]);
  const rules = resolveRules(DEFAULT_REGISTRY, score.style ?? 'chorale', DEFAULT_RULE_SETTINGS).ruleSet;
  const problems = checkRules(done, rules, { fromMeasure: 0, toMeasure: bars - 1 });
  return { h, done, errors: problems.filter((p) => p.severity === 'error'), warnings: problems.filter((p) => p.severity !== 'error') };
}

// C major, one chord per beat: do re mi fa sol ... ending on the tonic after a supertonic
const MELODY = 'm1\nS: E5q E5q D5q C5q\nm2\nS: G5q F5q E5q D5q\nm3\nS: E5q G5q F5q D5q\nm4\nS: D5h C5h';

describe('the four-part harmoniser', () => {
  it('writes alto, tenor and bass that satisfy the rules, with a cadence at the end', () => {
    const base = withMelody(MELODY, 4, { fifths: 0, mode: 'major' });
    const styled = applyCommand(base, { type: 'setStyle', style: 'chorale' });
    const { h, done, errors } = check(styled, 4);
    expect(errors).toEqual([]);
    const a = analyse(done, { fromMeasure: 0, toMeasure: 3 });
    expect(h.chords[0]!.roman).toBe('I');
    expect(h.chords.at(-1)!.roman).toBe('I');
    expect(h.chords.at(-2)!.roman).toMatch(/^V/); // a dominant before the final tonic
    expect(a.cadences.at(-1)!.kind).toMatch(/authentic/);
    // the soprano is untouched and the three new voices exist in every bar
    expect(done.measures[3]!.voices['B:0:1']).toBeDefined();
  });

  it('is repeatable and reports a cost', () => {
    const s = withMelody(MELODY, 4, { fifths: 0, mode: 'major' });
    const one = harmonise(s, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 3 });
    const two = harmonise(s, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 3 });
    expect(one).toEqual(two);
    expect('cost' in one && one.cost).toBeGreaterThan(0);
  });

  it('holds a chord over several beats as one longer note when it is neat', () => {
    const s = withMelody('m1\nS: E5h E5q D5q\nm2\nS: D5w', 2, { fifths: 0, mode: 'major' });
    const h = harmonise(s, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 1 });
    expect('notation' in h && h.notation).toMatch(/B: \S+h\.? /);
  });

  it('works in flat keys and minor keys, spelling notes for the key', () => {
    const f = withMelody('m1\nS: C5q A4q Bb4q C5q\nm2\nS: D5q Bb4q G4q A4q\nm3\nS: Bb4q A4q G4q F4q\nm4\nS: G4h F4h', 4, { fifths: -1, mode: 'major' });
    const out = harmonise(f, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 3 });
    expect('notation' in out && out.notation).toMatch(/Bb|Eb/);
    const minor = withMelody('m1\nS: E5q E5q A4q C5q\nm2\nS: B4q A4q G#4q A4q\nm3\nS: C5q E5q D5q B4q\nm4\nS: B4h A4h', 4, { fifths: 0, mode: 'minor' });
    const { h, errors } = check(applyCommand(minor, { type: 'setStyle', style: 'chorale' }), 4);
    expect(errors).toEqual([]);
    expect(h.chords.at(-1)!.roman).toBe('i');
  });

  it('rests in the melody are rests in the other voices, and compound time works', () => {
    const r = withMelody('m1\nS: E5q Rq D5q C5q\nm2\nS: D5h C5h', 2, { fifths: 0, mode: 'major' });
    const h = harmonise(r, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 1 });
    expect('notation' in h && h.notation).toContain('Rq');
    const six = withMelody('m1\nS: E5q. D5q.\nm2\nS: C5h.', 2, { fifths: 0, mode: 'major' }, { beats: 6, beatType: 8 });
    expect('error' in harmonise(six, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 1 })).toBe(false);
  });

  it('says what it cannot do', () => {
    const empty = createScore({ parts: ['S', 'A', 'T', 'B'].map((id) => ({ id, name: id, clefs: ['treble'] as never })), measures: 1 }, createSequentialIds());
    expect(harmonise(empty, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 0 })).toEqual({ error: 'There is no melody to harmonise in these bars.' });
  });
});

describe('harmonisationFor', () => {
  const s = withMelody(MELODY, 4, { fifths: 0, mode: 'major' });
  it('finds the melody and the three empty staves from a selection, in score order', () => {
    const req = harmonisationFor(s, { fromMeasure: 0, toMeasure: 3, staves: [ALL[3]!, ALL[1]!, ALL[2]!] });
    expect(req).toMatchObject({ melody: { part: 'S', staff: 0 }, targets: [{ part: 'A' }, { part: 'T' }, { part: 'B' }] });
  });
  it('declines other shapes: wrong number of staves, staves that already have music, no melody', () => {
    expect(harmonisationFor(s, { fromMeasure: 0, toMeasure: 3, staves: [ALL[1]!, ALL[2]!] })).toBeUndefined();
    expect(harmonisationFor(s, { fromMeasure: 0, toMeasure: 3, staves: [ALL[0]!, ALL[1]!, ALL[2]!] })).toBeUndefined();
    const nothing = createScore({ parts: ['S', 'A', 'T', 'B'].map((id) => ({ id, name: id, clefs: ['treble'] as never })), measures: 1 }, createSequentialIds());
    expect(harmonisationFor(nothing, { fromMeasure: 0, toMeasure: 0, staves: [ALL[1]!, ALL[2]!, ALL[3]!] })).toBeUndefined();
  });
});

/** A seeded set of diatonic melodies ending on the tonic after a step from re or ti: the rules must hold for every one. */
describe('over many melodies', () => {
  const keys = [
    { fifths: 0, mode: 'major' as const, scale: ['C', 'D', 'E', 'F', 'G', 'A', 'B'], tonicOct: 4, label: 'C major' },
    { fifths: 1, mode: 'major' as const, scale: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'], tonicOct: 4, label: 'G major' },
    { fifths: -1, mode: 'major' as const, scale: ['F', 'G', 'A', 'Bb', 'C', 'D', 'E'], tonicOct: 4, label: 'F major' },
    { fifths: 0, mode: 'minor' as const, scale: ['A', 'B', 'C', 'D', 'E', 'F', 'G#'], tonicOct: 4, label: 'A minor' },
  ];
  it('no rule errors (parallels, crossing, doubled leading tone, ...) in any of 60 harmonisations', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const failures: string[] = [];
    let total = 0;
    for (let n = 0; n < 60; n++) {
      const k = keys[n % keys.length]!;
      // degrees 0..6 across one octave above the tonic, walking by step or small leap, ending 1 after 2 or 7
      const bars = 4;
      let deg = [0, 2, 4][Math.floor(rnd() * 3)]!;
      const degs: number[] = [deg];
      for (let i = 1; i < bars * 4 - 2; i++) {
        deg = Math.max(0, Math.min(5, deg + [-2, -1, -1, 1, 1, 2][Math.floor(rnd() * 6)]!));
        degs.push(deg);
      }
      const penult = rnd() < 0.5 ? 1 : 6;
      degs.push(penult, penult === 6 ? 7 : 0);
      const LETTERS = 'CDEFGAB';
      const startIdx = LETTERS.indexOf(k.scale[0]![0]!);
      const name = (d: number) => {
        const idx = startIdx + d;
        return `${LETTERS[idx % 7]}${k.scale[d % 7]!.slice(1)}${k.tonicOct + Math.floor(idx / 7)}`;
      };
      const bar = (i: number) => `m${i + 1}\nS: ${degs.slice(i * 4, i * 4 + 4).map((d) => `${name(d)}q`).join(' ')}`;
      const melody = [0, 1, 2, 3].map(bar).join('\n');
      let sc: Score;
      try {
        sc = applyCommand(withMelody(melody, bars, { fifths: k.fifths, mode: k.mode }), { type: 'setStyle', style: 'chorale' });
      } catch {
        continue;
      }
      total++;
      try {
        const { errors } = check(sc, bars);
        if (errors.length > 0) failures.push(`${k.label} #${n}: ${errors.map((e) => e.message).join(' | ')}`);
      } catch (e) {
        failures.push(`${k.label} #${n}: ${(e as Error).message}`);
      }
    }
    expect(total).toBeGreaterThan(40);
    expect(failures).toEqual([]);
  });
});

describe('forced chords', () => {
  const phrase = (chords: string[], key: { fifths: number; mode: 'major' | 'minor' }, melody: string) => {
    const s = applyCommand(withMelody(melody, 2, key), { type: 'setStyle', style: 'chorale' });
    const h = harmonise(s, { melody: ALL[0]!, targets: TARGETS, fromMeasure: 0, toMeasure: 1, forceChords: chords });
    if ('error' in h) throw new Error(h.error);
    return h;
  };

  it('uses the chords asked for, so two versions of a phrase differ only in harmony', () => {
    const m = 'm1\nS: E5h F5h\nm2\nS: D5h C5h';
    const authentic = phrase(['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I'], { fifths: 0, mode: 'major' }, m);
    const deceptive = phrase(['I', 'I', 'IV', 'IV', 'V', 'V', 'vi', 'vi'], { fifths: 0, mode: 'major' }, m);
    expect(authentic.chords.at(-1)!.roman).toBe('I');
    expect(deceptive.chords.at(-1)!.roman).toBe('vi');
  });

  it('writes a Picardy third: a major tonic chord at the end of a minor phrase', () => {
    const m = 'm1\nS: C5h D5h\nm2\nS: B4h A4h';
    const h = phrase(['i', 'i', 'iv', 'iv', 'V', 'V', 'I', 'I'], { fifths: 0, mode: 'minor' }, m);
    expect(h.notation).toMatch(/C#/); // the major third above A
    expect(h.chords.at(-1)!.roman).toBe('I');
  });
});
