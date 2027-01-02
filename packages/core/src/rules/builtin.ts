import { keyAt, measureLength } from '../model';
import type { Score } from '../model';
import { fastRun, handCollision, handJump, handStretch, hasKeyboardHands, notesPerHand, repeatedNotes } from './piano';
import { TYPE_ORDER, VOICE_RANGES, barStarts, noteName } from './context';
import type { LineNote, LinePair, ParamValue, RuleCheck, RuleConfig, Severity } from './types';

const num = (cfg: RuleConfig, key: string, fallback: number): number => {
  const v: ParamValue | undefined = cfg.params?.[key];
  return typeof v === 'number' ? v : fallback;
};
const flag = (cfg: RuleConfig, key: string): boolean => cfg.params?.[key] === true;

const INTERVAL_NAMES = ['unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'];
const isPerfect = (i: number) => i === 0 || i === 7;

/**
 * Two lines moving together by the same perfect interval. A unison or octave that two lines keep moving together for `doublingRun` moves in a row is a
 * doubling (one line sung by two voices), reported once as a warning for the composer to accept or change; anything else is reported as before.
 */
const parallelPerfects: RuleCheck = (ctx, cfg) => {
  const doublingRun = num(cfg, 'doublingRun', 3);
  const mild: Severity = cfg.severity === 'error' ? 'warning' : cfg.severity;
  for (const pair of ctx.pairs()) {
    let run: LinePair['motions'] = [];
    const flush = () => {
      if (run.length === 0) return;
      if (doublingRun > 0 && run.length >= doublingRun) {
        const first = run[0]!;
        const last = run.at(-1)!;
        const bar0 = Math.max(first.cur.a.bar, first.cur.b.bar);
        const bar1 = Math.max(last.cur.a.bar, last.cur.b.bar);
        const kind = first.cur.a.midi === first.cur.b.midi ? 'unison' : 'octaves';
        ctx.report(cfg, bar1, [pair.upper.key, pair.lower.key], `m${bar0 + 1}${bar1 > bar0 ? `-${bar1 + 1}` : ''} ${pair.upper.part}/${pair.lower.part}: double each other in ${kind} for ${run.length + 1} notes. Fine if you mean it as a doubling; otherwise the two parts lose their independence`, run.flatMap((m) => [m.cur.a.eventId, m.cur.b.eventId]).concat([first.prev.a.eventId, first.prev.b.eventId]), mild);
      } else {
        for (const { prev, cur } of run) {
          const bar = Math.max(cur.a.bar, cur.b.bar);
          ctx.report(cfg, bar, [pair.upper.key, pair.lower.key], `m${bar + 1} ${pair.upper.part}/${pair.lower.part}: parallel ${(prev.a.midi - prev.b.midi) % 12 === 0 ? 'octaves' : 'fifths'} (${noteName(prev.a.midi)}-${noteName(prev.b.midi)} to ${noteName(cur.a.midi)}-${noteName(cur.b.midi)})`, [prev.a.eventId, prev.b.eventId, cur.a.eventId, cur.b.eventId]);
        }
      }
      run = [];
    };
    for (const motion of pair.motions) {
      const { prev, cur, t } = motion;
      if (t < ctx.lo || t >= ctx.hi) { flush(); continue; }
      const i0 = Math.abs(prev.a.midi - prev.b.midi) % 12;
      const i1 = Math.abs(cur.a.midi - cur.b.midi) % 12;
      const da = Math.sign(cur.a.midi - prev.a.midi);
      const db = Math.sign(cur.b.midi - prev.b.midi);
      const similar = da !== 0 && da === db;
      const parallel = similar && isPerfect(i0) && i0 === i1 && (cur.a.midi - cur.b.midi) % 12 === (prev.a.midi - prev.b.midi) % 12;
      if (!parallel) { flush(); continue; }
      const octave = i1 === 0;
      const last = run.at(-1);
      const continues = last !== undefined && last.cur.a === prev.a && last.cur.b === prev.b;
      if (!octave) { flush(); run = [motion]; flush(); continue; } // fifths are never a doubling
      if (!continues) flush();
      run.push(motion);
    }
    flush();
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

/** Crossing and spacing are about the notes of two voices that face each other: the bottom of the upper one and the top of the lower one. */
const facing = (pair: LinePair): boolean => pair.upper.split !== 'top' && pair.lower.split !== 'bottom';

const voiceCrossing: RuleCheck = (ctx, cfg) => {
  for (const pair of ctx.pairs()) {
    if (!facing(pair)) continue;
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
    if (!facing(pair) || !upper.type || !lower.type || lower.type === 'B' || TYPE_ORDER.indexOf(lower.type) !== TYPE_ORDER.indexOf(upper.type) + 1) continue;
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

/** Pitch class of the key's leading tone (a semitone below the tonic; in minor this is the raised seventh). */
function leadingTonePc(score: Score, bar: number): number {
  const key = keyAt(score, bar);
  const majorTonic = (((key.fifths * 7) % 12) + 12) % 12;
  const tonic = key.mode === 'minor' ? (majorTonic + 9) % 12 : majorTonic;
  return (tonic + 11) % 12;
}

/**
 * The leading tone wants to go up to the tonic. Flags a leading tone that leaps away (other than an inner voice dropping a third to the dominant).
 * Stepping down through it in a passing line is fine, and so is ending on it.
 */
const leadingToneResolution: RuleCheck = (ctx, cfg) => {
  for (const line of ctx.lines) {
    if (line.polyphonic || !ctx.involves(line.key)) continue;
    for (let k = 0; k + 1 < line.notes.length; k++) {
      const n = line.notes[k]!;
      const next = line.notes[k + 1]!;
      if (n.start < ctx.lo || n.start >= ctx.hi || next.start !== n.end) continue; // only when the next note follows straight away
      if (((n.midi % 12) + 12) % 12 !== leadingTonePc(ctx.score, n.bar)) continue;
      const step = next.midi - n.midi;
      const inner = line.type === 'A' || line.type === 'T';
      const ok = step === 1 || Math.abs(step) <= 2 || (inner && step === -4);
      if (!ok) {
        ctx.report(cfg, n.bar, [line.key], `m${n.bar + 1} ${line.part}: the leading tone ${noteName(n.midi)} leaps to ${noteName(next.midi)}; it should go up to the tonic (an inner voice may drop to the dominant)`, [n.eventId, next.eventId]);
      }
    }
  }
};

/** Two voices sounding the leading tone together (doubling it makes both want to resolve up to the same note). */
const doubledLeadingTone: RuleCheck = (ctx, cfg) => {
  const seen = new Set<string>();
  for (const pair of ctx.pairs()) {
    for (const m of pair.moments) {
      if (!m.a || !m.b || m.t < ctx.lo || m.t >= ctx.hi) continue;
      const bar = Math.max(m.a.bar, m.b.bar);
      const lt = leadingTonePc(ctx.score, bar);
      if (((m.a.midi % 12) + 12) % 12 !== lt || ((m.b.midi % 12) + 12) % 12 !== lt) continue;
      if (m.a.start !== m.t && m.b.start !== m.t) continue; // report where it begins, not for every moment it lasts
      const id = `${m.a.eventId}|${m.b.eventId}`;
      if (seen.has(id)) continue;
      seen.add(id);
      ctx.report(cfg, bar, [pair.upper.key, pair.lower.key], `m${bar + 1} ${pair.upper.part}/${pair.lower.part}: the leading tone is doubled (${noteName(m.a.midi)} and ${noteName(m.b.midi)})`, [m.a.eventId, m.b.eventId]);
    }
  }
};

const DISSONANT = new Set([1, 2, 6, 10, 11]);

/**
 * A note held (or tied) over a change in another voice on a strong beat, which then clashes with it, is a suspension and should step down.
 * Flags a held dissonance that stays, leaps, or rises instead. Dissonances on weak beats (passing and neighbour notes) are not judged here.
 */
const suspensionResolution: RuleCheck = (ctx, cfg) => {
  const { starts } = barStarts(ctx.score);
  const strong = (bar: number, t: number) => {
    const len = measureLength(ctx.score, bar);
    const into = t - starts[bar]!;
    return into === 0 || (len % 1920 === 0 && into % (len / 2) === 0);
  };
  // One finding for each held note, naming everything it clashes with: not one for every other part.
  const found = new Map<string, { bar: number; keys: Set<string>; part: string; held: LineNote; next: LineNote; against: number[] }>();
  for (const pair of ctx.pairs()) {
    const lowest = ctx.outer.at(-1) ?? ctx.usable.at(-1);
    for (const m of pair.moments) {
      if (!m.a || !m.b || m.t < ctx.lo || m.t >= ctx.hi) continue;
      const bar = Math.max(m.a.bar, m.b.bar);
      if (!strong(bar, m.t)) continue;
      // exactly one voice is held from before; the other has just arrived
      const heldUpper = m.a.start < m.t && m.b.start === m.t;
      const heldLower = m.b.start < m.t && m.a.start === m.t;
      if (heldUpper === heldLower) continue;
      const iv = Math.abs(m.a.midi - m.b.midi) % 12;
      const dissonant = DISSONANT.has(iv) || (iv === 5 && pair.lower === lowest);
      if (!dissonant) continue;
      const held = heldUpper ? m.a : m.b;
      const line = heldUpper ? pair.upper : pair.lower;
      const next = line.notes.find((n) => n.start === held.end);
      if (!next) continue; // the line ends or rests: nothing to judge
      const step = next.midi - held.midi;
      if (step < -2 || step > -1) {
        const id = `${line.key}|${held.start}|${held.midi}`;
        const f = found.get(id) ?? { bar, keys: new Set<string>(), part: line.part, held, next, against: [] };
        f.keys.add(pair.upper.key).add(pair.lower.key);
        const other = heldUpper ? m.b.midi : m.a.midi;
        if (!f.against.includes(other)) f.against.push(other);
        found.set(id, f);
      }
    }
  }
  for (const f of found.values()) {
    const against = f.against.sort((a, b) => a - b).map(noteName).join(' and ');
    ctx.report(cfg, f.bar, [...f.keys], `m${f.bar + 1} ${f.part}: ${noteName(f.held.midi)} is held into a dissonance with ${against} but then goes to ${noteName(f.next.midi)}; a suspension should resolve down by step`, [f.held.eventId, f.next.eventId]);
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
  'leading-tone': leadingToneResolution,
  'doubled-leading-tone': doubledLeadingTone,
  'suspension-resolution': suspensionResolution,
  'piano-hand-stretch': handStretch,
  'piano-notes-per-hand': notesPerHand,
  'piano-hand-jump': handJump,
  'piano-repeated-notes': repeatedNotes,
  'piano-hand-collision': handCollision,
  'piano-fast-run': fastRun,
};

/** Rules that are only worth mentioning when the score has something for them to look at. */
export const BUILTIN_NEEDS: Record<string, (score: Score) => boolean> = Object.fromEntries(
  ['piano-hand-stretch', 'piano-notes-per-hand', 'piano-hand-jump', 'piano-repeated-notes', 'piano-hand-collision', 'piano-fast-run'].map((id) => [id, hasKeyboardHands]),
);
