import type { CertaintyLevel, Strength } from '../knowledge';
import type { Score } from '../model';
import type { Problem } from '../validate';
import { createContext } from './context';
import { DEFAULT_REGISTRY } from './registry';
import type { RuleRegistry } from './registry';
import type { ParamValue, RuleConfig, RuleId, RuleRange, RuleSet } from './types';

/** Fixed presets, kept for convenience and tests. Real use goes through `resolveRules`, which picks rules by style and trust. */
export const RULE_SETS: Record<string, RuleSet> = {
  'chorale-strict': {
    id: 'chorale-strict',
    name: 'Chorale (strict)',
    rules: [
      { rule: 'parallel-perfects', severity: 'error' },
      { rule: 'hidden-perfects', severity: 'warning' },
      { rule: 'voice-range', severity: 'warning', params: { tolerance: 0 } },
      { rule: 'melodic-leap', severity: 'warning', params: { maxLeap: 12, warnTritone: true, warnSevenths: true } },
      { rule: 'voice-spacing', severity: 'warning', params: { maxGap: 12 } },
      { rule: 'voice-crossing', severity: 'error' },
    ],
  },
  'chorale-lenient': {
    id: 'chorale-lenient',
    name: 'Choral writing (lenient)',
    rules: [
      { rule: 'parallel-perfects', severity: 'warning' },
      { rule: 'voice-range', severity: 'warning', params: { tolerance: 2 } },
      { rule: 'melodic-leap', severity: 'warning', params: { maxLeap: 12, warnTritone: true, warnSevenths: false } },
      { rule: 'voice-crossing', severity: 'warning' },
    ],
  },
  free: { id: 'free', name: 'No voice-leading rules', rules: [] },
};

/** Names for the built-in rules, kept for older callers; the registry is the source. */
export const RULE_LABELS: Record<RuleId, { name: string; passed: string }> = Object.fromEntries(DEFAULT_REGISTRY.list().map((d) => [d.meta.id, { name: d.meta.name, passed: d.meta.passed }]));

export interface CheckOptions {
  /** Use a registry with extra rules. Default: the built-in rules. */
  registry?: RuleRegistry;
}

/**
 * Runs rules over a score. Looks at motion between lines from one bar before `range.fromMeasure` to `range.toMeasure`, and reports
 * only problems whose second note falls inside the range and that involve one of `range.staves` (default: everything).
 */
export function checkRules(score: Score, ruleSet: RuleSet | RuleConfig[], range?: RuleRange, options: CheckOptions = {}): Problem[] {
  const registry = options.registry ?? DEFAULT_REGISTRY;
  const configs = Array.isArray(ruleSet) ? ruleSet : ruleSet.rules;
  if (configs.length === 0) return [];
  const problems: Problem[] = [];
  const ctx = createContext(score, range, problems);
  for (const cfg of configs) {
    const def = registry.get(cfg.rule);
    const defaults: Record<string, ParamValue> = Object.fromEntries(def.meta.params.map((p) => [p.key, p.default]));
    def.check(ctx, { ...cfg, params: { ...defaults, ...(cfg.params ?? {}) } });
  }
  // Stable order: by bar, then message.
  return problems.sort((a, b) => a.measureNumber - b.measureNumber || a.message.localeCompare(b.message));
}

/** One line per rule in the set saying whether it passed or what it found, for showing next to a proposal. */
export interface RuleReport {
  rule: RuleId;
  label: string;
  status: 'pass' | 'info' | 'warning' | 'error';
  messages: string[];
  /** How much the rule is trusted and how firmly it applies in the score's style (when known). */
  level?: CertaintyLevel;
  strength?: Strength;
}

export function reportRules(ruleSet: RuleSet, problems: Problem[], options: CheckOptions = {}): RuleReport[] {
  const registry = options.registry ?? DEFAULT_REGISTRY;
  return ruleSet.rules.map((cfg) => {
    const meta = registry.get(cfg.rule).meta;
    const mine = problems.filter((p) => p.code === cfg.rule);
    return {
      rule: cfg.rule,
      label: mine.length === 0 ? meta.passed : meta.name,
      status: mine.length === 0 ? 'pass' : cfg.severity,
      messages: mine.map((p) => p.message),
      ...(cfg.level !== undefined ? { level: cfg.level } : {}),
      ...(cfg.strength ? { strength: cfg.strength } : {}),
    };
  });
}
