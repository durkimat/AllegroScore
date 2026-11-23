import { certaintyLevel, styleChain } from '@allegroscore/core';
import type { CertaintyLevel } from '@allegroscore/core';
import type { ConstraintRef, Technique } from './schema';

export interface Query {
  /** Free text, such as the user's request ("make this cadence less predictable"). */
  text?: string;
  tags?: string[];
  category?: string;
  styles?: string[];
  /** Only techniques whose levels include this curriculum and level. */
  level?: { curriculum: string; level: string };
  /** Include drafts? Default true while the library has no reviewed content; set false once it does. */
  includeDrafts?: boolean;
  /** Only techniques at or above this certainty level (see `techniqueLevel`). */
  minLevel?: CertaintyLevel;
  /**
   * The score's style. Techniques are matched through the style hierarchy (a technique for `common-practice` fits `baroque`). With
   * `strictStyle`, techniques that do not fit the style are left out entirely; otherwise a fit only ranks higher.
   */
  style?: string;
  strictStyle?: boolean;
}

/** How much we trust a technique, from its sources and reviews (the same scale as rules). Our own drafts are recognised theory at level 1. */
export function techniqueLevel(t: Technique): CertaintyLevel {
  return certaintyLevel({ basis: 'recognised-theory', sources: t.sources, reviews: t.reviews });
}

/** Does a technique apply in a style? Techniques list the styles they are characteristic of; `any` or an ancestor style counts. */
export function techniqueFitsStyle(t: Technique, style: string): boolean {
  const chain = styleChain(style);
  return t.styles.some((s) => chain.includes(s));
}

const STOP = new Set('a an and are as at be by for from in into is it of on or that the this to with make more less can you please how what why'.split(' '));
/** A light stemmer so "suspensions", "crossed" and "crossing" meet "suspension" and "cross". */
const stem = (w: string): string => (w.length > 4 ? w.replace(/(ings|ing|ed|es|s)$/, '') : w);
const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9#]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
const fieldWords = (t: Technique): Set<string> => new Set([...words(t.name), ...words(t.tags.join(' ')), ...words(t.summary), ...words(t.id.replace(/[.-]/g, ' '))]);
/** How rare each word is across the library: a word in nearly every entry ("voice", "bass") says little, one in a few ("suspension") says a lot. */
function rarity(library: Technique[]): (w: string) => number {
  const df = new Map<string, number>();
  for (const t of library) for (const w of fieldWords(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = Math.max(1, library.length);
  return (w) => Math.max(0.15, Math.log((n + 1) / ((df.get(w) ?? 0) + 0.5)) / Math.log(n + 1));
}

/** Scores techniques against a query by overlap with name, tags, summary, category and description. Returns the best matches first. */
export function selectTechniques(library: Technique[], query: Query, limit = 3): { technique: Technique; score: number }[] {
  const q = new Set(words(query.text ?? ''));
  const rare = rarity(library);
  const scored: { technique: Technique; score: number }[] = [];
  for (const t of library) {
    if (query.includeDrafts === false && t.status === 'draft') continue;
    if (query.minLevel !== undefined && techniqueLevel(t) < query.minLevel) continue;
    if (query.style && query.strictStyle && !techniqueFitsStyle(t, query.style)) continue;
    if (query.category && t.category !== query.category) continue;
    if (query.level && !t.levels.some((l) => l.curriculum === query.level!.curriculum && l.level === query.level!.level)) continue;
    let score = 0;
    const fields: [string, number][] = [[t.name, 4], [t.tags.join(' '), 4], [t.id.replace(/[.-]/g, ' '), 3], [t.summary, 2], [t.category, 2], [t.description, 1]];
    for (const [text, weight] of fields) {
      const tokens = new Set(words(text));
      for (const w of q) if (tokens.has(w)) score += weight * rare(w);
    }
    for (const tag of query.tags ?? []) if (t.tags.includes(tag)) score += 5;
    score = Math.round(score * 100) / 100;
    for (const s of query.styles ?? []) if (t.styles.includes(s)) score += 2;
    if (query.style && techniqueFitsStyle(t, query.style)) score += 2;
    if (score > 0) scored.push({ technique: t, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.technique.id.localeCompare(b.technique.id)).slice(0, limit);
}

/** The techniques a learner should know before this one, in a sensible order (prerequisites first, no repeats). */
export function learningPath(library: Technique[], id: string): Technique[] {
  const byId = new Map(library.map((t) => [t.id, t]));
  const out: Technique[] = [];
  const seen = new Set<string>();
  const visit = (tid: string) => {
    if (seen.has(tid)) return;
    seen.add(tid);
    const t = byId.get(tid);
    if (!t) return;
    for (const p of t.prerequisites) visit(p);
    out.push(t);
  };
  visit(id);
  return out;
}

/** Compact text for a model prompt: enough to apply and cite the technique, not the whole entry. */
export function renderForPrompt(t: Technique): string {
  const checks = t.constraints.map((c) => c.rule + (c.note ? ` (${c.note})` : '')).join('; ');
  const effect = t.effect ? `Effect (${t.effect.basis}): ${t.effect.reason} Feels: ${t.effect.emotions.map((e) => e.emotion).join(', ')}.` : '';
  return [`[${t.id}@${t.version}] ${t.name}: ${t.summary}`, `When: ${t.whenToUse}`, effect, `How: ${t.howToApply.map((s, i) => `${i + 1}. ${s}`).join(' ')}`, checks ? `Checks: ${checks}` : '']
    .filter(Boolean)
    .join('\n');
}

/** The rule constraints from a set of techniques, merged (the strictest severity wins) so the validator can check what they ask for. */
export function constraintsOf(techniques: Technique[]): ConstraintRef[] {
  const merged = new Map<string, ConstraintRef>();
  for (const t of techniques) {
    for (const c of t.constraints) {
      const prev = merged.get(c.rule);
      if (!prev || (c.severity === 'error' && prev.severity !== 'error')) merged.set(c.rule, { ...c });
    }
  }
  return [...merged.values()];
}
