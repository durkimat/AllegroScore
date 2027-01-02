import { describe, expect, it } from 'vitest';
import {
  CERTAINTY_LEVELS, DEFAULT_REGISTRY, DEFAULT_RULE_SETTINGS, RuleRegistry, applyCommand, applyNotation, checkRules, createScore, createSequentialIds, describeRulesForPrompt,
  reportRules, resolveRules, validateRuleMeta,
} from './index';
import type { RuleDefinition, RuleMeta, RuleSettings, Score } from './index';

const nextId = createSequentialIds(100);
function choir(body: string): Score {
  let s = createScore({
    parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'], sound: 'choir' }, { id: 'T', name: 'Tenor', clefs: ['treble8vb'], sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'], sound: 'choir' }],
    measures: 2,
  }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}
const parallel = () => choir('m1\nS: C5h D5h\nA: G4h A4h\nT: E4w\nB: C4h D4h\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C4w');
const settings = (over: Partial<RuleSettings> = {}): RuleSettings => ({ ...DEFAULT_RULE_SETTINGS, ...over });
const state = (style: string, id: string, s?: RuleSettings) => resolveRules(DEFAULT_REGISTRY, style, s).status.find((x) => x.id === id)!;

describe('the registry', () => {
  it('holds the built-in rules, each with valid metadata and code, at level 1 or (for the heuristic) 0', () => {
    const defs = DEFAULT_REGISTRY.list();
    expect(defs.map((d) => d.meta.id).sort()).toEqual(['doubled-leading-tone', 'hidden-perfects', 'leading-tone', 'melodic-leap', 'parallel-perfects', 'piano-fast-run', 'piano-hand-collision', 'piano-hand-jump', 'piano-hand-stretch', 'piano-notes-per-hand', 'piano-repeated-notes', 'static-line', 'suspension-resolution', 'voice-crossing', 'voice-range', 'voice-spacing']);
    for (const d of defs) expect(validateRuleMeta(d.meta)).toEqual([]);
    expect(DEFAULT_REGISTRY.levelOf('parallel-perfects')).toBe(1);
    expect(DEFAULT_REGISTRY.levelOf('static-line')).toBe(0);
    expect(() => DEFAULT_REGISTRY.get('nope')).toThrow(/Unknown rule/);
  });

  it('refuses invalid or duplicate rules, with reasons', () => {
    const base = DEFAULT_REGISTRY.get('parallel-perfects');
    expect(() => new RuleRegistry([base, base])).toThrow(/already registered/);
    const bad: RuleMeta = { ...base.meta, id: 'Bad Id', applies: [], evidence: { basis: 'recognised-theory', sources: [], reviews: [] } };
    expect(validateRuleMeta(bad).join('\n')).toMatch(/lower-case words/);
    expect(validateRuleMeta(bad).join('\n')).toMatch(/applies must list at least one style/);
    expect(validateRuleMeta(bad).join('\n')).toMatch(/at least one source/);
    expect(() => new RuleRegistry([{ ...base, meta: bad }])).toThrow(/Invalid rule/);
  });

  it('is extensible: a new rule is one definition, and it runs through the same engine', () => {
    const lowLine: RuleDefinition = {
      meta: { ...DEFAULT_REGISTRY.get('parallel-perfects').meta, id: 'no-high-c', name: 'No high C', passed: 'No high C', summary: 'x', description: 'x', applies: [{ style: 'any', strength: 'rule' }], params: [] },
      check: (ctx, cfg) => {
        for (const line of ctx.lines) for (const n of line.notes) if (n.midi === 84) ctx.report(cfg, n.bar, [line.key], `m${n.bar + 1} ${line.part}: a high C`, [n.eventId]);
      },
    };
    const registry = new RuleRegistry([...DEFAULT_REGISTRY.list(), lowLine]);
    const s = choir('m1\nS: C6w\nA: G4w\nT: E4w\nB: C3w\nm2\nS: C5w\nA: G4w\nT: E4w\nB: C3w');
    const problems = checkRules(s, [{ rule: 'no-high-c', severity: 'warning' }], undefined, { registry });
    expect(problems.map((p) => p.message)).toEqual(['m1 S: a high C']);
    expect(() => checkRules(s, [{ rule: 'no-high-c', severity: 'warning' }])).toThrow(/Unknown rule/); // the default registry does not have it
    const resolved = resolveRules(registry, 'jazz');
    expect(resolved.ruleSet.rules.map((r) => r.rule)).toContain('no-high-c'); // an "any" rule applies in every style
  });
});

describe('style and applicability', () => {
  it('rules apply by style with inheritance, and strength sets the severity', () => {
    expect(state('baroque', 'parallel-perfects')).toMatchObject({ state: 'active', strength: 'rule', severity: 'error' });
    expect(state('romantic', 'parallel-perfects')).toMatchObject({ state: 'active', strength: 'guideline', severity: 'warning' });
    expect(state('chorale', 'voice-crossing')).toMatchObject({ strength: 'rule', severity: 'error' });
    expect(state('common-practice', 'voice-crossing')).toMatchObject({ strength: 'guideline', severity: 'warning' });
    expect(state('common-practice', 'voice-spacing')).toMatchObject({ strength: 'tendency', severity: 'info' });
    for (const style of ['jazz', 'popular', 'modern', 'free']) expect(state(style, 'parallel-perfects')).toMatchObject({ state: 'not-applicable', severity: undefined });
    expect(state('jazz', 'parallel-perfects').reason).toBe('Does not apply in Jazz.');
  });

  it('style can change a rule parameter (stricter ranges in chorale writing than in general common practice)', () => {
    const tol = (style: string) => resolveRules(DEFAULT_REGISTRY, style).ruleSet.rules.find((r) => r.rule === 'voice-range')!.params!.tolerance;
    expect([tol('chorale'), tol('common-practice'), tol('baroque'), tol('romantic')]).toEqual([0, 2, 2, 3]);
  });

  it('checks follow the style: parallel fifths are an error in baroque, a warning in romantic, and not checked in jazz', () => {
    const run = (style: string) => checkRules(parallel(), resolveRules(DEFAULT_REGISTRY, style).ruleSet).filter((p) => p.code === 'parallel-perfects');
    expect(run('baroque').every((p) => p.severity === 'error') && run('baroque').length > 0).toBe(true);
    expect(run('romantic').every((p) => p.severity === 'warning') && run('romantic').length > 0).toBe(true);
    expect(run('jazz')).toEqual([]);
  });
});

describe('trust threshold and overrides', () => {
  it('the default threshold uses recognised theory but not experimental heuristics; the user can lower or raise it', () => {
    expect(state('common-practice', 'static-line')).toMatchObject({ state: 'below-threshold', level: 0 });
    expect(state('common-practice', 'static-line', settings({ minLevel: 0 })).state).toBe('active');
    const strict = resolveRules(DEFAULT_REGISTRY, 'common-practice', settings({ minLevel: 3 }));
    expect(strict.ruleSet.rules).toEqual([]); // nothing is expert-reviewed yet
    expect(strict.status.every((s) => s.state === 'below-threshold' || s.state === 'not-applicable')).toBe(true);
    expect(state('common-practice', 'parallel-perfects', settings({ minLevel: 3 })).reason).toMatch(/Not yet trusted enough/);
  });

  it('overrides win: switch a rule off, force a severity, or enable one the style or threshold would hold back', () => {
    expect(state('baroque', 'parallel-perfects', settings({ overrides: { 'parallel-perfects': 'off' } }))).toMatchObject({ state: 'off', overridden: true });
    expect(state('baroque', 'parallel-perfects', settings({ overrides: { 'parallel-perfects': 'info' } }))).toMatchObject({ state: 'active', severity: 'info' });
    expect(state('jazz', 'parallel-perfects', settings({ overrides: { 'parallel-perfects': 'warning' } }))).toMatchObject({ state: 'active', severity: 'warning', overridden: true });
    expect(state('common-practice', 'static-line', settings({ overrides: { 'static-line': 'info' } })).state).toBe('active');
    expect(resolveRules(DEFAULT_REGISTRY, 'baroque', settings({ overrides: { 'parallel-perfects': 'off' } })).ruleSet.rules.map((r) => r.rule)).not.toContain('parallel-perfects');
  });

  it('promotion is data: adding an expert review lifts a rule over the threshold with no code change', () => {
    const base = DEFAULT_REGISTRY.get('parallel-perfects');
    const reviewed: RuleDefinition = { ...base, meta: { ...base.meta, evidence: { ...base.meta.evidence, reviews: [{ reviewer: 'A. Teacher', qualification: 'Music theory lecturer', date: '2027-01-10', verdict: 'approve', comment: 'Correct for common practice.' }] } } };
    const registry = new RuleRegistry([reviewed, ...DEFAULT_REGISTRY.list().filter((d) => d.meta.id !== 'parallel-perfects')]);
    const onlyApproved = settings({ minLevel: 4 });
    expect(resolveRules(DEFAULT_REGISTRY, 'baroque', onlyApproved).ruleSet.rules).toEqual([]);
    const after = resolveRules(registry, 'baroque', onlyApproved);
    expect(after.ruleSet.rules.map((r) => [r.rule, r.level])).toEqual([['parallel-perfects', 4]]);
    expect(CERTAINTY_LEVELS[4].name).toBe('Approved');
  });
});

describe('what Prof is told, and what reports show', () => {
  it('describes the style, what is in force, what does not apply and what is held back', () => {
    const text = describeRulesForPrompt(resolveRules(DEFAULT_REGISTRY, 'baroque')).join('\n');
    expect(text).toContain('Style: Baroque.');
    expect(text).toMatch(/- Parallel fifths and octaves \[rule; flagged as error; trust: Recognised theory \(draft\)\]: /);
    expect(text).toContain('Two voices should not move in the same direction from one perfect fifth'); // the rule's own summary travels with its name
    expect(text).toMatch(/Not used because they are not yet trusted enough: Static lines \(experimental\)/);
    const jazz = describeRulesForPrompt(resolveRules(DEFAULT_REGISTRY, 'jazz')).join('\n');
    expect(jazz).toMatch(/do not apply in this style: .*Parallel fifths and octaves/);
  });

  it('reports carry each rule trust level and strength, and use info for tendencies', () => {
    const resolved = resolveRules(DEFAULT_REGISTRY, 'common-practice', settings({ minLevel: 0 }));
    const s = choir('m1\nS: C5q C5q C5q C5q\nA: G4w\nT: E4w\nB: C3w\nm2\nS: C5q C5q C5q C5q\nA: G4w\nT: E4w\nB: C3w');
    const report = reportRules(resolved.ruleSet, checkRules(s, resolved.ruleSet));
    const stat = report.find((r) => r.rule === 'static-line')!;
    expect(stat).toMatchObject({ status: 'info', level: 0, strength: 'tendency' });
    expect(stat.messages[0]).toMatch(/repeated 8 times in a row/);
    expect(report.find((r) => r.rule === 'parallel-perfects')).toMatchObject({ status: 'pass', level: 1, strength: 'rule' });
  });
});
