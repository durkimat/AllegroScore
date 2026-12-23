// Redrawing a long score one line at a time. The line breaks come from a full layout and are then kept: after an edit only the lines whose
// bars changed are engraved again, each with a little of the music either side so that it looks as it would in the full score.
import { clefAt, keyAt, parseVoiceKey, sliceScore, timeAt } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';

/** The bars of one line of the drawing, 0-based and inclusive. */
export interface Line {
  from: number;
  to: number;
}

/** Stretches of bars joined by a mark that starts in one and ends in another (slur, hairpin, pedal, octave line, tie, glissando). */
export type Span = [from: number, to: number];

export function spans(score: Score): Span[] {
  const out: Span[] = [];
  const open = new Map<string, number>();
  const start = (key: string, bar: number) => open.set(key, bar);
  const stop = (key: string, bar: number) => {
    const from = open.get(key);
    if (from !== undefined && from < bar) out.push([from, bar]);
    open.delete(key);
  };
  score.measures.forEach((m, bar) => {
    for (const [voice, events] of Object.entries(m.voices)) {
      for (const e of events) {
        // ties and glissandi join this note to the next one, which is at most a bar further on
        if (open.has(`next ${voice}`)) stop(`next ${voice}`, bar);
        if (e.slurStop) stop(`slur ${voice}`, bar);
        if (e.slur2Stop) stop(`slur2 ${voice}`, bar);
        if (e.hairpin) stop(`hairpin ${voice}`, bar);
        if (e.pedal) stop(`pedal ${parseVoiceKey(voice).part}`, bar);
        if (e.slurStart) start(`slur ${voice}`, bar);
        if (e.slur2Start) start(`slur2 ${voice}`, bar);
        if (e.hairpin === 'cresc' || e.hairpin === 'dim') start(`hairpin ${voice}`, bar);
        if (e.pedal === 'start' || e.pedal === 'change') start(`pedal ${parseVoiceKey(voice).part}`, bar);
        if (e.ottava) start(`ottava ${voice}`, bar);
        if (e.ottavaStop) stop(`ottava ${voice}`, bar);
        if (e.tieToNext || e.gliss) start(`next ${voice}`, bar);
      }
    }
  });
  return out;
}

/** The bars to engrave in order to draw one line: a bar either side, stretched to take in both ends of any mark that crosses into them. */
export function context(score: Score, line: Line, joined: Span[]): Line {
  const near = { from: Math.max(0, line.from - 1), to: Math.min(score.measures.length - 1, line.to + 1) };
  let { from, to } = near;
  for (const [a, b] of joined) {
    if (b < near.from || a > near.to) continue;
    from = Math.min(from, a);
    to = Math.max(to, b);
  }
  return { from, to };
}

/**
 * A small score that engraves `line` as a line of its own, between its context. `offset` is the bar of the full score that its first bar is,
 * and `firstBarNumber` keeps the printed bar numbers right.
 */
export function lineScore(score: Score, line: Line, joined: Span[]): { score: Score; offset: number; firstBarNumber: number } {
  const { from, to } = context(score, line, joined);
  const slice = sliceScore(score, { fromMeasure: from, toMeasure: to, carryTempo: from === 0 });
  const measures = slice.measures.map((m, i) => (i + from === line.from || i + from === line.to + 1 ? { ...m, systemBreak: true } : m));
  const pickup = score.measures[0]!.length !== undefined;
  return { score: { ...slice, measures }, offset: from, firstBarNumber: pickup ? from : from + 1 };
}

/** Everything that decides how a line looks. Bars are compared as objects: an edit replaces the bars it changes and keeps the others. */
export function lineKey(score: Score, line: Line, joined: Span[]): unknown[] {
  const { from, to } = context(score, line, joined);
  const clefs = score.parts.flatMap((p) => p.staves.map((_, i) => clefAt(score, p.id, i, from)));
  const key = keyAt(score, from);
  const time = timeAt(score, from);
  return [line.from - from, line.to - from, from, to === score.measures.length - 1, `${key.fifths} ${key.mode} ${time.beats}/${time.beatType} ${clefs.join()}`, ...score.measures.slice(from, to + 1)];
}

export const sameKey = (a: unknown[], b: unknown[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** A line as it was last drawn. */
export interface DrawnLine extends Line {
  key: unknown[];
}

const breaks = (score: Score): string => score.measures.filter((m) => m.systemBreak).map((m) => m.id).join(' ');

export interface PlannedLine extends DrawnLine {
  old?: number;
  /** It has more bars than before, so it may no longer fit on one line. */
  grew?: boolean;
  /** It has fewer bars than before, so it may now fit beside a neighbour. */
  shrank?: boolean;
}

/**
 * The lines of `score`, keeping the breaks of the drawing of `before`; `old` says which earlier line can be shown as it is (undefined: it must
 * be engraved again). Returns undefined when the whole score should be laid out afresh: the parts or the composer's own line breaks changed, or
 * so much changed that one full layout is quicker.
 */
export function replan(before: Score, drawn: DrawnLine[], score: Score): PlannedLine[] | undefined {
  if (before.parts !== score.parts || drawn.length === 0 || score.measures.length === 0 || breaks(before) !== breaks(score)) return undefined;
  const at = new Map(score.measures.map((m, i) => [m.id, i]));
  // each old line now starts at the first of its bars that is still there; bars added at the end join the last line
  const starts: { from: number; old: number }[] = [];
  drawn.forEach((line, old) => {
    for (let i = line.from; i <= line.to; i++) {
      const from = at.get(before.measures[i]!.id);
      if (from === undefined) continue;
      if (starts.length === 0 || from > starts.at(-1)!.from) starts.push({ from, old });
      return;
    }
  });
  if (starts.length === 0) return undefined;
  starts[0]!.from = 0;
  const joined = spans(score);
  let changed = 0;
  const lines = starts.map(({ from, old }, i) => {
    const line = { from, to: (starts[i + 1]?.from ?? score.measures.length) - 1 };
    const key = lineKey(score, line, joined);
    const same = sameKey(key, drawn[old]!.key);
    if (!same) changed++;
    const more = line.to - line.from - (drawn[old]!.to - drawn[old]!.from);
    return { ...line, key, ...(same ? { old } : {}), ...(more > 0 ? { grew: true } : {}), ...(more < 0 ? { shrank: true } : {}) };
  });
  return changed > Math.max(3, lines.length / 4) ? undefined : lines;
}
