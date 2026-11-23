import { describe, expect, it } from 'vitest';
import { QUESTIONS, buildSession, canonical, controlScore, listeningControls, listeningPairs, sessionCounts, stimulusScore, summarise } from './listening';
import type { SessionResult, TrialResult } from './listening';
import { LIBRARY } from './library';
import { DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS, applyCommand, checkRules, resolveRules } from '@allegroscore/core';

describe('listening stimuli', () => {
  it('every stimulus builds into a playable score with the bars it says', () => {
    for (const p of listeningPairs()) for (const s of [p.a, p.b]) expect(stimulusScore(s).measures.length, s.id).toBe(s.bars);
    for (const c of listeningControls()) for (const s of [c.a, c.b]) expect(stimulusScore(s).measures.length, s.id).toBe(s.bars);
  });

  it('stimuli obey the chorale rules (so listeners hear the technique, not a mistake), except where the suspension is the point', () => {
    const rules = resolveRules(DEFAULT_REGISTRY, 'chorale', DEFAULT_RULE_SETTINGS).ruleSet;
    for (const p of listeningPairs()) for (const x of [p.a, p.b]) {
      const sc = applyCommand(stimulusScore(x), { type: 'setStyle', style: 'chorale' });
      const errors = checkRules(sc, rules).filter((e) => e.severity === 'error').map((e) => e.message);
      expect(errors, x.id).toEqual([]);
    }
  });

  it('the two versions of a pair differ', () => {
    for (const p of listeningPairs()) expect(p.a.notation, p.id).not.toBe(p.b.notation);
  });

  it('technique ids point at real library entries', () => {
    const ids = new Set(LIBRARY.map((t) => t.id));
    for (const p of listeningPairs()) for (const id of p.techniques) expect(ids.has(id), `${p.id}: ${id}`).toBe(true);
  });

  it('every question has choices or a scale, and the same questions are used for every pair', () => {
    for (const q of QUESTIONS) expect(q.type === 'choice' ? (q.options ?? []).length >= 2 : q.scale !== undefined, q.id).toBe(true);
    for (const p of listeningPairs()) for (const c of p.claims) expect(QUESTIONS.some((q) => q.id === c.question)).toBe(true);
  });
});

describe('sessions and controls', () => {
  it('a session is repeatable from its seed, mixes controls in, and never starts or ends on a control', () => {
    const a = buildSession(7);
    expect(buildSession(7)).toEqual(a);
    expect(buildSession(8)).not.toEqual(a);
    expect(a.trials.filter((t) => t.kind === 'control')).toHaveLength(2);
    expect(a.trials[0]!.kind).toBe('pair');
    expect(a.trials.at(-1)!.kind).toBe('pair');
  });

  const control = (id: string, answer: string): TrialResult => ({ kind: 'control', id, flipped: false, answers: { answer } });
  const result = (trials: TrialResult[]): SessionResult => ({ session: 's', participant: 'p', at: '2026-01-01', trials });

  it('a session counts only when every control is right', () => {
    expect(controlScore(result([control('control-loud', 'B'), control('control-same', 'yes')]))).toEqual({ passed: 2, asked: 2 });
    expect(sessionCounts(result([control('control-loud', 'B'), control('control-same', 'no')]))).toBe(false);
    expect(sessionCounts(result([]))).toBe(false);
  });

  it('answers are put back in the pair terms when the versions were flipped', () => {
    const t: TrialResult = { kind: 'pair', id: 'x', flipped: true, answers: { tense: 'A', finished: 'same', mood: 'sad' } };
    expect(canonical(t)).toEqual({ tense: 'B', finished: 'same', mood: 'sad' });
  });
});

describe('summaries', () => {
  const pass = (pairTrials: TrialResult[]): SessionResult => ({ session: 's', participant: 'p', at: 'x', trials: [{ kind: 'control', id: 'control-loud', flipped: false, answers: { answer: 'B' } }, ...pairTrials] });
  const seventh = (tense: string, flipped = false): TrialResult => ({ kind: 'pair', id: 'triad-seventh', flipped, answers: { tense, finished: 'same', preference: 'same', mood: 'tense', intensity: 4 } });

  it('checks a prediction against the answers, ignoring sessions that failed controls', () => {
    const good = Array.from({ length: 6 }, () => pass([seventh('B')]));
    const failed: SessionResult = { session: 'f', participant: 'f', at: 'x', trials: [{ kind: 'control', id: 'control-loud', flipped: false, answers: { answer: 'A' } }, seventh('A')] };
    const s = summarise([...good, failed]).find((x) => x.pair === 'triad-seventh')!;
    expect(s.responses).toBe(6);
    expect(s.counts.tense).toEqual({ A: 0, B: 6, same: 0 });
    expect(s.claims.find((c) => c.question === 'tense')!.verdict).toBe('supports');
    expect(s.intensityMean).toBe(4);
  });

  it('says contradicts when listeners disagree and inconclusive when there are too few', () => {
    const against = Array.from({ length: 6 }, () => pass([seventh('A')]));
    expect(summarise(against).find((x) => x.pair === 'triad-seventh')!.claims[0]!.verdict).toBe('contradicts');
    expect(summarise([pass([seventh('B')])]).find((x) => x.pair === 'triad-seventh')!.claims[0]!.verdict).toBe('inconclusive');
  });

  it('flipped versions are counted the right way round', () => {
    const rs = Array.from({ length: 6 }, () => pass([seventh('A', true)])); // heard B as A
    expect(summarise(rs).find((x) => x.pair === 'triad-seventh')!.counts.tense.B).toBe(6);
  });
});
