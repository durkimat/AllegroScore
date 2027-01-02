import { describe, expect, it } from 'vitest';
import { applyCommand } from '../commands';
import { createSequentialIds } from '../ids';
import { applyNotation } from '../notation';
import { createScoreFromTemplate } from '../presets';
import { checkScoreRules } from './segments';
import { DEFAULT_RULE_SETTINGS, resolveRules } from './resolve';
import type { RuleSettings } from './resolve';
import { DEFAULT_REGISTRY } from './registry';

/** A piano score of 4/4 bars at the given tempo, from each bar's right-hand and left-hand notation. */
function piano(bars: [string, string][], tempo = 100) {
  const empty = createScoreFromTemplate('piano', { title: 'T', bars: bars.length, key: { fifths: 0, mode: 'major' } }, createSequentialIds(1));
  const id = empty.parts[0]!.id;
  const text = ['#allegro 0.2', ...bars.flatMap(([r, l], i) => [`m${i + 1}`, `${id}@1: ${r}`, `${id}@2: ${l}`])].join('\n');
  const result = applyNotation(empty, text, { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: bars.length - 1, staves: [{ part: id, staff: 0 }, { part: id, staff: 1 }] } });
  expect(result.errors).toEqual([]);
  const score = result.commands.reduce((sc, c) => applyCommand(sc, c), empty);
  return { ...score, measures: score.measures.map((m, i) => (i === 0 ? { ...m, tempo: { bpm: tempo, beatUnit: 'quarter' as const } } : m)) };
}
const found = (score: ReturnType<typeof piano>, settings: RuleSettings = DEFAULT_RULE_SETTINGS) =>
  checkScoreRules(score, { fromMeasure: 0, toMeasure: score.measures.length - 1 }, settings).problems.filter((p) => p.code.startsWith('piano-')).map((p) => `${p.code}:${p.severity}`);

describe('piano playability', () => {
  it('accepts octaves, including a line of them in the bass', () => {
    expect(found(piano([['[C4 E4 G4 C5]w', '[C2 C3]e [D2 D3]e [E2 E3]e [F2 F3]e [G2 G3]e [F2 F3]e [E2 E3]e [D2 D3]e']], 140))).toEqual([]);
  });
  it('notes a tenth and warns beyond it', () => {
    expect(found(piano([['[C4 E5]w', 'C3w']]))).toEqual(['piano-hand-stretch:info']);
    expect(found(piano([['[C4 A5]w', 'C3w']]))).toEqual(['piano-hand-stretch:error']);
  });
  it('rolled chords are judged more leniently', () => {
    expect(found(piano([['!arp [C4 E5]w', 'C3w']]))).toEqual([]);
  });
  it('counts a note still held', () => {
    expect(found(piano([['A5h C4h', 'C3w']]))).toEqual([]);
    expect(found(piano([['[C4 E4]w', 'C2q C3q C2h']]))).toEqual([]);
  });
  it('a larger reach can be set', () => {
    const score = piano([['[C4 E5]w', 'C3w']]);
    expect(found(score, { ...DEFAULT_RULE_SETTINGS, params: { 'piano-hand-stretch': { comfortable: 16, maximum: 20 } } })).toEqual([]);
  });
  it('notes five notes in a hand and refuses six', () => {
    expect(found(piano([['[C4 D4 E4 F4 G4]w', 'C3w']]))).toEqual(['piano-notes-per-hand:info']);
    expect(found(piano([['[C4 D4 E4 F4 G4 A4]w', 'C3w']]))).toEqual(['piano-notes-per-hand:error']);
  });
  it('flags a long very fast run, not a short one or the same notes slower', () => {
    const run = 'C4t D4t E4t F4t G4t F4t E4t D4t';
    const bar: [string, string] = [[run, run, run, run].join(' '), 'C3w'];
    expect(found(piano([bar], 84))).toEqual(['piano-fast-run:warning']);
    expect(found(piano([bar], 60))).toEqual([]);
    expect(found(piano([[`${run} Rq Rh`, 'C3w']], 84))).toEqual([]);
  });
  it('flags a long jump with no time, not the same jump slowly or octaves alternating', () => {
    const bar: [string, string] = ['Rw', 'C2s C4s C2s C3s C2s C3s Re Rq Rq'];
    expect(found(piano([bar], 100))).toEqual(['piano-hand-jump:warning', 'piano-hand-jump:warning']);
    expect(found(piano([bar], 40))).toEqual([]);
  });
  it('flags a long run of very fast repeated notes', () => {
    const run = Array(16).fill('G4s').join(' ');
    expect(found(piano([[run, 'C3w']], 144))).toEqual(['piano-repeated-notes:warning']);
    expect(found(piano([[run, 'C3w']], 80))).toEqual([]);
  });
  it('flags both hands on one key, and mentions crossing', () => {
    expect(found(piano([['C4w', 'C4w']]))).toEqual(['piano-hand-collision:warning']);
    expect(found(piano([['C4w', 'E4w']]))).toEqual(['piano-hand-collision:info']);
  });
  it('is active by default in every style, and left out of scores with no keyboard', () => {
    for (const style of ['common-practice', 'jazz', 'free', 'renaissance']) {
      expect(resolveRules(DEFAULT_REGISTRY, style).ruleSet.rules.filter((r) => r.rule.startsWith('piano-'))).toHaveLength(6);
    }
    const choir = createScoreFromTemplate('satb', { title: 'T', bars: 1, key: { fifths: 0, mode: 'major' } }, createSequentialIds(1));
    const check = checkScoreRules(choir, { fromMeasure: 0, toMeasure: 0 }, DEFAULT_RULE_SETTINGS);
    expect(check.segments[0]!.resolved.status.some((s) => s.id.startsWith('piano-'))).toBe(false);
  });
});
