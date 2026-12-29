import type { CertaintyLevel, Evidence, Strength, StyleApplicability } from '../knowledge';
import type { Score } from '../model';
import type { Problem } from '../validate';

export type Severity = 'error' | 'warning' | 'info';
export type ParamValue = number | boolean;
/** Kept as a plain string so new rules can be registered without changing this type. */
export type RuleId = string;

/** A tunable number or switch of a rule, described so a settings screen can show it. */
export interface ParamSpec {
  key: string;
  label: string;
  type: 'number' | 'boolean';
  default: ParamValue;
  min?: number;
  max?: number;
}

/** Style applicability entries may also change parameters for that style (for example a stricter range in chorale writing). */
export type RuleApplicability = StyleApplicability & { params?: Record<string, ParamValue> };

/** The knowledge about a rule: what it says, where it comes from, who reviewed it, and where it applies. Data, kept in `rules/meta/*.json`. */
export interface RuleMeta {
  id: RuleId;
  name: string;
  /** What to say when the rule finds nothing, e.g. "No parallel fifths or octaves". */
  passed: string;
  summary: string;
  description: string;
  evidence: Evidence;
  applies: RuleApplicability[];
  params: ParamSpec[];
}

/** A rule switched on for a check run. */
export interface RuleConfig {
  rule: RuleId;
  severity: Severity;
  params?: Record<string, ParamValue>;
  /** Filled in when the config comes from `resolveRules`: how much we trust the rule and how firmly it applies in the style. */
  level?: CertaintyLevel;
  strength?: Strength;
}

export interface RuleSet {
  id: string;
  name: string;
  rules: RuleConfig[];
}

export interface RuleRange {
  /** 0-based inclusive bars to report on. Motion from the bar before is considered, so a change at the start is checked against what precedes it. */
  fromMeasure: number;
  toMeasure: number;
  /** Report only problems that involve at least one of these staves. Default: all. */
  staves?: { part: string; staff: number }[];
}

export type VoiceType = 'S' | 'A' | 'T' | 'B';

export interface LineNote {
  start: number;
  end: number;
  midi: number;
  eventId: string;
  bar: number;
}

/**
 * One voice of one staff as a sequence of single notes. A sung line that splits into chords (divisi) is read as two lines, its highest notes and its lowest, which
 * share the voice key. An instrument's line with chords is `polyphonic` and the rules about separate lines leave it out.
 */
export interface Line {
  key: string;
  part: string;
  staffOrder: number;
  type: VoiceType | undefined;
  /** A sung part (choir or solo voice), as opposed to an instrument. */
  vocal: boolean;
  notes: LineNote[];
  polyphonic: boolean;
  /** For a divisi sung line: which edge of the split this is. */
  split?: 'top' | 'bottom';
}

/** Two lines sounding together at a moment `t` (either note may be missing: a rest). */
export interface Moment {
  t: number;
  a: LineNote | undefined;
  b: LineNote | undefined;
}

export interface LinePair {
  upper: Line;
  lower: Line;
  moments: Moment[];
  /** Pairs of consecutive moments where both lines move to a new note together, straight after their previous notes. */
  motions: { prev: { a: LineNote; b: LineNote }; cur: { a: LineNote; b: LineNote }; t: number }[];
}

/** What a rule can look at and how it reports. The context does the shared work once (lines, pairs, windows) so a new rule stays small. */
export interface RuleContext {
  score: Score;
  lines: Line[];
  /** The ticks being reported on (from the start of the first bar to the end of the last). */
  lo: number;
  hi: number;
  /** Lines suitable for two-voice rules (single notes, no chords). */
  usable: Line[];
  /** The highest and lowest lines (of the sung parts, when there are two or more), or empty if fewer than two. */
  outer: Line[];
  /** Pairs of independent lines involving the staves being reported on (not a piano's two hands, not an accompaniment against the voices), built on first use. */
  pairs(): LinePair[];
  /** True if any of these voice keys belongs to a staff being reported on. */
  involves(...keys: string[]): boolean;
  report(cfg: RuleConfig, bar: number, keys: string[], message: string, eventIds: string[], severity?: Severity): void;
}

/** The code for a rule. It receives its config (with parameters filled in) and reports problems through the context. */
export type RuleCheck = (ctx: RuleContext, cfg: RuleConfig) => void;

export interface RuleDefinition {
  meta: RuleMeta;
  check: RuleCheck;
  /** When false for a score, the rule is left out of its checks and reports altogether (the piano rules on a score without a piano). */
  needs?: (score: Score) => boolean;
}

export type { Problem };
