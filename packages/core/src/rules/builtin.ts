import { TYPE_ORDER, VOICE_RANGES, noteName } from './context';
import type { ParamValue, RuleCheck, RuleConfig } from './types';

const num = (cfg: RuleConfig, key: string, fallback: number): number => {
  const v: ParamValue | undefined = cfg.params?.[key];
  return typeof v === 'number' ? v : fallback;
};
const flag = (cfg: RuleConfig, key: string): boolean => cfg.params?.[key] === true;

const INTERVAL_NAMES = ['unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'];
const isPerfect = (i: number) => i === 0 || i === 7;

/** Two lines moving together by the same perfect interval. */
const parallelPerfects: RuleCheck = (ctx, cfg) => {
  for (const pair of ctx.pairs()) {
    for (const { prev, cur, t } of pair.motions) {
      if (t < ctx.lo || t >= ctx.hi) continue;
      const i0 = Math.abs(prev.a.midi - prev.b.midi) % 12;
      const i1 = Math.abs(cur.a.midi - cur.b.midi) % 12;
      const da = Math.sign(cur.a.midi - prev.a.midi);
      const db = Math.sign(cur.b.midi - prev.b.midi);
      const similar = da !== 0 && da === db;
      if (similar && isPerfect(i0) && i0 === i1 && (cur.a.midi - cur.b.midi) % 12 === (prev.a.midi - prev.b.midi) % 12) {
        const bar = Math.max(cur.a.bar, cur.b.bar);
        ctx.report(cfg, bar, [pair.upper.key, pair.lower.key], `m${bar + 1} ${pair.upper.part}/${pair.lower.part}: parallel ${i1 === 7 ? 'fifths' : 'octaves'} (${noteName(prev.a.midi)}-${noteName(prev.b.midi)} to ${noteName(cur.a.midi)}-${noteName(cur.b.midi)})`, [prev.a.eventId, prev.b.eventId, cur.a.eventId, cur.b.eventId]);
      }
    }
  }
};

/** The outer voices moving the same way into a perfect interval, with a leap in the upper voice. */
const hiddenPerfects: RuleCheck = (ctx, cfg) => {
  for (const pair of ctx.pairs()) {
    if (!(ctx.outer.includes(pair.upper) && ctx.outer.includes(pair.lower))) continue;
    for (const { prev, cur, t } of pair.motions) {
      if (t < ctx.lo || t >= ctx.hi) continue;
      const i0 = Math.abs(prev.a.midi - prev.b.midi) % 12;
      const i1 = Math.abs(cur.a.midi - cur.b.midi) % 12;
      const da = Math.sign(cur.a.midi - prev.a.midi);
      const db = Math.sign(cur.b.midi - prev.b.midi);
      if (da !== 0 && da === db && isPerfect(i1) && !isPerfect(i0) && Math.abs(cur.a.midi - prev.a.midi) > 2) {
        const bar = Math.max(cur.a.bar, cur.b.bar);
        ctx.report(cfg, bar, [pair.upper.key, pair.lower.key], `m${bar + 1} ${pair.upper.part}/${pair.lower.part}: hidden ${i1 === 7 ? 'fifth' : 'octave'} in the outer voices (both move the same way into ${INTERVAL_NAMES[i1]})`, [cur.a.eventId, cur.b.eventId]);
      }
    }
  }
};

const voiceCrossing: RuleCheck = (ctx, cfg) => {
  for (const pair of ctx.pairs()) {
    for (const m of pair.moments) {
      if (!m.a || !m.b || m.t < ctx.lo || m.t >= ctx.hi) continue;
      if ((pair.upper.type !== undefined || pair.lower.type !== undefined) && m.a.midi < m.b.midi && m.a.start === m.t) {
        ctx.report(cfg, m.a.bar, [pair.upper.key, pair.lower.key], `m${m.a.bar + 1} ${pair.upper.part}/${pair.lower.part}: voices cross (${noteName(m.a.midi)} is below ${noteName(m.b.midi)})`, [m.a.eventId, m.b.eventId]);
      }
    }
  }
};

const voiceSpacing: RuleCheck = (ctx, cfg) => {
  const maxGap = num(cfg, 'maxGap', 12);
  for (const pair of ctx.pairs()) {
    const { upper, lower } = pair;
    if (!upper.type || !lower.type || lower.type === 'B' || TYPE_ORDER.indexOf(lower.type) !== TYPE_ORDER.indexOf(upper.type) + 1) continue;
    for (const m of pair.moments) {
      if (!m.a || !m.b || m.t < ctx.lo || m.t >= ctx.hi) continue;
      if (m.a.midi - m.b.midi > maxGap && (m.a.start === m.t || m.b.start === m.t)) {
        const bar = Math.max(m.a.bar, m.b.bar);
        ctx.report(cfg, bar, [upper.key, lower.key], `m${bar + 1} ${upper.part}/${lower.part}: more than an octave apart (${m.a.midi - m.b.midi} semitones)`, [m.a.eventId, m.b.eventId]);
      }
    }
  }
};

const voiceRange: RuleCheck = (ctx, cfg) => {
  const tol = num(cfg, 'tolerance', 0);
  for (const line of ctx.lines) {
    if (!line.type || !ctx.involves(line.key)) continue;
    const [low, high] = VOICE_RANGES[line.type];
    for (const n of line.notes) {
      if (n.start < ctx.lo || n.start >= ctx.hi) continue;
      if (n.midi < low - tol || n.midi > high + tol) {
        ctx.report(cfg, n.bar, [line.key], `m${n.bar + 1} ${line.part}: ${noteName(n.midi)} is outside the usual ${line.type} range (${noteName(low)}-${noteName(high)})`, [n.eventId]);
      }
    }
  }
};

const melodicLeap: RuleCheck = (ctx, cfg) => {
  const max = num(cfg, 'maxLeap', 12);
  for (const line of ctx.lines) {
    if (line.polyphonic || !ctx.involves(line.key)) continue;
    for (let k = 1; k < line.notes.length; k++) {
      const p = line.notes[k - 1]!;
      const n = line.notes[k]!;
      if (n.start < ctx.lo || n.start >= ctx.hi) continue;
      const leap = Math.abs(n.midi - p.midi);
      let why: string | undefined;
      if (leap > max) why = `a leap of ${leap} semitones is larger than an octave`;
      else if (leap === 6 && flag(cfg, 'warnTritone')) why = `a tritone leap (${noteName(p.midi)} to ${noteName(n.midi)}) is awkward to sing and hear`;
      else if ((leap === 10 || leap === 11) && flag(cfg, 'warnSevenths')) why = `a leap of a seventh (${noteName(p.midi)} to ${noteName(n.midi)}) is awkward`;
      if (why) ctx.report(cfg, n.bar, [line.key], `m${n.bar + 1} ${line.part}: ${why}`, [p.eventId, n.eventId]);
    }
  }
};

/** An experimental heuristic: a line that sits on one note for a long run can feel static. */
const staticLine: RuleCheck = (ctx, cfg) => {
  const minRun = num(cfg, 'minRun', 5);
  for (const line of ctx.lines) {
    if (line.polyphonic || !ctx.involves(line.key)) continue;
    let run = 1;
    for (let k = 1; k <= line.notes.length; k++) {
      if (k < line.notes.length && line.notes[k]!.midi === line.notes[k - 1]!.midi) {
        run++;
        continue;
      }
      if (run >= minRun) {
        const first = line.notes[k - run]!;
        if (first.start >= ctx.lo && first.start < ctx.hi) {
          ctx.report(cfg, first.bar, [line.key], `m${first.bar + 1} ${line.part}: the note ${noteName(first.midi)} is repeated ${run} times in a row; the line may feel static`, line.notes.slice(k - run, k).map((n) => n.eventId));
        }
      }
      run = 1;
    }
  }
};

export const BUILTIN_CHECKS: Record<string, RuleCheck> = {
  'parallel-perfects': parallelPerfects,
  'hidden-perfects': hiddenPerfects,
  'voice-range': voiceRange,
  'melodic-leap': melodicLeap,
  'voice-spacing': voiceSpacing,
  'voice-crossing': voiceCrossing,
  'static-line': staticLine,
};
