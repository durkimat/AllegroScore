import { staffKey } from './model';
import type { Measure, Score } from './model';
import { parseVoiceKey } from './model';

/**
 * Part extraction: a new score holding only some of the instruments, for printing or sharing a player's own part.
 * Bars keep their IDs, time, key, tempo, rehearsal marks, repeats and endings, so the extract lines up with the full score.
 * Passages (the composer's notes and decision log) are never carried over.
 */
export function extractParts(score: Score, partIds: string[], options: { title?: string } = {}): Score {
  const keep = score.parts.filter((p) => partIds.includes(p.id));
  if (keep.length === 0) throw new Error('Choose at least one instrument to extract.');
  const ids = new Set(keep.map((p) => p.id));
  const measures: Measure[] = score.measures.map((m) => {
    const voices: Measure['voices'] = {};
    for (const [key, events] of Object.entries(m.voices)) if (ids.has(parseVoiceKey(key).part)) voices[key] = events;
    const { clefs, ...rest } = m;
    const kept = clefs ? Object.fromEntries(Object.entries(clefs).filter(([k]) => keep.some((p) => p.staves.some((_, i) => staffKey(p.id, i) === k)))) : undefined;
    return { ...rest, voices, ...(kept && Object.keys(kept).length > 0 ? { clefs: kept } : {}) };
  });
  const { passages: _passages, ...base } = score;
  void _passages;
  return { ...base, title: options.title ?? (keep.length === 1 ? `${score.title} – ${keep[0]!.name}` : `${score.title} – ${keep.map((p) => p.name).join(', ')}`), parts: keep, measures };
}

export interface RestRun {
  /** 0-based bar indices, inclusive. Always at least two bars. */
  from: number;
  to: number;
}

/**
 * Runs of two or more bars in which a part is silent and nothing else needs to show (no tempo, key, time, clef change, rehearsal mark,
 * repeat start, system break; a run may end on a repeat end, double or final barline, or an ending). These can be printed as one
 * multi-bar rest with a number over it.
 */
export function multiRestRuns(score: Score, partId: string): RestRun[] {
  const part = score.parts.find((p) => p.id === partId);
  if (!part) return [];
  const silent = (m: Measure) => Object.entries(m.voices).every(([key, events]) => parseVoiceKey(key).part !== partId || events.every((e) => e.pitches.length === 0 && !e.text && !e.dynamic && !e.hairpin && !e.pedal));
  const interrupts = (m: Measure, first: boolean) =>
    !first && Boolean(m.time || m.key || m.tempo || m.rehearsal || m.repeatStart || m.systemBreak || m.pageBreak || m.ending?.role === 'start' || m.length !== undefined || (m.clefs && part.staves.some((_, i) => m.clefs![staffKey(partId, i)])));
  const closes = (m: Measure) => Boolean(m.repeatEnd || m.barline || (m.ending && m.ending.role !== 'start'));
  const runs: RestRun[] = [];
  let start = -1;
  const flush = (end: number) => {
    if (start >= 0 && end - start >= 1) runs.push({ from: start, to: end });
    start = -1;
  };
  score.measures.forEach((m, i) => {
    if (!silent(m) || m.length !== undefined) return flush(i - 1);
    if (start >= 0 && interrupts(m, false)) flush(i - 1);
    if (start < 0) {
      // A bar that changes the time, key, clef or tempo may still START a run (it shows once, then the rests).
      start = i;
    }
    if (closes(m)) flush(i);
  });
  flush(score.measures.length - 1);
  return runs;
}
