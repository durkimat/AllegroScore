import { DEFAULT_REGISTRY, analyse, applyCommand, applyNotation, checkRules, createScore, createSequentialIds, eventTicks, parseNotation, textToKey } from '@allegroscore/core';
import type { RuleSet, Score } from '@allegroscore/core';
import type { Example, Technique } from './schema';

/**
 * Turns a library example into a one-bar score and checks it with the real engine: it must apply cleanly, "good" examples must pass the technique's
 * own checks, "bad" ones must break one, and anything listed in `detects` must be recognised by the analysis. Used by the library tests and by the
 * ingest step that decides whether a drafted entry may join the library.
 */
export function scoreFor(notation: string, key?: string): { score: Score; error?: string } {
  const labels = [...new Set([...notation.matchAll(/^([A-Za-z][A-Za-z0-9]*)(?:\.\d)?:/gm)].map((m) => m[1]!))];
  const names: Record<string, string> = { S: 'Soprano', A: 'Alto', T: 'Tenor', B: 'Bass' };
  const doc = parseNotation(`#allegro 0.2\nm1\n${notation}`).doc;
  const ticks = Math.max(0, ...doc.measures.flatMap((m) => m.voices.map((v) => v.events.reduce((sum, e) => sum + eventTicks(e as never), 0))));
  let s = createScore({
    parts: labels.map((id) => ({ id, name: names[id] ?? id, clefs: [id === 'B' ? 'bass' : id === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })),
    measures: 1,
  }, createSequentialIds());
  if (ticks > 0 && ticks !== 3840) s = applyCommand(s, { type: 'setTime', measureId: s.measures[0]!.id, time: { beats: ticks / 960, beatType: 4 } });
  if (key) {
    const [tonic, mode] = key.split(' ');
    const k = tonic && mode ? textToKey(tonic, mode) : undefined;
    if (!k) return { score: s, error: `unknown key '${key}' (write it like "A minor" or "G major")` };
    s = applyCommand(s, { type: 'setKey', measureId: s.measures[0]!.id, key: k });
  }
  const r = applyNotation(s, `#allegro 0.2\nm1\n${notation}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 0, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  if (r.errors.length > 0) return { score: s, error: r.errors.join('; ') };
  return { score: applyCommand(s, { type: 'batch', commands: r.commands }) };
}

/** The technique's own checks as a rule set (each rule at the severity its entry names). */
export function ownChecks(t: Technique): RuleSet {
  return {
    id: t.id, name: t.name,
    rules: t.constraints.map((c) => ({ rule: c.rule, severity: c.severity ?? 'warning', params: { ...Object.fromEntries(DEFAULT_REGISTRY.get(c.rule).meta.params.map((p) => [p.key, p.default])), ...(c.params ?? {}) } })),
  };
}

/** What the analysis engine finds in a score, as `cadence:authentic`, `nct:suspension`, `chord:V7` strings. */
export function features(score: Score): Set<string> {
  const a = analyse(score, { fromMeasure: 0, toMeasure: 0 });
  const out = new Set<string>();
  for (const c of a.cadences) out.add(`cadence:${c.kind.split(' ')[0]}`);
  for (const n of a.nonChordTones) out.add(`nct:${n.kind}`);
  for (const h of a.harmony) if (h.roman) out.add(`chord:${h.roman}`);
  return out;
}

/** Every problem with an example, as prompt-ready lines (empty = the example is sound). */
export function checkExample(t: Technique, x: Example): string[] {
  const { score, error } = scoreFor(x.notation, x.key);
  if (error) return [`example "${x.title}": ${error}`];
  const out: string[] = [];
  const problems = checkRules(score, ownChecks(t), { fromMeasure: 0, toMeasure: 0 });
  if ((x.kind === 'good' || x.kind === 'after') && problems.some((p) => p.severity === 'error')) {
    out.push(`example "${x.title}" is marked ${x.kind} but breaks the technique's own rules: ${problems.filter((p) => p.severity === 'error').map((p) => p.message).join(' | ')}`);
  }
  if (x.kind === 'bad' && problems.length === 0 && t.constraints.length > 0) {
    out.push(`example "${x.title}" is marked bad but breaks none of the technique's checks (${t.constraints.map((c) => c.rule).join(', ')}); make the fault clearer or choose checks it does break`);
  }
  if (x.detects?.length) {
    const found = features(score);
    for (const want of x.detects) if (!found.has(want)) out.push(`example "${x.title}" should be recognised as ${want}, but the analysis found: ${[...found].join(', ') || 'nothing'}`);
  }
  return out;
}
