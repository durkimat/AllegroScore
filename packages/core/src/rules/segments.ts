import { styleInfo } from '../knowledge';
import type { Score } from '../model';
import { styleSegments } from '../passages';
import type { StyleSegment } from '../passages';
import type { StaffRef } from '../selection';
import type { Problem } from '../validate';
import { checkRules } from './engine';
import type { RuleReport } from './engine';
import { DEFAULT_REGISTRY } from './registry';
import type { RuleRegistry } from './registry';
import { describeRulesForPrompt, resolveRules } from './resolve';
import type { ResolvedRules, RuleSettings } from './resolve';

/** A stretch of bars under one style, with the checks that apply there and what they found. */
export interface RuleSegment extends StyleSegment {
  resolved: ResolvedRules;
  problems: Problem[];
}

export interface ScoreRuleCheck {
  problems: Problem[];
  segments: RuleSegment[];
}

/**
 * Checks a range of bars where the style may change from place to place (passages can set their own style).
 * The range is split into stretches with the same style in force; each is checked with the rules that apply in that style, at the user's trust settings.
 */
export function checkScoreRules(
  score: Score,
  range: { fromMeasure: number; toMeasure: number; staves?: StaffRef[] },
  settings: RuleSettings,
  options: { registry?: RuleRegistry } = {},
): ScoreRuleCheck {
  const registry = options.registry ?? DEFAULT_REGISTRY;
  const segments: RuleSegment[] = styleSegments(score, range).map((seg) => {
    const all = resolveRules(registry, seg.style, settings);
    const wanted = (id: string) => registry.get(id).needs?.(score) !== false;
    const resolved: ResolvedRules = { ...all, ruleSet: { ...all.ruleSet, rules: all.ruleSet.rules.filter((r) => wanted(r.rule)) }, status: all.status.filter((s) => wanted(s.id)) };
    const problems = checkRules(score, resolved.ruleSet, { fromMeasure: seg.fromMeasure, toMeasure: seg.toMeasure, ...(range.staves ? { staves: range.staves } : {}) }, { registry });
    return { ...seg, resolved, problems };
  });
  return { segments, problems: segments.flatMap((s) => s.problems).sort((a, b) => a.measureNumber - b.measureNumber || a.message.localeCompare(b.message)) };
}

const SEVERITY_RANK = { pass: 0, info: 1, warning: 2, error: 3 } as const;

/**
 * One line per rule across all stretches: the worst finding wins, the label is the rule's name if anything was found. `problems` lets the
 * caller report only some of the findings (for example only those a proposal introduced).
 */
export function reportSegments(segments: RuleSegment[], problems: Problem[], options: { registry?: RuleRegistry } = {}): RuleReport[] {
  const registry = options.registry ?? DEFAULT_REGISTRY;
  const order: string[] = [];
  const info = new Map<string, { level?: number; strength?: string }>();
  for (const seg of segments) {
    for (const cfg of seg.resolved.ruleSet.rules) {
      if (!order.includes(cfg.rule)) {
        order.push(cfg.rule);
        info.set(cfg.rule, { ...(cfg.level !== undefined ? { level: cfg.level } : {}), ...(cfg.strength ? { strength: cfg.strength } : {}) });
      }
    }
  }
  const reports: RuleReport[] = order.map((rule) => {
    const meta = registry.get(rule).meta;
    const mine = problems.filter((p) => p.code === rule);
    const worst = mine.reduce<keyof typeof SEVERITY_RANK>((w, p) => (SEVERITY_RANK[p.severity] > SEVERITY_RANK[w] ? p.severity : w), 'pass');
    const extra = info.get(rule)!;
    return {
      rule,
      label: mine.length === 0 ? meta.passed : meta.name,
      status: worst,
      messages: mine.map((p) => p.message),
      ...(extra.level !== undefined ? { level: extra.level as 0 | 1 | 2 | 3 | 4 } : {}),
      ...(extra.strength ? { strength: extra.strength as 'rule' | 'guideline' | 'tendency' } : {}),
    };
  });
  // Several piano checks that all pass say one thing, not five.
  const quiet = reports.filter((r) => r.rule.startsWith('piano-') && r.status === 'pass');
  if (quiet.length < 2) return reports;
  return reports.flatMap((r) => (r === quiet[0] ? [{ ...r, label: (quiet.length === reports.filter((x) => x.rule.startsWith('piano-')).length ? 'No piano playability problems found' : 'No other piano playability problems found') }] : quiet.includes(r) ? [] : [r]));
}

/** What a model should be told about the checks: one block of lines if the style is the same throughout, otherwise one block per stretch. */
export function describeSegmentsForPrompt(segments: RuleSegment[]): string[] {
  if (segments.length === 1) return describeRulesForPrompt(segments[0]!.resolved);
  const lines = [`The style changes within this selection: ${segments.map((s) => `bars ${s.fromMeasure + 1}-${s.toMeasure + 1} are ${styleInfo(s.style)?.name ?? s.style}`).join('; ')}.`];
  for (const s of segments) {
    lines.push(`Bars ${s.fromMeasure + 1}-${s.toMeasure + 1}:`);
    lines.push(...describeRulesForPrompt(s.resolved).map((l) => `  ${l}`));
  }
  return lines;
}
