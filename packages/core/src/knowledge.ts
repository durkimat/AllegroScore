/* ------------------------------------------------------------------------------------------------
 * Shared vocabulary for "how much do we trust this": used by theory rules and by the technique library.
 * A piece of knowledge has a basis (where it comes from), sources, and reviews. Its certainty LEVEL is derived from those,
 * so promoting a rule or technique means adding a review or a citation to its data, never changing code.
 * -------------------------------------------------------------------------------------------- */

/** Where a piece of knowledge comes from. */
export type Basis =
  /** Established, documented music theory or practice. */
  | 'recognised-theory'
  /** Derived by us from analysing a corpus of music (statistics), not yet matched to a documented theory. */
  | 'learned'
  /** Our own rule of thumb. */
  | 'heuristic';

export const SOURCE_KINDS = ['original', 'treatise', 'textbook', 'corpus', 'study', 'expert'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface Source {
  kind: SourceKind;
  /** Author, title, year (and edition). */
  citation: string;
  url?: string;
  /** The source's licence as found, e.g. `cc0`, `cc-by-sa-4.0`, `public-domain`, `unknown`. */
  licence: string;
  /** `content`: wording, examples or data were taken from it. `reference`: only ideas were learned from it. */
  use: 'content' | 'reference';
  note?: string;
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

/** What a corpus analysis found, for rules whose basis is `learned`. */
export interface CorpusEvidence {
  corpus: string;
  /** How many instances of the situation were examined. */
  cases: number;
  /** How many of them broke the pattern. */
  exceptions: number;
  note?: string;
}

export interface Evidence {
  basis: Basis;
  sources: Source[];
  reviews: Review[];
  corpus?: CorpusEvidence;
}

/** Certainty levels, lowest to highest. */
export const CERTAINTY_LEVELS = [
  { level: 0, key: 'experimental', name: 'Experimental', blurb: 'A heuristic or learned pattern with no documentation or review.' },
  { level: 1, key: 'draft', name: 'Recognised theory (draft)', blurb: 'Standard theory, written up by us, no external citation and no expert review yet.' },
  { level: 2, key: 'documented', name: 'Documented', blurb: 'Backed by at least one external source (treatise, textbook, study or corpus), not yet expert-reviewed.' },
  { level: 3, key: 'reviewed', name: 'Reviewed', blurb: 'An expert has reviewed it (and asked for changes or approved it).' },
  { level: 4, key: 'approved', name: 'Approved', blurb: 'An expert has approved it.' },
] as const;
export type CertaintyLevel = 0 | 1 | 2 | 3 | 4;

/** Whether a source is an external citation (not just our own writing). */
const isExternal = (s: Source): boolean => s.kind !== 'original';

/**
 * The certainty level of a piece of knowledge, derived from its evidence:
 * 4 an approving review; 3 any review that is not a rejection; 2 an external citation; 1 recognised theory; 0 otherwise.
 * A rejection with no other review drops it to the level its evidence alone gives.
 */
export function certaintyLevel(e: Evidence): CertaintyLevel {
  if (e.reviews.some((r) => r.verdict === 'approve')) return 4;
  if (e.reviews.some((r) => r.verdict === 'changes')) return 3;
  if (e.sources.some(isExternal) || (e.basis === 'learned' && e.corpus !== undefined && e.corpus.cases > 0)) return 2;
  return e.basis === 'recognised-theory' ? 1 : 0;
}

export const certaintyInfo = (level: CertaintyLevel) => CERTAINTY_LEVELS[level];

/* ---- styles ---- */

export interface StyleInfo {
  id: string;
  name: string;
  /** A broader style this one belongs to: whatever applies to the parent applies to it too. */
  parent?: string;
}

/**
 * The styles Prof and the rules know about. Deliberately coarse; an expert can refine it. `any` is the root: a rule that applies to `any`
 * applies everywhere.
 */
export const STYLES: readonly StyleInfo[] = [
  { id: 'any', name: 'Any style' },
  { id: 'renaissance', name: 'Renaissance', parent: 'any' },
  { id: 'common-practice', name: 'Common practice (1600-1900)', parent: 'any' },
  { id: 'baroque', name: 'Baroque', parent: 'common-practice' },
  { id: 'classical', name: 'Classical', parent: 'common-practice' },
  { id: 'romantic', name: 'Romantic', parent: 'common-practice' },
  { id: 'chorale', name: 'Chorale / hymn (four-part)', parent: 'common-practice' },
  { id: 'modern', name: '20th century and later', parent: 'any' },
  { id: 'jazz', name: 'Jazz', parent: 'any' },
  { id: 'popular', name: 'Popular and folk', parent: 'any' },
  { id: 'free', name: 'Free (no style rules)', parent: 'any' },
];

export const DEFAULT_STYLE = 'common-practice';

export const styleInfo = (id: string): StyleInfo | undefined => STYLES.find((s) => s.id === id);

/** A style followed by its ancestors, most specific first: `baroque` gives baroque, common-practice, any. */
export function styleChain(id: string): string[] {
  const out: string[] = [];
  let cur = styleInfo(id);
  while (cur && !out.includes(cur.id)) {
    out.push(cur.id);
    cur = cur.parent ? styleInfo(cur.parent) : undefined;
  }
  return out.length > 0 ? out : ['any'];
}

/** How firmly something applies in a style. Maps to the severity of a finding: rule = error, guideline = warning, tendency = info. */
export const STRENGTHS = ['rule', 'guideline', 'tendency'] as const;
export type Strength = (typeof STRENGTHS)[number];

export interface StyleApplicability {
  style: string;
  strength: Strength;
  note?: string;
}

/**
 * How something applies in `style`: the most specific matching entry wins (`baroque` is checked before `common-practice` before `any`).
 * Returns undefined when it does not apply in that style. The `free` style matches only entries for `free` itself.
 */
export function strengthIn(applies: StyleApplicability[], style: string): StyleApplicability | undefined {
  const chain = style === 'free' ? ['free'] : styleChain(style);
  for (const s of chain) {
    const hit = applies.find((a) => a.style === s);
    if (hit) return hit;
  }
  return undefined;
}
