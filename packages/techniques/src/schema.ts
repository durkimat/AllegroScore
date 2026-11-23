/**
 * The technique library schema. A technique is a documented musical idea (a cadence, a kind of accompaniment, a voice-leading rule)
 * written in our own words, with the sources it comes from, who has reviewed it, which exam/curriculum levels it belongs to, and
 * constraints the validator can check. See docs/PROF-DESIGN-NOTES.md for the reasons behind each field.
 */

export type TechniqueStatus = 'draft' | 'reviewed' | 'approved';

export const CATEGORIES = ['melody', 'harmony', 'counterpoint', 'voice-leading', 'rhythm', 'texture', 'form', 'orchestration', 'style'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Licence classes we accept for *content* taken from a source. Anything else may only be cited as a reference (ideas, no text). */
export const CONTENT_LICENCES = ['original', 'public-domain', 'cc0', 'cc-by', 'mit', 'bsd'] as const;
export type ContentLicence = (typeof CONTENT_LICENCES)[number];

export { SOURCE_KINDS } from '@allegroscore/core';
export type { Review, Source, SourceKind } from '@allegroscore/core';
import type { Review, Source } from '@allegroscore/core';

export type LevelRole = 'introduced' | 'practised' | 'assumed';

/** Where a technique sits in a curriculum. `allegroscore` is our own coarse scale until an expert maps entries to specific exam syllabuses. */
export interface LevelTag {
  curriculum: string;
  level: string;
  role: LevelRole;
  /** Exam-style skills this technique supports, e.g. `harmonise a melody`, `identify cadences`. */
  skills?: string[];
}

/** A check the validator can run, by rule ID (see `RULE_LABELS` in core). */
export interface ConstraintRef {
  rule: string;
  severity?: 'error' | 'warning';
  params?: Record<string, number | boolean>;
  /** Why this rule is part of the technique. */
  note?: string;
}

/** How a listener is likely to feel about a technique, and why. */
export interface EmotionClaim {
  /** A plain word or phrase: `tension`, `yearning`, `closure`, `surprise`, `warmth`. */
  emotion: string;
  valence?: 'positive' | 'negative' | 'mixed';
  arousal?: 'low' | 'medium' | 'high';
  /** A caveat or detail for this emotion. */
  note?: string;
}

export const EFFECT_BASES = ['draft', 'practice', 'research', 'survey'] as const;
export type EffectBasis = (typeof EFFECT_BASES)[number];

/**
 * The reason a technique has the effect it does, the emotions it tends to create, and how sure we are. `draft` means our own first
 * reading, `practice` that it is widely taught or documented in composition practice, `research` that published studies support it, and
 * `survey` that our own listening surveys confirm it (with `survey` giving the numbers).
 */
export interface Effect {
  /** The mechanism: what the music does to expectation, tension, or resolution. */
  reason: string;
  emotions: EmotionClaim[];
  /** What changes the effect: mode, register, tempo, instrument, the chord before it. */
  dependsOn: string[];
  basis: EffectBasis;
  /** Studies and texts behind the claim (citations only; the wording is ours). */
  sources: Source[];
  /** Our own surveys of listeners: how many answered and how closely they agreed (0-1). */
  survey?: { responses: number; agreement: number };
}

export interface Example {
  title: string;
  /** `before` and `after` show a change; `good` and `bad` show correct and incorrect writing. */
  kind: 'before' | 'after' | 'good' | 'bad';
  /** The music, in AllegroScore notation (docs/AI-NOTATION.md). */
  notation: string;
  commentary: string;
  /** What the analysis engine must find in this example, e.g. `nct:suspension`, `cadence:authentic`, `chord:V7`. Checked by the library tests. */
  detects?: string[];
  /** The key the example is written in, such as `A minor`. Default C major. */
  key?: string;
}

export interface Technique {
  /** Stable dotted ID, lower case, e.g. `suspension.4-3`. Never reused for a different idea. */
  id: string;
  /** Increases whenever the content changes meaningfully. */
  version: number;
  name: string;
  category: Category;
  /** One sentence. */
  summary: string;
  description: string;
  whenToUse: string;
  /** Concrete steps, written so a person (or a model) can follow them. */
  howToApply: string[];
  /** What it does to the listener and why. This is the field an expert can enrich most. */
  impact: string;
  /** The structured version of `impact`: why it works and what listeners feel, with evidence. Added over time. */
  effect?: Effect;
  constraints: ConstraintRef[];
  examples: Example[];
  /** Periods, genres or composers it is characteristic of: `common-practice`, `baroque`, `classical`, `romantic`, `renaissance`... */
  styles: string[];
  levels: LevelTag[];
  /** Technique IDs a learner should know first. */
  prerequisites: string[];
  /** Related or alternative techniques. */
  related: string[];
  tags: string[];
  sources: Source[];
  status: TechniqueStatus;
  authors: string[];
  reviews: Review[];
  /** ISO dates. */
  createdAt: string;
  updatedAt: string;
}
