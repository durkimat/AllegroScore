import { certaintyLevel, styleChain } from '@allegroscore/core';
import type { CertaintyLevel } from '@allegroscore/core';
import { ASKED_AS } from './asked-as';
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

const STOP = new Set('a an and are as at be by for from in into is it of on or that the this to with make more less can you please how what why music musical piece sound sounds want get gets getting use using write writing give need needs something little bit does do here there'.split(' '));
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

/**
 * Everyday wording bridged to the library's vocabulary, so a request like "the notes get faster and louder" finds acceleration and "play it upside down" finds
 * inversion. General musical vocabulary only: each rule adds words to the request, nothing is tuned to one query.
 */
const BRIDGES: [RegExp, string][] = [
  [/\b(faster|quicker|speeds? up|speeding up|racing|rush(es|ing)?)\b/, 'acceleration'],
  [/\b(louder|crescendo|gets? loud|getting loud)\b/, 'crescendo climax'],
  [/\b(runs?|flourish(es)?|virtuoso|lots of notes|many notes)\b/, 'decoration ornament'],
  [/\b(on|to) (one|a single|the same) (syllable|word|vowel)\b/, 'melisma'],
  [/\bupside[- ]down|mirror(ed)?|inverted?\b/, 'inversion'],
  [/\bbackwards?\b|\breverse(d)?\b/, 'retrograde'],
  [/\b(round|follow(s|ing)? (each other|the first)|same tune|echo(es)?)\b/, 'canon imitation'],
  [/\b(joins?|one at a time|one by one|come in|comes in)\b/, 'imitation entries'],
  [/\b(higher|lower) each time|step(s|ped)? up\b|repeat(s|ed)? .*(higher|lower)/, 'sequence'],
  [/\b(new key|different key|change of key|key change|change key|switch(es)? key|distant key)\b/, 'modulation'],
  [/\b(suddenly|sudden|abrupt(ly)?)\b/, 'chromatic'],
  [/\b(unresolved|inconclusive|searching|hanging|open[- ]ended|not finished)\b/, 'half deceptive'],
  [/\b(tension|clash(es)?|crunch(y)?|dissonan(t|ce)|friction)\b/, 'dissonance'],
  [/\b(shimmer(ing)?|glow(ing)?|wall of sound)\b/, 'cluster'],
  [/\b(dream(y|like)|floating|hazy|ambiguous|impressionis(t|m))\b/, 'nonfunctional'],
  [/\b(dark|sinister|urgent|ominous|menacing)\b.*\b(chord|harmony)\b/, 'neapolitan augmented diminished altered'],
  [/\b(second inversion|6\/4|six[- ]four)\b/, 'six-four'],
  [/\b(hymn|chorale|psalm|satb)\b/, 'chorale'],
  [/\b(boring|bland|plain|monotonous|dull|lifeless|samey|predictable|square)\b/, 'variety'],
  [/\b(both leap|leap(s)? to an? (octave|fifth)|same direction)\b/, 'hidden'],
  [/\b(parallel|consecutive)\b/, 'parallel'],
  [/\b(too (high|low)|hard to sing|difficult to sing|strained)\b/, 'range register'],
  [/\b(piano|keyboard)\b.*\b(copies|copy|doubles|follows|same as|just plays)\b/, 'independent role'],
  [/\b(bluesy|twelve[- ]bar|12[- ]bar)\b/, 'blues'],
  [/\b(swing(ing)?)\b/, 'swing'],
  [/\b(jazz(y)?|lead sheet)\b/, 'jazz'],
  [/\b(pop|rock|backbeat|groove)\b/, 'pop'],
  [/\b(medieval|renaissance|early music|palestrina|madrigal)\b/, 'renaissance polyphony'],
  [/\b(limping|odd (meter|metre|time)|irregular (bar|meter|metre)|five[- ]beat)\b/, 'asymmetric'],
  [/\b(triplets?|three (in|against)|rolling|lilting|swaying|rocking)\b/, 'triplet lilt'],
  [/\b(dotted|long[- ]short)\b/, 'dotted'],
  [/\b(over the bar ?line|across the (bar|beat)|tied|tie)\b/, 'tie'],
  [/\b(before the beat|off[- ]?beat|pick[- ]?up|upbeat|anacrusis)\b/, 'offbeat anacrusis'],
  [/\b(drone|bagpipes?)\b/, 'drone'],
  [/\b(folk|traditional)\b/, 'folk'],
  [/\b(walking|walks)\b/, 'walking'],
  [/\b(broken chords?|arpeggios?)\b/, 'arpeggio'],
  [/\b(climax|build(s|ing)? up)\b/, 'climax'],
  [/\b(episodes?|refrain|returning (main )?(tune|theme))\b/, 'rondo'],
  [/\b(opera|recitative)\b/, 'aria'],
  [/\b(twelve[- ]note|12[- ]note|serial|note row)\b/, 'twelve-tone'],
  [/\b(minimal(ist|ism)?|hypnotic|phasing)\b/, 'minimalism'],
  [/\b(two keys|bitonal|polytonal)\b/, 'polytonality'],
  [/\b(fourths|quartal)\b/, 'quartal'],
  [/\b(embellish|ornament(s|ation)?|decorat(e|ion)|trill)\b/, 'embellishment'],
  [/\b(keeps? going|run on|longer melody|four bar)\b/, 'extension sentence'],
];
function bridge(text: string): string {
  const t = text.toLowerCase();
  return BRIDGES.filter(([re]) => re.test(t)).map(([, add]) => add).join(' ');
}

/** Scores techniques against a query by overlap with name, tags, summary, category and description. Returns the best matches first. */
export function selectTechniques(library: Technique[], query: Query, limit = 3): { technique: Technique; score: number }[] {
  const q = new Set(words(query.text ?? ''));
  const qb = new Set(words(bridge(query.text ?? '')).filter((w) => !q.has(w)));
  const rare = rarity(library);
  const scored: { technique: Technique; score: number }[] = [];
  for (const t of library) {
    if (query.includeDrafts === false && t.status === 'draft') continue;
    if (query.minLevel !== undefined && techniqueLevel(t) < query.minLevel) continue;
    if (query.style && query.strictStyle && !techniqueFitsStyle(t, query.style)) continue;
    if (query.category && t.category !== query.category) continue;
    if (query.level && !t.levels.some((l) => l.curriculum === query.level!.curriculum && l.level === query.level!.level)) continue;
    let score = 0;
    const fields: [string, number][] = [[t.name, 4], [t.tags.join(' '), 4], [t.id.replace(/[.-]/g, ' '), 3], [t.summary, 2], [t.whenToUse, 2], [ASKED_AS[t.id]?.replace(/\|/g, ' ') ?? '', 4], [t.category, 2], [t.impact, 1], [t.description, 1]];
    for (const [text, weight] of fields) {
      const tokens = new Set(words(text));
      for (const w of q) if (tokens.has(w)) score += weight * rare(w);
      for (const w of qb) if (tokens.has(w)) score += 1.2 * weight * rare(w);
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
