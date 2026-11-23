import { describe, expect, it } from 'vitest';
import { DEFAULT_REGISTRY, analyse, applyCommand, applyNotation, checkRules, createScore, createSequentialIds, eventTicks, parseNotation } from '@allegroscore/core';
import type { RuleSet, Score } from '@allegroscore/core';
import { LIBRARY } from './library';
import type { Example, Technique } from './schema';

/** A one-bar score holding an example's lines. Voices called S, A, T, B become choir parts; any other label becomes a part of its own. */
function scoreFor(notation: string): { score: Score; error?: string } {
  const labels = [...new Set([...notation.matchAll(/^([A-Za-z][A-Za-z0-9]*)(?:\.\d)?:/gm)].map((m) => m[1]!))];
  const names: Record<string, string> = { S: 'Soprano', A: 'Alto', T: 'Tenor', B: 'Bass' };
  // An example is one stretch of music: give it one bar as long as it needs to be.
  const doc = parseNotation(`#allegro 0.2\nm1\n${notation}`).doc;
  const ticks = Math.max(0, ...doc.measures.flatMap((m) => m.voices.map((v) => v.events.reduce((sum, e) => sum + eventTicks(e as never), 0))));
  const s0 = createScore({
    parts: labels.map((id) => ({ id, name: names[id] ?? id, clefs: [id === 'B' ? 'bass' : id === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })),
    measures: 1,
  }, createSequentialIds());
  const s = ticks > 0 && ticks !== 3840 ? applyCommand(s0, { type: 'setTime', measureId: s0.measures[0]!.id, time: { beats: ticks / 960, beatType: 4 } }) : s0;
  const r = applyNotation(s, `#allegro 0.2\nm1\n${notation}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 0, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  if (r.errors.length > 0) return { score: s, error: r.errors.join('; ') };
  return { score: applyCommand(s, { type: 'batch', commands: r.commands }) };
}

/** The technique's own checks as a rule set (each rule at the severity its entry names). */
function ownChecks(t: Technique): RuleSet {
  return {
    id: t.id, name: t.name,
    rules: t.constraints.map((c) => ({ rule: c.rule, severity: c.severity ?? 'warning', params: { ...Object.fromEntries(DEFAULT_REGISTRY.get(c.rule).meta.params.map((p) => [p.key, p.default])), ...(c.params ?? {}) } })),
  };
}

/** What the analysis engine finds in a score, as `cadence:authentic`, `nct:suspension`, `chord:V7` strings. */
function features(score: Score): Set<string> {
  const a = analyse(score, { fromMeasure: 0, toMeasure: 0 });
  const out = new Set<string>();
  for (const c of a.cadences) out.add(`cadence:${c.kind.split(' ')[0]}`);
  for (const n of a.nonChordTones) out.add(`nct:${n.kind}`);
  for (const h of a.harmony) if (h.roman) out.add(`chord:${h.roman}`);
  return out;
}

const examples = LIBRARY.flatMap((t) => t.examples.map((x, i) => ({ t, x, label: `${t.id} #${i + 1} (${x.kind}: ${x.title})` })));

describe('every library example is executable', () => {
  it.each(examples.map((e) => [e.label, e] as const))('%s applies cleanly', (_label, { x }) => {
    const r = scoreFor(x.notation);
    expect(r.error).toBeUndefined();
  });

  it.each(examples.filter((e) => e.x.kind === 'good' || e.x.kind === 'after').map((e) => [e.label, e] as const))('%s passes the technique\'s own checks', (_label, { t, x }) => {
    const { score, error } = scoreFor(x.notation);
    expect(error).toBeUndefined();
    const problems = checkRules(score, ownChecks(t), { fromMeasure: 0, toMeasure: 0 }).filter((p) => p.severity === 'error').map((p) => p.message);
    expect(problems).toEqual([]);
  });

  it.each(examples.filter((e) => e.x.kind === 'bad').map((e) => [e.label, e] as const))('%s breaks at least one of the technique\'s checks', (_label, { t, x }) => {
    const { score, error } = scoreFor(x.notation);
    expect(error).toBeUndefined();
    const problems = checkRules(score, ownChecks(t), { fromMeasure: 0, toMeasure: 0 });
    expect(problems.length).toBeGreaterThan(0);
  });

  it.each(examples.filter((e) => (e.x as Example).detects?.length).map((e) => [e.label, e] as const))('%s is recognised by the analysis engine', (_label, { x }) => {
    const { score } = scoreFor(x.notation);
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
