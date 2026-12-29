import { CERTAINTY_LEVELS, certaintyLevel, strengthIn, styleInfo } from '../knowledge';
import type { CertaintyLevel, Strength } from '../knowledge';
import type { RuleRegistry } from './registry';
import type { ParamValue, RuleConfig, RuleSet, Severity } from './types';

/** What the user is happy with: how much a rule must be trusted to be used, and per-rule choices. */
export interface RuleSettings {
  /** Rules below this certainty level are not used (unless the user switches one on explicitly). */
  minLevel: CertaintyLevel;
  /** `default` follows the style (rule = error, guideline = warning, tendency = info). `off` disables. Anything else forces that severity. */
  overrides: Record<string, 'default' | 'off' | Severity>;
  /** The user's own numbers for a rule, over the style's and the rule's defaults (for example a wider hand stretch). */
  params?: Record<string, Record<string, ParamValue>>;
}

/** Recognised theory (level 1) and above: everything that is documented standard theory, but not our experimental heuristics. */
export const DEFAULT_RULE_SETTINGS: RuleSettings = { minLevel: 1, overrides: {} };

export const SEVERITY_FOR_STRENGTH: Record<Strength, Severity> = { rule: 'error', guideline: 'warning', tendency: 'info' };

export type RuleState = 'active' | 'off' | 'below-threshold' | 'not-applicable';

/** Why a rule is or is not in use, for settings screens and for telling Prof. */
export interface RuleStatus {
  id: string;
  name: string;
  summary: string;
  level: CertaintyLevel;
  levelName: string;
  basis: string;
  /** How firmly it applies in the current style (undefined: it does not). */
  strength: Strength | undefined;
  state: RuleState;
  severity: Severity | undefined;
  /** A short plain-language reason for the state. */
  reason: string;
  /** True if the user's override, not the style or threshold, decided the state. */
  overridden: boolean;
}

export interface ResolvedRules {
  style: string;
  ruleSet: RuleSet;
  status: RuleStatus[];
}

/**
 * Decides which rules are in use for a style and the user's settings. A rule is active when it applies in the style, is trusted enough,
 * and is not switched off; its severity follows how firmly it applies in that style unless the user overrides it. An explicit override
 * (anything but `default`) wins over the style and the threshold.
 */
export function resolveRules(registry: RuleRegistry, style: string, settings: RuleSettings = DEFAULT_RULE_SETTINGS): ResolvedRules {
  const styleName = styleInfo(style)?.name ?? style;
  const rules: RuleConfig[] = [];
  const status: RuleStatus[] = [];
  for (const def of registry.list()) {
    const { meta } = def;
    const level = certaintyLevel(meta.evidence);
    const applic = strengthIn(meta.applies, style);
    const override = settings.overrides[meta.id] ?? 'default';
    const defaults: Record<string, ParamValue> = Object.fromEntries(meta.params.map((p) => [p.key, p.default]));
    const base = { id: meta.id, name: meta.name, summary: meta.summary, level, levelName: CERTAINTY_LEVELS[level].name, basis: meta.evidence.basis, strength: applic?.strength };
    let state: RuleState;
    let severity: Severity | undefined;
    let reason: string;
    if (override === 'off') {
      state = 'off';
      reason = 'Switched off by you.';
    } else if (override !== 'default') {
      state = 'active';
      severity = override;
      reason = `Set to ${override} by you.`;
    } else if (!applic) {
      state = 'not-applicable';
      reason = `Does not apply in ${styleName}.`;
    } else if (level < settings.minLevel) {
      state = 'below-threshold';
      reason = `Not yet trusted enough (${CERTAINTY_LEVELS[level].name}); you asked for ${CERTAINTY_LEVELS[settings.minLevel].name} or better.`;
    } else {
      state = 'active';
      severity = SEVERITY_FOR_STRENGTH[applic.strength];
      reason = `${applic.strength[0]!.toUpperCase()}${applic.strength.slice(1)} in ${styleName}.`;
    }
    status.push({ ...base, state, severity, reason, overridden: override !== 'default' });
    if (state === 'active' && severity) {
      rules.push({ rule: meta.id, severity, params: { ...defaults, ...(applic?.params ?? {}), ...(settings.params?.[meta.id] ?? {}) }, level, ...(applic ? { strength: applic.strength } : {}) });
    }
  }
  return { style, ruleSet: { id: `resolved:${style}:L${settings.minLevel}`, name: `${styleName} checks`, rules }, status };
}

/** The checks in force, in words for a model: what applies and how firmly, what does not apply here, and what is held back as untrusted. */
export function describeRulesForPrompt(r: ResolvedRules): string[] {
  const styleName = styleInfo(r.style)?.name ?? r.style;
  const lines = [`Style: ${styleName}.`];
  const active = r.status.filter((s) => s.state === 'active');
  if (active.length > 0) {
    lines.push('Theory rules from the library in force here. Every option you write is checked against them, so write to satisfy them; if you must break one for musical reasons, say so in the explanation:');
    for (const s of active) lines.push(`- ${s.name} [${s.strength ?? 'user setting'}; flagged as ${s.severity}; trust: ${s.levelName}]: ${s.summary}`);
  }
  const na = r.status.filter((s) => s.state === 'not-applicable');
  if (na.length > 0) lines.push(`Do not worry about these here, they do not apply in this style: ${na.map((s) => s.name).join(', ')}.`);
  const held = r.status.filter((s) => s.state === 'below-threshold');
  if (held.length > 0) lines.push(`Not used because they are not yet trusted enough: ${held.map((s) => s.name).join(', ')}.`);
  return lines;
}
