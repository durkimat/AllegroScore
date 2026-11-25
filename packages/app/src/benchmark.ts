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
export const groupOf = (e: Pick<BenchEntry, 'task' | 'promptId'> & { condition?: string }): string => `${e.task}-${e.promptId}${e.condition?.startsWith('F') ? ' briefs' : ''}`;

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
export function ratingsToCsv(entries: BenchEntry[], ratings: Record<string, Rating>): string {
  const head = ['file', 'request', 'task', 'method', 'model', 'option', 'title', 'interest_1to5', 'musicality_1to5', 'keep', 'notes', 'rule_errors', 'rule_warnings', 'sung_notes', 'sung_short_share', 'piano_notes', 'piano_short_share'];
  const rows = rateable(entries).map((e) => {
    const r = ratings[e.id];
    return [e.file, groupOf(e), e.taskTitle, e.condition, e.model ?? 'Claude', e.option, e.title, r?.interest ?? '', r?.musicality ?? '', r?.keep ?? '', r?.notes ?? '', e.metrics.ruleErrors, e.metrics.ruleWarnings, e.metrics.sungNotes, e.metrics.sungShortShare, e.metrics.pianoNotes, e.metrics.pianoShortShare].map(csvCell).join(',');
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
