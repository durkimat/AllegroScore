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

export const SOURCE_KINDS = ['original', 'treatise', 'textbook', 'corpus', 'study', 'expert'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface Source {
  kind: SourceKind;
  /** Author, title, year (and edition). */
  citation: string;
  url?: string;
  /** The source's licence as found, e.g. `cc0`, `cc-by-sa-4.0`, `cc-by-nc-sa-4.0`, `public-domain`, `unknown`. */
  licence: string;
  /** `content`: wording, examples or data were taken from it (licence must be in CONTENT_LICENCES). `reference`: only ideas were learned from it. */
  use: 'content' | 'reference';
  note?: string;
}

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

export interface Example {
  title: string;
  /** `before` and `after` show a change; `good` and `bad` show correct and incorrect writing. */
  kind: 'before' | 'after' | 'good' | 'bad';
  /** The music, in AllegroScore notation (docs/AI-NOTATION.md). */
  notation: string;
  commentary: string;
}

export interface Review {
  reviewer: string;
  /** Why this person is qualified to judge, e.g. "Lecturer in music theory". */
  qualification: string;
  /** ISO date. */
  date: string;
  verdict: 'approve' | 'changes' | 'reject';
  comment: string;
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
