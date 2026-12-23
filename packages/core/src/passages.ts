import { DEFAULT_STYLE, styleInfo } from './knowledge';
import { measureIndexById } from './model';
import type { Score } from './model';
import { staffList } from './clipboard';
import type { StaffRef } from './selection';
import { serializeNotation } from './notation/serialize';

/* ------------------------------------------------------------------------------------------------
 * Passages: marked stretches of a score (some bars of some staves) that carry their own style, pinned techniques,
 * free notes and a log of the decisions made about them. They let style and technique change within a piece, and they are the
 * record a composer (or a reviewer) can pick up again later. Anchored by bar IDs, so inserting or deleting bars does not lose them.
 * -------------------------------------------------------------------------------------------- */

export const PASSAGE_STATUSES = ['open', 'decided', 'revisit'] as const;
export type PassageStatus = (typeof PASSAGE_STATUSES)[number];

export interface PassageRange {
  fromMeasureId: string;
  toMeasureId: string;
  /** Which staves; omitted means every staff. */
  staves?: StaffRef[];
}

export const DECISION_KINDS = ['note', 'request', 'accepted', 'rejected', 'style', 'technique'] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export interface DecisionOption {
  id: string;
  title: string;
  techniques: { id: string; version?: number }[];
}

export interface DecisionTechnique {
  id: string;
  version: number;
  name: string;
  status: string;
  /** Certainty level 0-4 at the time. */
  level: number;
}

export interface DecisionCheck {
  rule: string;
  name: string;
  /** `pass`, `info`, `warning` or `error`. */
  status: string;
  level?: number;
  strength?: string;
  messages: string[];
}

/** One recorded thing: a request, a choice, a style change or a note. Everything needed to understand and revisit it is kept with it. */
export interface Decision {
  id: string;
  /** ISO timestamp. */
  at: string;
  kind: DecisionKind;
  summary: string;
  /** What the composer asked for. */
  request?: string;
  /** For accepted/rejected: which option, and why (if the composer said). */
  chosen?: string;
  reason?: string;
  options?: DecisionOption[];
  checks?: DecisionCheck[];
  /** The style in force when it happened. */
  style?: string;
  techniques?: DecisionTechnique[];
  /** The passage's music (AllegroScore notation) before and after, so it can be reviewed without the old version of the file. */
  /** The id of the first bar of `before`/`after`, so they can be put back after bars have been added or removed. */
  barId?: string;
  before?: string;
  after?: string;
}

export interface Passage {
  id: string;
  title: string;
  range: PassageRange;
  /** This passage's own style; omitted means it follows the score (or a wider passage). */
  style?: string;
  /** Technique IDs the composer has chosen for this passage; always offered to Prof here. */
  techniques: string[];
  /** The composer's free notes, in Markdown. */
  notes: string;
  status: PassageStatus;
  decisions: Decision[];
  createdAt: string;
  updatedAt: string;
}

/* ---- resolution ---- */

export interface ResolvedRange {
  fromMeasure: number;
  toMeasure: number;
}

/** The bars a passage covers now. Undefined if both its anchor bars have been deleted (the passage is then "orphaned" but kept). */
export function resolvePassage(score: Score, p: Passage): ResolvedRange | undefined {
  const find = (id: string): number | undefined => {
    try {
      return measureIndexById(score, id);
    } catch {
      return undefined;
    }
  };
  const a = find(p.range.fromMeasureId);
  const b = find(p.range.toMeasureId);
  if (a === undefined && b === undefined) return undefined;
  const from = a ?? b!;
  const to = b ?? a!;
  return { fromMeasure: Math.min(from, to), toMeasure: Math.max(from, to) };
}

const sameStaff = (a: StaffRef, b: StaffRef) => a.part === b.part && a.staff === b.staff;

/** Does the passage cover this bar, and (if staves are given) any of those staves? */
function covers(score: Score, p: Passage, bar: number, staves?: StaffRef[]): boolean {
  const r = resolvePassage(score, p);
  if (!r || bar < r.fromMeasure || bar > r.toMeasure) return false;
  if (!p.range.staves) return true;
  // With no staves given, only passages that cover every staff apply.
  if (!staves || staves.length === 0) return staffList(score).every((s) => p.range.staves!.some((x) => sameStaff(x, s)));
  return staves.some((s) => p.range.staves!.some((x) => sameStaff(x, s)));
}

export function passagesAt(score: Score, bar: number, staves?: StaffRef[]): Passage[] {
  return (score.passages ?? []).filter((p) => covers(score, p, bar, staves));
}

/** Size of a passage in bar-by-staff cells; the smallest (most specific) passage wins when passages overlap. */
function area(score: Score, p: Passage): number {
  const r = resolvePassage(score, p);
  if (!r) return Infinity;
  return (r.toMeasure - r.fromMeasure + 1) * (p.range.staves?.length ?? staffList(score).length);
}

export interface StyleAt {
  style: string;
  /** The passage that set it; undefined when the score's own style applies. */
  passage?: Passage;
}

/**
 * The style in force at a bar (for the given staves, if any). The most specific passage that sets a style wins (smallest area; if equal,
 * the most recently changed); otherwise the score's style; otherwise common practice.
 */
export function styleAt(score: Score, bar: number, staves?: StaffRef[]): StyleAt {
  let best: Passage | undefined;
  for (const p of passagesAt(score, bar, staves)) {
    if (!p.style) continue;
    if (!best || area(score, p) < area(score, best) || (area(score, p) === area(score, best) && p.updatedAt > best.updatedAt)) best = p;
  }
  return best ? { style: best.style!, passage: best } : { style: score.style ?? DEFAULT_STYLE };
}

export interface StyleSegment {
  fromMeasure: number;
  toMeasure: number;
  style: string;
  passageId?: string;
}

/** Splits a range of bars into runs with the same style in force. A selection inside one passage gives one segment. */
export function styleSegments(score: Score, range: { fromMeasure: number; toMeasure: number; staves?: StaffRef[] }): StyleSegment[] {
  const out: StyleSegment[] = [];
  for (let bar = range.fromMeasure; bar <= range.toMeasure; bar++) {
    const s = styleAt(score, bar, range.staves);
    const last = out.at(-1);
    if (last && last.style === s.style) last.toMeasure = bar;
    else out.push({ fromMeasure: bar, toMeasure: bar, style: s.style, ...(s.passage ? { passageId: s.passage.id } : {}) });
  }
  return out;
}

/** The technique IDs pinned for the passages that cover a range (most specific first, no repeats). */
export function pinnedTechniques(score: Score, range: { fromMeasure: number; toMeasure: number; staves?: StaffRef[] }): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const ps = (score.passages ?? [])
    .filter((p) => {
      const r = resolvePassage(score, p);
      return r && r.fromMeasure <= range.toMeasure && r.toMeasure >= range.fromMeasure && (!range.staves || !p.range.staves || range.staves.some((s) => p.range.staves!.some((x) => sameStaff(x, s))));
    })
    .sort((a, b) => area(score, a) - area(score, b));
  for (const p of ps) {
    for (const t of p.techniques) {
      if (seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

/** The passage whose range is exactly this selection, if there is one. */
export function findPassageFor(score: Score, range: { fromMeasure: number; toMeasure: number; staves: StaffRef[] }): Passage | undefined {
  return (score.passages ?? []).find((p) => {
    const r = resolvePassage(score, p);
    if (!r || r.fromMeasure !== range.fromMeasure || r.toMeasure !== range.toMeasure) return false;
    const ps = p.range.staves;
    if (!ps) return range.staves.length === staffList(score).length;
    return ps.length === range.staves.length && ps.every((s) => range.staves.some((x) => sameStaff(x, s)));
  });
}

export function newPassage(score: Score, id: string, range: { fromMeasure: number; toMeasure: number; staves: StaffRef[] }, now: string, title?: string): Passage {
  const all = staffList(score);
  const whole = range.staves.length === all.length;
  const staffNames = range.staves.map((s) => score.parts.find((p) => p.id === s.part)?.name ?? s.part);
  const bars = range.fromMeasure === range.toMeasure ? `bar ${range.fromMeasure + 1}` : `bars ${range.fromMeasure + 1}–${range.toMeasure + 1}`;
  return {
    id,
    title: title ?? `${bars}, ${whole ? 'all parts' : staffNames.length > 2 ? `${staffNames[0]} to ${staffNames.at(-1)}` : staffNames.join(' and ')}`,
    range: { fromMeasureId: score.measures[range.fromMeasure]!.id, toMeasureId: score.measures[range.toMeasure]!.id, ...(whole ? {} : { staves: range.staves }) },
    techniques: [],
    notes: '',
    status: 'open',
    decisions: [],
    createdAt: now,
    updatedAt: now,
  };
}

/* ---- Markdown ---- */

export interface TechniqueInfo {
  name: string;
  version: number;
  status: string;
  level: number;
}

export interface MarkdownContext {
  /** Looks up a technique ID in the library (names, versions, status, trust level). */
  technique?: (id: string) => TechniqueInfo | undefined;
  /** Name for a certainty level (0-4), for readable output. */
  levelName?: (level: number) => string;
}

const fence = (text: string) => '```allegro\n' + text.trimEnd() + '\n```';

function staffLabel(score: Score, s: StaffRef): string {
  const part = score.parts.find((p) => p.id === s.part);
  return part ? (part.staves.length > 1 ? `${part.name} (staff ${s.staff + 1})` : part.name) : s.part;
}

/**
 * A readable Markdown record of a passage: where it is, the style and techniques, the composer's notes, every decision with its references
 * (technique and rule versions and trust levels, options, checks, reasons), and the music itself in AllegroScore notation. It carries
 * everything needed to pick the passage up again later or hand it to a reviewer.
 */
export function passageToMarkdown(score: Score, p: Passage, ctx: MarkdownContext = {}, options: { level?: number } = {}): string {
  const h = (n: number) => '#'.repeat((options.level ?? 1) + n - 1);
  const r = resolvePassage(score, p);
  const lvl = (n: number | undefined) => (n === undefined ? '' : ctx.levelName ? `${ctx.levelName(n)}` : `level ${n}`);
  const staves = p.range.staves ?? staffList(score);
  const where = r ? (r.fromMeasure === r.toMeasure ? `bar ${r.fromMeasure + 1}` : `bars ${r.fromMeasure + 1}–${r.toMeasure + 1}`) : '(anchor bars deleted)';
  const effective = r ? styleAt(score, r.fromMeasure, p.range.staves) : { style: score.style ?? DEFAULT_STYLE };
  const styleName = (id: string) => styleInfo(id)?.name ?? id;
  const lines: string[] = [];
  lines.push(`${h(1)} ${p.title}`, '');
  lines.push(`- **Score:** ${score.title}`);
  lines.push(`- **Where:** ${where}; ${p.range.staves ? staves.map((s) => staffLabel(score, s)).join(', ') : 'all parts'}`);
  lines.push(`- **Status:** ${p.status}`);
  lines.push(`- **Style:** ${p.style ? `${styleName(p.style)} (set for this passage)` : `${styleName(effective.style)} (follows the score)`}`);
  lines.push(`- **Created:** ${p.createdAt.slice(0, 10)}; **last changed:** ${p.updatedAt.slice(0, 10)}`);
  lines.push(`- **Anchored to bars:** \`${p.range.fromMeasureId}\` to \`${p.range.toMeasureId}\``);
  if (p.techniques.length > 0) {
    lines.push('', `${h(2)} Techniques chosen for this passage`);
    for (const id of p.techniques) {
      const t = ctx.technique?.(id);
      lines.push(`- \`${id}\`${t ? ` — ${t.name} (v${t.version}, ${t.status}, ${lvl(t.level)})` : ' — (not found in the library)'}`);
    }
  }
  lines.push('', `${h(2)} Notes`, '', p.notes.trim() === '' ? '_No notes yet._' : p.notes.trim());
  lines.push('', `${h(2)} Decisions`);
  if (p.decisions.length === 0) lines.push('', '_Nothing decided yet._');
  for (const d of [...p.decisions].sort((a, b) => a.at.localeCompare(b.at))) {
    lines.push('', `${h(3)} ${d.at.slice(0, 16).replace('T', ' ')} — ${d.summary}`, '');
    lines.push(`- **Kind:** ${d.kind}${d.style ? `; **style:** ${styleName(d.style)}` : ''}`);
    if (d.request) lines.push(`- **Asked:** ${d.request}`);
    if (d.options && d.options.length > 0) {
      lines.push('- **Options offered:**');
      for (const o of d.options) lines.push(`  - ${o.id}. ${o.title}${o.techniques.length > 0 ? ` — ${o.techniques.map((t) => `\`${t.id}${t.version ? `@${t.version}` : ''}\``).join(', ')}` : ''}${d.chosen === o.id ? ' **← chosen**' : ''}`);
    }
    if (d.chosen && !d.options) lines.push(`- **Chosen:** ${d.chosen}`);
    if (d.reason) lines.push(`- **Why:** ${d.reason}`);
    if (d.techniques && d.techniques.length > 0) {
      lines.push('- **Techniques used:**');
      for (const t of d.techniques) lines.push(`  - \`${t.id}@${t.version}\` — ${t.name} (${t.status}, ${lvl(t.level)})`);
    }
    if (d.checks && d.checks.length > 0) {
      lines.push('- **Checks:**');
      for (const c of d.checks) lines.push(`  - ${c.status === 'pass' ? '✓' : c.status === 'info' ? 'ℹ' : c.status === 'warning' ? '⚠' : '✗'} ${c.name}${c.strength ? ` (${c.strength}` : ''}${c.level !== undefined ? `${c.strength ? ', ' : ' ('}${lvl(c.level)}` : ''}${c.strength || c.level !== undefined ? ')' : ''}${c.messages.length > 0 ? ': ' + c.messages.join('; ') : ''}`);
    }
    if (d.before) lines.push('', 'Before:', '', fence(d.before));
    if (d.after) lines.push('', 'After:', '', fence(d.after));
  }
  if (r) {
    lines.push('', `${h(2)} The music now`, '', fence(serializeNotation(score, { fromMeasure: r.fromMeasure, toMeasure: r.toMeasure, staves: staves })));
  }
  lines.push('', '---', `_Notation: docs/AI-NOTATION.md. Technique and rule IDs refer to the AllegroScore library; levels: ${[0, 1, 2, 3, 4].map((n) => `${n} ${lvl(n)}`).join(', ')}._`, '');
  return lines.join('\n');
}

/** One Markdown document for the whole piece: an index of passages (in score order) and each passage's record. */
export function journalToMarkdown(score: Score, ctx: MarkdownContext = {}): string {
  const passages = [...(score.passages ?? [])].sort((a, b) => (resolvePassage(score, a)?.fromMeasure ?? 1e9) - (resolvePassage(score, b)?.fromMeasure ?? 1e9));
  const lines = [`# Composition journal: ${score.title}`, '', `Style of the piece: ${styleInfo(score.style ?? DEFAULT_STYLE)?.name ?? score.style ?? DEFAULT_STYLE}. ${passages.length} marked passage${passages.length === 1 ? '' : 's'}.`, ''];
  if (passages.length > 0) {
    lines.push('| Passage | Bars | Style | Status | Decisions |', '|---|---|---|---|---|');
    for (const p of passages) {
      const r = resolvePassage(score, p);
      lines.push(`| ${p.title} | ${r ? `${r.fromMeasure + 1}–${r.toMeasure + 1}` : 'deleted'} | ${p.style ? (styleInfo(p.style)?.name ?? p.style) : 'follows score'} | ${p.status} | ${p.decisions.length} |`);
    }
  }
  for (const p of passages) lines.push('', passageToMarkdown(score, p, ctx, { level: 2 }));
  return lines.join('\n') + '\n';
}

/** Reads saved passage JSON defensively: keeps well-formed passages whose anchor bars exist, and counts the rest. Never throws. */
export function sanitizePassages(json: string, measureIds: Set<string>): { kept: Passage[]; dropped: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { kept: [], dropped: 1 };
  }
  if (!Array.isArray(raw)) return { kept: [], dropped: 1 };
  const kept: Passage[] = [];
  let dropped = 0;
  const str = (v: unknown): v is string => typeof v === 'string';
  for (const p of raw as Record<string, unknown>[]) {
    const range = p?.range as Record<string, unknown> | undefined;
    const ok =
      p && str(p.id) && str(p.title) && range && str(range.fromMeasureId) && str(range.toMeasureId) && measureIds.has(range.fromMeasureId) && measureIds.has(range.toMeasureId) &&
      str(p.notes) && Array.isArray(p.techniques) && Array.isArray(p.decisions) && PASSAGE_STATUSES.includes(p.status as PassageStatus) && str(p.createdAt) && str(p.updatedAt);
    if (ok) kept.push(p as unknown as Passage);
    else dropped++;
  }
  return { kept, dropped };
}
