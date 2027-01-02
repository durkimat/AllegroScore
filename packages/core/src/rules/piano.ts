import { TICKS_PER_QUARTER } from '../duration';
import { eventTicks, parseVoiceKey, tempoAt, voiceKey } from '../model';
import type { Score } from '../model';
import { toMidi } from '../pitch';
import { soundOf } from '../sounds';
import { barStarts, noteName } from './context';
import type { RuleCheck, RuleConfig, RuleContext } from './types';

/** Keyboards played with one hand to each staff. An organ (pedals), accordion or harp is played differently. */
const HAND_SOUNDS = new Set(['piano', 'electric-piano', 'harpsichord', 'celesta']);
const HAND_NAMES = ['right hand', 'left hand'] as const;
/** The speed assumed when the score gives none, the same as playback uses. */
const DEFAULT_BPM = 100;

const handParts = (score: Score): Score['parts'] => score.parts.filter((p) => p.staves.length === 2 && HAND_SOUNDS.has(soundOf({ name: p.name, ...(p.sound ? { sound: p.sound } : {}) })));
/** True if there is anything for the hand rules to look at. */
export const hasKeyboardHands = (score: Score): boolean => handParts(score).length > 0;

interface Span { midi: number; start: number; end: number; bar: number; eventId: string; rolled: boolean }
/** What one hand strikes at one moment, and what it is still holding from before. */
interface Onset { t: number; bar: number; struck: Span[]; sounding: Span[] }
interface Hand { key: string; part: Score['parts'][number]; hand: 0 | 1; onsets: Onset[] }

/** The notes each hand of each keyboard part plays, from one bar before the range (so a jump into it is seen). A cross-staff note belongs to the hand of the staff it is drawn on. */
function hands(ctx: RuleContext): Hand[] {
  const { score } = ctx;
  const { starts } = barStarts(score);
  let first = 0;
  while (first + 1 < starts.length && starts[first + 1]! <= ctx.lo) first++;
  first = Math.max(0, first - 1);
  const out: Hand[] = [];
  for (const part of handParts(score)) {
    if (!ctx.involves(voiceKey({ part: part.id, staff: 0, voice: 1 }))) continue;
    const spans: [Span[], Span[]] = [[], []];
    const tied = new Map<string, Span>();
    for (let bar = first; bar < score.measures.length && starts[bar]! < ctx.hi; bar++) {
      for (const [key, events] of Object.entries(score.measures[bar]!.voices)) {
        const v = parseVoiceKey(key);
        if (v.part !== part.id) continue;
        let offset = 0;
        for (const e of events) {
          const len = eventTicks(e);
          if (e.grace || len === 0) continue;
          const start = starts[bar]! + offset;
          offset += len;
          if (e.cue) continue;
          for (const p of e.pitches) {
            const midi = toMidi(p);
            const id = `${key}:${midi}`;
            const before = tied.get(id);
            if (before && before.end === start) {
              before.end = start + len;
              if (!e.tieToNext) tied.delete(id);
              continue;
            }
            const span: Span = { midi, start, end: start + len, bar, eventId: e.id, rolled: e.ornament === 'arpeggio' };
            spans[(e.crossStaff ?? v.staff) === 0 ? 0 : 1].push(span);
            if (e.tieToNext) tied.set(id, span);
          }
        }
      }
    }
    for (const hand of [0, 1] as const) {
      const times = [...new Set(spans[hand].map((s) => s.start))].sort((a, b) => a - b);
      const onsets = times.map((t): Onset => {
        const struck = spans[hand].filter((s) => s.start === t);
        return { t, bar: struck[0]!.bar, struck, sounding: spans[hand].filter((s) => s.start <= t && t < s.end) };
      });
      out.push({ key: voiceKey({ part: part.id, staff: hand, voice: 1 }), part, hand, onsets });
    }
  }
  return out;
}

const num = (cfg: RuleConfig, key: string, fallback: number): number => {
  const v = cfg.params?.[key];
  return typeof v === 'number' ? v : fallback;
};
const inRange = (ctx: RuleContext, t: number) => t >= ctx.lo && t < ctx.hi;
const distinct = (spans: Span[]): number[] => [...new Set(spans.map((s) => s.midi))].sort((a, b) => a - b);
const ids = (spans: Span[]) => [...new Set(spans.map((s) => s.eventId))];
const where = (h: Hand, bar: number) => `m${bar + 1} ${h.part.id} ${HAND_NAMES[h.hand]}`;
const names = (midis: number[]) => midis.map(noteName).join(' ');
/** The interval between the outer notes, in the words a player would use for a stretch. */
const stretchName = (semitones: number) => (semitones <= 14 ? 'a ninth' : semitones <= 16 ? 'a tenth' : semitones <= 18 ? 'an eleventh' : semitones <= 19 ? 'a twelfth' : 'more than a twelfth');

export const handStretch: RuleCheck = (ctx, cfg) => {
  const comfortable = num(cfg, 'comfortable', 12);
  const maximum = num(cfg, 'maximum', 16);
  for (const h of hands(ctx)) {
    for (const o of h.onsets) {
      if (!inRange(ctx, o.t)) continue;
      const midis = distinct(o.sounding);
      const width = midis.at(-1)! - midis[0]!;
      const rolled = o.struck.every((s) => s.rolled);
      if (width <= (rolled ? maximum : comfortable)) continue;
      const tooWide = width > maximum && !rolled;
      const held = o.sounding.length > o.struck.length ? ', counting notes still held' : '';
      const advice = rolled ? 'even rolled this is a very wide chord' : tooWide ? 'most hands cannot reach this: roll it, move a note to the other hand, or leave one out' : 'only larger hands reach this comfortably';
      ctx.report(cfg, o.bar, [h.key], `${where(h, o.bar)}: ${names(midis)} is a stretch of ${stretchName(width)}${held}; ${advice}`, ids(o.sounding), tooWide ? cfg.severity : 'info');
    }
  }
};

export const notesPerHand: RuleCheck = (ctx, cfg) => {
  const most = num(cfg, 'most', 5);
  for (const h of hands(ctx)) {
    for (const o of h.onsets) {
      if (!inRange(ctx, o.t)) continue;
      const midis = distinct(o.sounding);
      if (midis.length < most) continue;
      const tooMany = midis.length > most && !o.struck.every((s) => s.rolled);
      ctx.report(cfg, o.bar, [h.key], `${where(h, o.bar)}: ${midis.length} notes at once (${names(midis)})${tooMany ? '; one hand cannot hold them all' : '; this uses every finger'}`, ids(o.sounding), tooMany ? cfg.severity : 'info');
    }
  }
};

const secondsBetween = (score: Score, a: Onset, b: Onset) => ((b.t - a.t) / TICKS_PER_QUARTER) * (60 / (tempoAt(score, a.bar) ?? DEFAULT_BPM));

export const handJump: RuleCheck = (ctx, cfg) => {
  const jump = num(cfg, 'jump', 12);
  const time = num(cfg, 'seconds', 0.25);
  for (const h of hands(ctx)) {
    for (let i = 1; i < h.onsets.length; i++) {
      const a = h.onsets[i - 1]!;
      const b = h.onsets[i]!;
      if (!inRange(ctx, b.t)) continue;
      const from = distinct(a.struck);
      const to = distinct(b.struck);
      // Both fit under one hand span: no need to move the arm.
      if (Math.max(from.at(-1)!, to.at(-1)!) - Math.min(from[0]!, to[0]!) <= 12) continue;
      // The nearer of the two edges is how far the hand has to travel (octaves stepping along move only a step).
      const distance = Math.min(Math.abs(to[0]! - from[0]!), Math.abs(to.at(-1)! - from.at(-1)!));
      const seconds = secondsBetween(ctx.score, a, b);
      if (!((distance > jump && seconds < time) || (distance > jump * 2 && seconds < time * 2))) continue;
      ctx.report(cfg, b.bar, [h.key], `${where(h, b.bar)}: jumps from ${names(from)} to ${names(to)} in ${seconds.toFixed(2)} seconds; hard to land cleanly at this speed`, [...ids(a.struck), ...ids(b.struck)]);
    }
  }
};

export const repeatedNotes: RuleCheck = (ctx, cfg) => {
  const run = num(cfg, 'run', 8);
  const single = num(cfg, 'singlePerSecond', 8);
  const chord = num(cfg, 'chordPerSecond', 6);
  for (const h of hands(ctx)) {
    let from = 0;
    for (let i = 1; i <= h.onsets.length; i++) {
      const first = h.onsets[from]!;
      const prev = h.onsets[i - 1]!;
      const cur = h.onsets[i];
      const limit = distinct(prev.struck).length === 1 ? single : chord;
      const fast = cur !== undefined && distinct(cur.struck).join() === distinct(prev.struck).join() && 1 / secondsBetween(ctx.score, prev, cur) > limit;
      if (fast) continue;
      const count = i - from;
      if (count >= run && inRange(ctx, prev.t)) {
        const rate = (count - 1) / secondsBetween(ctx.score, first, prev);
        ctx.report(cfg, first.bar, [h.key], `${where(h, first.bar)}: ${names(distinct(first.struck))} struck ${count} times at about ${Math.round(rate)} a second; very tiring for one hand`, h.onsets.slice(from, i).flatMap((o) => ids(o.struck)));
      }
      from = i;
    }
  }
};

export const fastRun: RuleCheck = (ctx, cfg) => {
  const limit = num(cfg, 'perSecond', 10);
  const run = num(cfg, 'run', 16);
  for (const h of hands(ctx)) {
    let from = 0;
    for (let i = 1; i <= h.onsets.length; i++) {
      const cur = h.onsets[i];
      // a hair of tolerance, so a passage written exactly at the limit is not flagged by rounding
      if (cur && 1 / secondsBetween(ctx.score, h.onsets[i - 1]!, cur) > limit + 0.01) continue;
      const passage = h.onsets.slice(from, i);
      from = i;
      // one note or chord struck over and over belongs to the repeated-notes rule
      if (passage.length < run || !passage.some((o) => inRange(ctx, o.t)) || new Set(passage.map((o) => distinct(o.struck).join())).size === 1) continue;
      const first = passage[0]!;
      const rate = (passage.length - 1) / secondsBetween(ctx.score, first, passage.at(-1)!);
      ctx.report(cfg, first.bar, [h.key], `${where(h, first.bar)}: ${passage.length} notes in a row at about ${Math.round(rate)} a second; a very fast run, for an advanced player`, passage.flatMap((o) => ids(o.struck)));
    }
  }
};

export const handCollision: RuleCheck = (ctx, cfg) => {
  const all = hands(ctx);
  for (const right of all.filter((h) => h.hand === 0)) {
    const left = all.find((h) => h.part === right.part && h.hand === 1)!;
    const times = [...new Set([...right.onsets, ...left.onsets].map((o) => o.t))].sort((a, b) => a - b);
    const at = (h: Hand, t: number) => h.onsets.flatMap((o) => o.sounding).filter((s, i, list) => s.start <= t && t < s.end && list.indexOf(s) === i);
    const said = new Set<string>();
    for (const t of times) {
      if (!inRange(ctx, t)) continue;
      const r = at(right, t);
      const l = at(left, t);
      if (r.length === 0 || l.length === 0) continue;
      const bar = [...r, ...l].find((s) => s.start === t)!.bar;
      const shared = r.filter((x) => l.some((y) => y.midi === x.midi));
      const kind = shared.length > 0 ? 'same' : Math.min(...r.map((s) => s.midi)) < Math.max(...l.map((s) => s.midi)) ? 'cross' : undefined;
      if (!kind || said.has(`${bar}${kind}`)) continue;
      said.add(`${bar}${kind}`);
      const message = kind === 'same' ? `both hands need ${names(distinct(shared))} at the same time` : 'the hands cross or overlap; playable if meant, awkward if not';
      ctx.report(cfg, bar, [right.key, left.key], `m${bar + 1} ${right.part.id}: ${message}`, ids([...r, ...l]), kind === 'same' ? cfg.severity : 'info');
    }
  }
};
