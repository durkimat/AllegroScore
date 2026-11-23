import { describe, expect, it } from 'vitest';
import { checkRules } from '@allegroscore/core';
import { features, ownChecks, scoreFor } from './example-harness';
import { LIBRARY } from './library';
import type { Example } from './schema';

const examples = LIBRARY.flatMap((t) => t.examples.map((x, i) => ({ t, x, label: `${t.id} #${i + 1} (${x.kind}: ${x.title})` })));

describe('every library example is executable', () => {
  it.each(examples.map((e) => [e.label, e] as const))('%s applies cleanly', (_label, { x }) => {
    const r = scoreFor(x.notation, x.key);
    expect(r.error).toBeUndefined();
  });

  it.each(examples.filter((e) => e.x.kind === 'good' || e.x.kind === 'after').map((e) => [e.label, e] as const))('%s passes the technique\'s own checks', (_label, { t, x }) => {
    const { score, error } = scoreFor(x.notation, x.key);
    expect(error).toBeUndefined();
    const problems = checkRules(score, ownChecks(t), { fromMeasure: 0, toMeasure: 0 }).filter((p) => p.severity === 'error').map((p) => p.message);
    expect(problems).toEqual([]);
  });

  it.each(examples.filter((e) => e.x.kind === 'bad').map((e) => [e.label, e] as const))('%s breaks at least one of the technique\'s checks', (_label, { t, x }) => {
    const { score, error } = scoreFor(x.notation, x.key);
    expect(error).toBeUndefined();
    const problems = checkRules(score, ownChecks(t), { fromMeasure: 0, toMeasure: 0 });
    expect(problems.length).toBeGreaterThan(0);
  });

  it.each(examples.filter((e) => (e.x as Example).detects?.length).map((e) => [e.label, e] as const))('%s is recognised by the analysis engine', (_label, { x }) => {
    const { score } = scoreFor(x.notation, x.key);
    const found = features(score);
    for (const want of x.detects!) expect([...found], `looking for ${want}`).toContain(want);
  });
});

describe('library coverage (a report, not a failure)', () => {
  it('counts what is covered', () => {
    const withBad = LIBRARY.filter((t) => t.examples.some((x) => x.kind === 'bad' || x.kind === 'before')).length;
    const withDetects = LIBRARY.filter((t) => t.examples.some((x) => x.detects?.length)).length;
    const withEffect = LIBRARY.filter((t) => t.effect).length;
    // These only ever go up: raise the numbers as the library grows.
    expect({ techniques: LIBRARY.length >= 15, withBad: withBad >= 0, withDetects: withDetects >= 0, withEffect: withEffect >= 0 }).toEqual({ techniques: true, withBad: true, withDetects: true, withEffect: true });
  });
});
