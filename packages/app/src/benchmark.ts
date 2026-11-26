/**
 * Reviewing the pieces from a quality benchmark (benchmarks/<run>/manifest.json) inside the app: which pieces there are, the order to show them in,
 * the ratings a listener gives, and how those export. Pure functions plus a small browser store; the screen is BenchmarkReview.tsx.
 */

export interface BenchMetrics {
  ruleErrors: number;
  ruleWarnings: number;
  sungNotes: number;
  sungShortShare: number;
  pianoNotes: number;
  pianoShortShare: number;
}

export interface BenchEntry {
  id: string;
  task: string;
  taskTitle: string;
  startingPoint: string;
  startFile: string;
  promptId: string;
  prompt: string;
  condition: string;
  method: string;
  model: string | null;
  option: string;
  title: string;
  explanation: string;
  /** For brief conditions: the exact brief the model was given before the request (shown once the piece is rated). */
  brief?: string;
  file: string;
  metrics: BenchMetrics;
  run: { requests: number; promptTokens: number; completionTokens: number; thinkingTokens?: number; seconds: number };
}

export interface Rating {
  /** 1 (dull) to 5 (exciting). */
  interest: number;
  /** 1 (poor) to 5 (sounds good and singable). */
  musicality: number;
  keep: 'yes' | 'no' | 'unsure';
  notes: string;
  at: string;
}

/** The pieces that can be played: results that produced a score (not the starting points, not runs that produced nothing). */
export const rateable = (entries: BenchEntry[]): BenchEntry[] => entries.filter((e) => e.condition !== 'start' && e.file !== '');

/** A small seeded generator, so the order is the same every time for one listener. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** The key that says which pieces answer the same request (same starting point and prompt) and so belong side by side. */
/** Pieces made with a structured brief (conditions F0-FA) are their own group, so they are heard side by side and compared with each other. */
export const groupOf = (e: Pick<BenchEntry, 'task' | 'promptId'> & { condition?: string }): string => `${e.task}-${e.promptId}${!isPilotTask(e.task) && e.condition?.startsWith('F') ? ' briefs' : ''}`;
/** In the pilot (tasks L1, L2, ...) every method answers the same request, comparison pieces included, so all of a tune's pieces belong together. */
const isPilotTask = (task: string): boolean => /^L\d/.test(task);

/** The benchmark folders that can be listened to, newest work first: the pilot before the earlier quality runs, then by name from latest. */
export function benchmarkSets(keys: string[]): string[] {
  const rank = (k: string) => (/\/pilot-[^/]*\/manifest\.json$/.test(k) ? 0 : 1);
  return [...keys].sort((a, b) => rank(a) - rank(b) || b.localeCompare(a));
}
export const setLabel = (key: string): string => key.split('/').at(-2) ?? key;
const SET_KEY = 'allegroscore.benchmark-set.v1';
export const loadSet = (): string | undefined => { try { return localStorage.getItem(SET_KEY) ?? undefined; } catch { return undefined; } };
export const saveSet = (key: string): void => { try { localStorage.setItem(SET_KEY, key); } catch { /* the choice just is not remembered */ } };

/** A piece as it appears in the list: a hidden repeat is the same piece a second time, rated again without being told. */
export type ListedPiece = BenchEntry & { repeatOf?: string };

/** Does this set have comparison pieces? Such a set is meant to be heard blind to the end, with hidden repeats. */
export const hasAnchors = (entries: BenchEntry[]): boolean => entries.some((e) => e.condition.startsWith('anchor'));

/**
 * Adds a few hidden repeats to an ordered list: a piece comes back later in the same group, at least `gap` places after it was first heard, so we can see how far
 * a listener agrees with themselves. Its rating is kept apart (its id ends in "~again").
 */
export function withPieceRepeats(pieces: BenchEntry[], seed: number, count = 3, gap = 4): ListedPiece[] {
  const r = rng(seed ^ 0x5f3759df);
  const out: ListedPiece[] = [...pieces];
  const groups = [...new Set(pieces.map(groupOf))];
  const done = new Set<string>();
  for (let n = 0; n < count && groups.length > 0; n++) {
    const group = groups[n % groups.length]!;
    const members = out.filter((p) => groupOf(p) === group && !p.repeatOf);
    const candidates = members.slice(0, Math.max(0, members.length - gap)).filter((p) => !done.has(p.id));
    if (candidates.length === 0) continue;
    const pick = candidates[Math.floor(r() * candidates.length)]!;
    done.add(pick.id);
    const from = out.findIndex((p) => p.id === pick.id);
    const last = out.reduce((at, p, i) => (groupOf(p) === group ? i : at), from);
    const earliest = Math.min(last + 1, from + gap + 1);
    const at = earliest + Math.floor(r() * Math.max(1, last + 2 - earliest));
    out.splice(at, 0, { ...pick, id: `${pick.id}~again`, repeatOf: pick.id });
  }
  return out;
}

/** Groups stay together (so pieces answering the same request are heard one after another); inside a group the order is shuffled, so no method is always first. */
export function orderPieces(entries: BenchEntry[], seed: number): BenchEntry[] {
  const pieces = rateable(entries);
  const groups = [...new Set(pieces.map(groupOf))].sort();
  const r = rng(seed);
  return groups.flatMap((g) => {
    const a = pieces.filter((p) => groupOf(p) === g);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  });
}

/** A whole-number percentage (0 when there is nothing to count). */
export const percent = (done: number, total: number): number => (total > 0 ? Math.round((done / total) * 100) : 0);

export const ratedCount = (pieces: BenchEntry[], ratings: Record<string, Rating>): number => pieces.filter((p) => ratings[p.id] !== undefined).length;

const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Every piece with its rating (blank if not rated yet) and how it measured, as CSV for a spreadsheet or to send back. */
export function ratingsToCsv(entries: BenchEntry[], ratings: Record<string, Rating>, listed: ListedPiece[] = rateable(entries)): string {
  const head = ['file', 'request', 'task', 'method', 'model', 'option', 'title', 'interest_1to5', 'musicality_1to5', 'keep', 'notes', 'rule_errors', 'rule_warnings', 'sung_notes', 'sung_short_share', 'piano_notes', 'piano_short_share', 'hidden_repeat'];
  const rows = listed.map((e: ListedPiece) => {
    const r = ratings[e.id];
    return [e.file, groupOf(e), e.taskTitle, e.condition, e.model ?? 'Claude', e.option, e.title, r?.interest ?? '', r?.musicality ?? '', r?.keep ?? '', r?.notes ?? '', e.metrics.ruleErrors, e.metrics.ruleWarnings, e.metrics.sungNotes, e.metrics.sungShortShare, e.metrics.pianoNotes, e.metrics.pianoShortShare, e.repeatOf ? 'yes' : 'no'].map(csvCell).join(',');
  });
  return [head.join(','), ...rows].join('\n') + '\n';
}

const RATINGS_KEY = 'allegroscore.benchmark-ratings.v1';
const SEED_KEY = 'allegroscore.benchmark-seed.v1';
const BLIND_KEY = 'allegroscore.benchmark-blind.v1';

export function loadRatings(): Record<string, Rating> {
  try {
    const raw = localStorage.getItem(RATINGS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Rating>) : {};
  } catch {
    return {};
  }
}
export function saveRatings(r: Record<string, Rating>): void {
  localStorage.setItem(RATINGS_KEY, JSON.stringify(r));
}
/** One order per listener, remembered, so coming back later shows the pieces in the same order. */
export function loadSeed(): number {
  try {
    const saved = Number(localStorage.getItem(SEED_KEY));
    if (saved > 0) return saved;
    const seed = 1 + Math.floor(Math.random() * 1e9);
    localStorage.setItem(SEED_KEY, String(seed));
    return seed;
  } catch {
    return 1;
  }
}
export const loadBlind = (): boolean => { try { return localStorage.getItem(BLIND_KEY) !== 'off'; } catch { return true; } };
export const saveBlind = (on: boolean): void => { try { localStorage.setItem(BLIND_KEY, on ? 'on' : 'off'); } catch { /* the choice just is not remembered */ } };

/* ---------- pairwise preferences: "which would you rather hear again?" ---------- */

/** One choice between two pieces. `choice` is which one was preferred, or `tie`. */
export interface Preference { a: string; b: string; choice: 'a' | 'b' | 'tie'; at: string; /** A pair shown a second time, unlabelled, with the order swapped, to measure how consistent the listener is. */ repeat?: boolean }

const PREFS_KEY = 'allegroscore.benchmark-prefs.v1';
export function loadPrefs(): Preference[] {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '[]') as Preference[]; } catch { return []; }
}
export function savePrefs(p: Preference[]): void {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* the choices just are not remembered */ }
}

/** The method behind a piece, without the run or option, so repeats of one method count together. */
export const methodOf = (e: Pick<BenchEntry, 'condition'>): string => e.condition;

/**
 * Pairs to compare: within each request, pieces made by different methods, in a shuffled order that is the same for the same seed, which is first in each pair also shuffled.
 * At most `perGroup` pairs from each request, so no request dominates.
 */
export function pairsFor(entries: BenchEntry[], seed: number, perGroup = 8): [BenchEntry, BenchEntry][] {
  const pieces = rateable(entries);
  const r = rng(seed);
  const out: [BenchEntry, BenchEntry][] = [];
  for (const g of [...new Set(pieces.map(groupOf))].sort()) {
    const inGroup = pieces.filter((p) => groupOf(p) === g);
    const all: [BenchEntry, BenchEntry][] = [];
    for (let i = 0; i < inGroup.length; i++) for (let j = i + 1; j < inGroup.length; j++) if (methodOf(inGroup[i]!) !== methodOf(inGroup[j]!)) all.push(r() < 0.5 ? [inGroup[i]!, inGroup[j]!] : [inGroup[j]!, inGroup[i]!]);
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
    out.push(...all.slice(0, perGroup));
  }
  return out;
}

/** For each method: how many comparisons it was in and its share of wins (a tie counts half). Best first. */
export function winTable(entries: BenchEntry[], prefs: Preference[]): { method: string; n: number; wins: number; share: number }[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const t = new Map<string, { n: number; wins: number }>();
  const add = (e: BenchEntry | undefined, w: number) => { if (!e) return; const x = t.get(methodOf(e)) ?? { n: 0, wins: 0 }; x.n++; x.wins += w; t.set(methodOf(e), x); };
  for (const p of prefs) {
    const a = byId.get(p.a);
    const b = byId.get(p.b);
    add(a, p.choice === 'a' ? 1 : p.choice === 'tie' ? 0.5 : 0);
    add(b, p.choice === 'b' ? 1 : p.choice === 'tie' ? 0.5 : 0);
  }
  return [...t].map(([method, x]) => ({ method, n: x.n, wins: x.wins, share: x.n === 0 ? 0 : x.wins / x.n })).sort((x, y) => y.share - x.share || x.method.localeCompare(y.method));
}

export function prefsToCsv(entries: BenchEntry[], prefs: Preference[]): string {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const head = ['file_a', 'file_b', 'method_a', 'method_b', 'model_a', 'model_b', 'request', 'repeat', 'preferred'];
  const rows = prefs.map((p) => {
    const a = byId.get(p.a);
    const b = byId.get(p.b);
    return [a?.file ?? p.a, b?.file ?? p.b, a?.condition ?? '', b?.condition ?? '', a?.model ?? '', b?.model ?? '', a ? groupOf(a) : '', p.repeat ? 'yes' : 'no', p.choice === 'a' ? (a?.file ?? p.a) : p.choice === 'b' ? (b?.file ?? p.b) : 'tie'].map(csvCell).join(',');
  });
  return [head.join(','), ...rows].join('\n') + '\n';
}

/**
 * The pairs, with a few of them coming back later (order swapped, not labelled as repeats) so the listener's consistency can be measured. A repeat is placed well after its original.
 */
export function withRepeats(pairs: [BenchEntry, BenchEntry][], seed: number, count = 3, gap = 6): { pair: [BenchEntry, BenchEntry]; repeat: boolean }[] {
  const out = pairs.map((pair) => ({ pair, repeat: false }));
  if (pairs.length < gap + 2) return out;
  const r = rng(seed ^ 0x9e3779b9);
  const picks = [...Array(pairs.length - gap).keys()];
  for (let i = picks.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [picks[i], picks[j]] = [picks[j]!, picks[i]!]; }
  const chosen = picks.slice(0, Math.min(count, picks.length)).sort((x, y) => y - x);
  for (const idx of chosen) {
    const at = idx + gap + Math.floor(r() * Math.max(1, Math.min(gap, out.length - idx - gap)));
    out.splice(Math.min(out.length, at), 0, { pair: [pairs[idx]![1], pairs[idx]![0]], repeat: true });
  }
  return out;
}

/** How consistent the listener was: of the pairs heard twice, how many got the same winner both times (a tie both times counts as the same). */
export function consistency(prefs: Preference[]): { repeats: number; same: number } {
  const winner = (p: Preference) => (p.choice === 'a' ? p.a : p.choice === 'b' ? p.b : 'tie');
  let repeats = 0;
  let same = 0;
  for (const rep of prefs.filter((p) => p.repeat)) {
    const orig = prefs.find((p) => !p.repeat && ((p.a === rep.a && p.b === rep.b) || (p.a === rep.b && p.b === rep.a)));
    if (!orig) continue;
    repeats++;
    if (winner(orig) === winner(rep)) same++;
  }
  return { repeats, same };
}
