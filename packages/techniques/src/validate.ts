import { DEFAULT_REGISTRY, SOURCE_KINDS, parseNotation } from '@allegroscore/core';
import { CATEGORIES, CONTENT_LICENCES, EFFECT_BASES } from './schema';
import type { Technique } from './schema';

const ID_RE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KNOWN_RULES = new Set(DEFAULT_REGISTRY.list().map((d) => d.meta.id));

const isString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Checks one technique against the schema and house rules. Returns human-readable problems (empty = valid). */
export function validateTechnique(t: Technique): string[] {
  const e: string[] = [];
  const at = (m: string) => e.push(`${t.id ?? '(no id)'}: ${m}`);
  if (!isString(t.id) || !ID_RE.test(t.id)) at(`id '${t.id}' must be lower-case dotted/hyphenated words`);
  if (!Number.isInteger(t.version) || t.version < 1) at('version must be a whole number from 1');
  for (const f of ['name', 'summary', 'description', 'whenToUse', 'impact'] as const) if (!isString(t[f])) at(`${f} is required`);
  if (!CATEGORIES.includes(t.category)) at(`category '${t.category}' is not one of ${CATEGORIES.join(', ')}`);
  if (!Array.isArray(t.howToApply) || t.howToApply.length === 0 || !t.howToApply.every(isString)) at('howToApply needs at least one step');
  for (const f of ['styles', 'prerequisites', 'related', 'tags', 'authors'] as const) if (!isStringArray(t[f])) at(`${f} must be a list of strings`);
  if (t.authors?.length === 0) at('authors must name who wrote it');
  if (!DATE_RE.test(t.createdAt) || !DATE_RE.test(t.updatedAt)) at('createdAt and updatedAt must be ISO dates (YYYY-MM-DD)');

  t.constraints?.forEach((c, i) => {
    if (!KNOWN_RULES.has(c.rule)) at(`constraint ${i + 1} refers to unknown rule '${c.rule}'`);
    if (c.severity && c.severity !== 'error' && c.severity !== 'warning') at(`constraint ${i + 1} has bad severity`);
  });
  t.examples?.forEach((x, i) => {
    if (!isString(x.title) || !isString(x.commentary)) at(`example ${i + 1} needs a title and commentary`);
    const parsed = parseNotation(`#allegro 0.2\nm1\n${x.notation}`);
    if (parsed.errors.length > 0) at(`example ${i + 1} does not parse: ${parsed.errors.join('; ')}`);
  });
  if (t.effect) {
    const ef = t.effect;
    if (!isString(ef.reason)) at('effect needs a reason (the mechanism)');
    if (!Array.isArray(ef.emotions) || ef.emotions.length === 0) at('effect needs at least one emotion');
    ef.emotions?.forEach((m, i) => {
      if (!isString(m.emotion)) at(`effect emotion ${i + 1} needs a name`);
      if (m.valence && !['positive', 'negative', 'mixed'].includes(m.valence)) at(`effect emotion ${i + 1} has bad valence '${m.valence}'`);
      if (m.arousal && !['low', 'medium', 'high'].includes(m.arousal)) at(`effect emotion ${i + 1} has bad arousal '${m.arousal}'`);
    });
    if (!isStringArray(ef.dependsOn)) at('effect.dependsOn must be a list of strings');
    if (!(EFFECT_BASES as readonly string[]).includes(ef.basis)) at(`effect basis '${ef.basis}' is not one of ${EFFECT_BASES.join(', ')}`);
    if (ef.basis === 'research' && !(ef.sources ?? []).some((s) => s.kind === 'study')) at('an effect based on research must cite at least one study');
    if (ef.basis === 'survey' && !(ef.survey && ef.survey.responses > 0)) at('an effect based on surveys must give the number of responses');
    ef.sources?.forEach((s, i) => {
      if (!isString(s.citation) || !isString(s.licence)) at(`effect source ${i + 1} needs a citation and a licence`);
      if (s.use === 'content' && !(CONTENT_LICENCES as readonly string[]).includes(s.licence)) at(`effect source ${i + 1} is used as content but its licence '${s.licence}' is not one we can use commercially`);
    });
  }
  t.levels?.forEach((l, i) => {
    if (!isString(l.curriculum) || !isString(l.level)) at(`level tag ${i + 1} needs a curriculum and level`);
    if (!['introduced', 'practised', 'assumed'].includes(l.role)) at(`level tag ${i + 1} has bad role '${l.role}'`);
  });

  if (!Array.isArray(t.sources) || t.sources.length === 0) at('at least one source is required (use kind "original" for our own writing)');
  t.sources?.forEach((s, i) => {
    if (!SOURCE_KINDS.includes(s.kind)) at(`source ${i + 1} has bad kind '${s.kind}'`);
    if (!isString(s.citation)) at(`source ${i + 1} needs a citation`);
    if (!isString(s.licence)) at(`source ${i + 1} needs a licence (use "unknown" if not yet checked)`);
    if (s.use !== 'content' && s.use !== 'reference') at(`source ${i + 1} must say whether it is used as 'content' or 'reference'`);
    if (s.use === 'content' && !(CONTENT_LICENCES as readonly string[]).includes(s.licence)) {
      at(`source ${i + 1} ('${s.citation}') is used as content but its licence '${s.licence}' is not one we can use commercially; cite it as a reference and write the entry in our own words`);
    }
  });

  // Review gating.
  if (!['draft', 'reviewed', 'approved'].includes(t.status)) at(`status '${t.status}' is not draft, reviewed or approved`);
  t.reviews?.forEach((r, i) => {
    if (!isString(r.reviewer) || !isString(r.qualification) || !DATE_RE.test(r.date) || !isString(r.comment)) at(`review ${i + 1} needs reviewer, qualification, date and comment`);
    if (!['approve', 'changes', 'reject'].includes(r.verdict)) at(`review ${i + 1} has bad verdict`);
  });
  if (t.status === 'reviewed' && (t.reviews?.length ?? 0) < 1) at('status "reviewed" needs at least one review');
  if (t.status === 'approved') {
    if (!t.reviews?.some((r) => r.verdict === 'approve')) at('status "approved" needs a review with verdict "approve"');
    if ((t.examples?.length ?? 0) < 1) at('status "approved" needs at least one example');
    if (t.sources?.some((s) => s.licence === 'unknown')) at('status "approved" cannot have a source whose licence is still "unknown"');
  }
  return e;
}

/** Checks a whole library: every technique, unique IDs, references that resolve, and no prerequisite cycles. */
export function validateLibrary(techniques: Technique[]): string[] {
  const e: string[] = techniques.flatMap(validateTechnique);
  const ids = new Map<string, number>();
  for (const t of techniques) ids.set(t.id, (ids.get(t.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) e.push(`${id}: id is used by ${n} techniques`);
  const known = new Set(ids.keys());
  for (const t of techniques) {
    for (const p of t.prerequisites ?? []) if (!known.has(p)) e.push(`${t.id}: prerequisite '${p}' does not exist`);
    for (const r of t.related ?? []) if (!known.has(r)) e.push(`${t.id}: related technique '${r}' does not exist`);
    if (t.prerequisites?.includes(t.id)) e.push(`${t.id}: a technique cannot be its own prerequisite`);
  }
  // Cycle check (depth-first search with colours).
  const byId = new Map(techniques.map((t) => [t.id, t]));
  const colour = new Map<string, 1 | 2>();
  const visit = (id: string, path: string[]): void => {
    if (colour.get(id) === 2) return;
    if (colour.get(id) === 1) {
      e.push(`prerequisite cycle: ${[...path.slice(path.indexOf(id)), id].join(' -> ')}`);
      return;
    }
    colour.set(id, 1);
    for (const p of byId.get(id)?.prerequisites ?? []) if (byId.has(p)) visit(p, [...path, id]);
    colour.set(id, 2);
  };
  for (const t of techniques) visit(t.id, []);
  return e;
}
