import { TICKS_PER_QUARTER, eventTicks, keyAt, looseSlurs, measureLength, parseVoiceKey, soundOf, stepPitch, tempoAt, toMidi } from '@allegroscore/core';
import type { Pitch, Measure, Score, ScoreEvent } from '@allegroscore/core';
import { vowelOf } from './vowels';
import type { Vowel } from './vowels';

/** One sounding note, ready to be played or written to a MIDI file. Times are in seconds from the start of playback. */
export interface PlaybackNote {
  /** The score event this note comes from (ornament and tie pieces share the main note's ID), for highlighting. */
  eventId: string;
  partId: string;
  sound: string;
  staff: number;
  voice: number;
  midi: number;
  startSec: number;
  endSec: number;
  /** 1-127. */
  velocity: number;
  /** For singers with words: the vowel of the syllable being sung (only when `vowels` is asked for). */
  vowel?: Vowel;
  /** Where it sits between the speakers: -1 left, 0 centre (also when absent), 1 right. */
  pan?: number;
  /** Position in the unrolled (as played) timeline, in ticks of 960 per quarter. */
  startTick: number;
  endTick: number;
  /** The score bar (0-based) this note starts in. */
  bar: number;
}

export interface Playback {
  notes: PlaybackNote[];
  totalSeconds: number;
  /** Bars in the order they are played (repeats unrolled), with the time each starts. */
  bars: { bar: number; startSec: number; startTick: number }[];
  /** Tempo changes in the played timeline (ticks and BPM, before any tempo scaling). */
  tempos: { tick: number; bpm: number }[];
  /** Total length in ticks of the played timeline. */
  totalTicks: number;
}

export interface PlaybackOptions {
  /** Play only bars `fromBar..toBar` (0-based, inclusive) once through, ignoring repeats. */
  fromBar?: number;
  toBar?: number;
  /** 1 = as written, 0.5 = half speed. */
  tempoScale?: number;
  /** Tempo to use when the score gives none. */
  defaultBpm?: number;
  /** Only these parts sound (for mute/solo). Default: all. */
  parts?: string[];
  /** Give sung notes the vowel of their words, so the choir can follow the text. */
  vowels?: boolean;
}

const DYNAMIC_VELOCITY = { ppp: 24, pp: 36, p: 50, mp: 63, mf: 76, f: 92, ff: 108, fff: 120, fp: 100, sfz: 118 } as const;
const DEFAULT_VELOCITY: number = DYNAMIC_VELOCITY.mf;
const clampVel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));

/* ---------------------------------------------------------------------------------------------- */
/* 1. Which bars are played, in what order (repeats and numbered endings)                           */
/* ---------------------------------------------------------------------------------------------- */

function endingNumbers(numbers: string): number[] {
  return numbers.split(/[,\s]+/).map((s) => Number(s.replace(/\./g, ''))).filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * The order bars are played. Repeat signs send playback back to the last repeat start (or the beginning) once; numbered endings
 * ("1." "2.") play only on their own pass. With `from`/`to`, a plain run through that range.
 */
/** The highest ending number of the repeat that the bar's ending belongs to. */
function lastEnding(score: Score, bar: number): number {
  let high = 2;
  for (let j = bar; j < score.measures.length && score.measures[j]!.ending; j++) high = Math.max(high, ...endingNumbers(score.measures[j]!.ending!.numbers));
  return high;
}

export function playOrder(score: Score, from?: number, to?: number): number[] {
  const n = score.measures.length;
  if (from !== undefined || to !== undefined) {
    const a = Math.max(0, from ?? 0);
    const b = Math.min(n - 1, to ?? n - 1);
    return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  }
  const order: number[] = [];
  const passes = new Map<number, number>();
  let start = 0;
  let i = 0;
  let guard = 0;
  // after a D.C. or D.S.: repeats are not taken again, and the last ending is the one played
  let jumped: Measure['jump'] | undefined;
  while (i < n && guard++ < n * 50 + 100) {
    const m = score.measures[i]!;
    if (m.repeatStart) start = i;
    const pass = jumped ? lastEnding(score, i) : (passes.get(start) ?? 0) + 1;
    if (m.ending && m.ending.role !== 'stop' && !endingNumbers(m.ending.numbers).includes(pass)) {
      // This ending is not for the current pass: skip to just after its last bar.
      let j = i;
      while (j < n - 1 && !(score.measures[j]!.ending && score.measures[j]!.ending!.role !== 'start')) j++;
      i = j + 1;
      continue;
    }
    order.push(i);
    if (jumped) {
      if (jumped.endsWith('fine') && m.fine) break;
      if (jumped.endsWith('coda') && m.toCoda) {
        const coda = score.measures.findIndex((x, k) => k > i && x.coda);
        if (coda >= 0) {
          i = coda;
          continue;
        }
      }
    }
    if (m.repeatEnd && !jumped) {
      const done = passes.get(start) ?? 0;
      if (done < 1) {
        passes.set(start, done + 1);
        i = start;
        continue;
      }
      passes.delete(start);
      start = i + 1;
    }
    if (m.jump && !jumped) {
      jumped = m.jump;
      const segno = score.measures.findIndex((x) => x.segno);
      // a D.S. with no segno to go to goes to the beginning, like a D.C.
      i = m.jump.startsWith('ds') && segno >= 0 ? segno : 0;
      start = i;
      continue;
    }
    i++;
  }
  return order;
}

/* ---------------------------------------------------------------------------------------------- */
/* 2. Time: ticks to seconds, with tempo changes and fermata pauses                                  */
/* ---------------------------------------------------------------------------------------------- */

interface TimeMap {
  toSec(tick: number): number;
  baseSec(tick: number): number;
}

function makeTimeMap(tempos: { tick: number; bpm: number }[], pauses: { tick: number; extra: number }[]): TimeMap {
  const bps = [...tempos].sort((a, b) => a.tick - b.tick);
  const cum: number[] = [0];
  for (let i = 1; i < bps.length; i++) cum[i] = cum[i - 1]! + ((bps[i]!.tick - bps[i - 1]!.tick) / TICKS_PER_QUARTER) * (60 / bps[i - 1]!.bpm);
  const baseSec = (tick: number): number => {
    let lo = 0;
    let hi = bps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (bps[mid]!.tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    return cum[lo]! + ((tick - bps[lo]!.tick) / TICKS_PER_QUARTER) * (60 / bps[lo]!.bpm);
  };
  const sortedPauses = [...pauses].sort((a, b) => a.tick - b.tick);
  const prefix: number[] = [];
  let acc = 0;
  for (const p of sortedPauses) prefix.push((acc += p.extra));
  const pauseBefore = (tick: number): number => {
    let lo = 0;
    let hi = sortedPauses.length; // count of pauses with p.tick <= tick
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sortedPauses[mid]!.tick <= tick) lo = mid + 1;
      else hi = mid;
    }
    return lo === 0 ? 0 : prefix[lo - 1]!;
  };
  return { baseSec, toSec: (tick) => baseSec(tick) + pauseBefore(tick) };
}

/* ---------------------------------------------------------------------------------------------- */
/* 3. Dynamics: velocity at any tick for one staff                                                  */
/* ---------------------------------------------------------------------------------------------- */

interface VelPoint {
  tick: number;
  v: number;
  ramp?: { tick: number; v: number };
}

function buildVelocity(marks: { tick: number; e: ScoreEvent }[]): (tick: number) => number {
  const sorted = [...marks].sort((a, b) => a.tick - b.tick);
  const points: VelPoint[] = [{ tick: -1, v: DEFAULT_VELOCITY }];
  let current = DEFAULT_VELOCITY;
  let open: { tick: number; from: number; kind: 'cresc' | 'dim'; index: number } | undefined;
  for (const { tick, e } of sorted) {
    if (e.dynamic) {
      current = DYNAMIC_VELOCITY[e.dynamic];
      points.push({ tick, v: current });
    }
    if (e.hairpin === 'stop' && open) {
      const target = e.dynamic ? DYNAMIC_VELOCITY[e.dynamic] : Math.max(20, Math.min(120, open.from + (open.kind === 'cresc' ? 24 : -24)));
      points[open.index]!.ramp = { tick, v: target };
      current = target;
      points.push({ tick, v: current });
      open = undefined;
    }
    if (e.hairpin === 'cresc' || e.hairpin === 'dim') {
      points.push({ tick, v: current });
      open = { tick, from: current, kind: e.hairpin, index: points.length - 1 };
    }
  }
  return (tick) => {
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid]!.tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    const p = points[lo]!;
    if (p.ramp && tick < p.ramp.tick) return p.v + ((p.ramp.v - p.v) * (tick - p.tick)) / (p.ramp.tick - p.tick);
    return p.ramp ? p.ramp.v : p.v;
  };
}

/* ---------------------------------------------------------------------------------------------- */
/* 4. The notes                                                                                     */
/* ---------------------------------------------------------------------------------------------- */

interface Item {
  e: ScoreEvent;
  tick: number;
  bar: number;
  /** Index into the played order. */
  slot: number;
}

const samePitches = (a: Pitch[], b: Pitch[]) => a.length === b.length && a.every((p, i) => p.step === b[i]!.step && p.alter === b[i]!.alter && p.octave === b[i]!.octave);

/** The sound a part changes to under "pizz." (strings) or "con sord." (trumpet). */
const OTHER_SOUND: Partial<Record<string, string>> = { violin: 'pizzicato-strings', viola: 'pizzicato-strings', cello: 'pizzicato-strings', bass: 'pizzicato-strings', strings: 'pizzicato-strings', trumpet: 'muted-trumpet' };

/** True for a "start" instruction (pizz., con sord., muted), false for the one that cancels it (arco, senza sord., open), undefined for other text. */
function instruction(text: string | undefined): boolean | undefined {
  if (!text) return undefined;
  const t = text.trim().toLowerCase();
  if (/^(pizz\b|pizz\.|pizzicato|con sord|muted?\b|mute on)/.test(t)) return true;
  if (/^(arco\b|senza sord|open\b|mute off)/.test(t)) return false;
  return undefined;
}

/** Turns a score into timed notes: repeats unrolled, ties merged, dynamics, articulations, ornaments, grace notes and fermatas applied. */
export function buildPlayback(score: Score, options: PlaybackOptions = {}): Playback {
  const scale = options.tempoScale ?? 1;
  if (!(scale > 0)) throw new Error('tempoScale must be positive');
  const order = playOrder(score, options.fromBar, options.toBar);
  const partFilter = options.parts ? new Set(options.parts) : undefined;
  const defaultBpm = options.defaultBpm ?? 100;

  // Bars on the unrolled timeline.
  const barStartTick: number[] = [];
  let total = 0;
  for (const b of order) {
    barStartTick.push(total);
    total += measureLength(score, b);
  }
  const tempos: { tick: number; bpm: number }[] = [];
  order.forEach((b, slot) => {
    const bpm = (tempoAt(score, b) ?? defaultBpm) * scale;
    if (tempos.length === 0 || tempos.at(-1)!.bpm !== bpm) tempos.push({ tick: barStartTick[slot]!, bpm });
  });
  if (tempos.length === 0) tempos.push({ tick: 0, bpm: defaultBpm * scale });

  // Streams: every voice of every staff, as a list of items over the played bars.
  const voiceKeys = new Set<string>();
  for (const m of score.measures) for (const k of Object.keys(m.voices)) voiceKeys.add(k);
  const streams = new Map<string, Item[]>();
  for (const key of voiceKeys) {
    const items: Item[] = [];
    order.forEach((bar, slot) => {
      let offset = 0;
      for (const e of score.measures[bar]!.voices[key] ?? []) {
        items.push({ e, tick: barStartTick[slot]! + offset, bar, slot });
        offset += eventTicks(e);
      }
    });
    streams.set(key, items);
  }

  // Dynamics per staff (all voices of the staff share them) and fermata pauses.
  const marksByStaff = new Map<string, { tick: number; e: ScoreEvent }[]>();
  const pauses = new Map<number, number>();
  const base = makeTimeMap(tempos, []);
  for (const [key, items] of streams) {
    const v = parseVoiceKey(key);
    const staffId = `${v.part}:${v.staff}`;
    for (const it of items) {
      if (it.e.dynamic || it.e.hairpin) (marksByStaff.get(staffId) ?? marksByStaff.set(staffId, []).get(staffId)!).push({ tick: it.tick, e: it.e });
      if (it.e.articulations?.includes('fermata') && it.e.pitches.length > 0 && !it.e.grace) {
        const end = it.tick + eventTicks(it.e);
        const extra = 0.9 * (base.baseSec(end) - base.baseSec(it.tick));
        pauses.set(end, Math.max(pauses.get(end) ?? 0, extra));
      }
      // a caesura stops the music for about a beat after the note
      if (it.e.articulations?.includes('caesura') && !it.e.grace) {
        const end = it.tick + eventTicks(it.e);
        const extra = base.baseSec(end) - base.baseSec(Math.max(0, end - 960));
        pauses.set(end, Math.max(pauses.get(end) ?? 0, extra));
      }
    }
  }
  const time = makeTimeMap(tempos, [...pauses].map(([tick, extra]) => ({ tick, extra })));
  // Playing instructions written above a note change the sound from there on, for the whole part: pizz. / arco, con sord. / senza sord.
  const switches = new Map<string, { tick: number; on: boolean }[]>();
  for (const [key, items] of streams) {
    const id = parseVoiceKey(key).part;
    for (const it of items) {
      const on = instruction(it.e.text);
      if (on !== undefined) (switches.get(id) ?? switches.set(id, []).get(id)!).push({ tick: it.tick, on });
    }
  }
  for (const list of switches.values()) list.sort((a, b) => a.tick - b.tick);
  const soundAt = (partId: string, sound: string, tick: number): string => {
    const other = OTHER_SOUND[sound];
    if (!other) return sound;
    let on = false;
    for (const x of switches.get(partId) ?? []) {
      if (x.tick > tick) break;
      on = x.on;
    }
    return on ? other : sound;
  };

  const loose = looseSlurs(score);
  const velocityOf = new Map<string, (tick: number) => number>();
  for (const [staffId, marks] of marksByStaff) velocityOf.set(staffId, buildVelocity(marks));

  const notes: PlaybackNote[] = [];
  const partById = new Map(score.parts.map((p) => [p.id, p]));

  for (const [key, items] of streams) {
    const v = parseVoiceKey(key);
    if (partFilter && !partFilter.has(v.part)) continue;
    const part = partById.get(v.part);
    if (!part) continue;
    const sound = soundOf(part);
    const velAt = velocityOf.get(`${v.part}:${v.staff}`) ?? (() => DEFAULT_VELOCITY);
    const consumed = new Set<number>();
    let slurred = false;
    let graces: Item[] = [];
    let vowel: Vowel | undefined; // held over the following notes until the next syllable

    const push = (e: ScoreEvent, bar: number, midi: number, startTick: number, endTick: number, velocity: number, gap: boolean) => {
      const startSec = time.toSec(startTick);
      let endSec = time.toSec(endTick);
      if (gap) endSec -= Math.min(0.03, (endSec - startSec) * 0.12);
      const at = soundAt(v.part, sound, startTick);
      const sung = vowel && (at === 'choir' || at === 'voice') ? { vowel } : {};
      notes.push({ eventId: e.id, partId: v.part, ...sung, sound: at, staff: v.staff, voice: v.voice, midi, startSec, endSec: Math.max(startSec + 0.01, endSec), velocity: clampVel(velocity), startTick, endTick, bar });
    };

    items.forEach((it, idx) => {
      const e = it.e;
      if (consumed.has(idx)) return;
      const wasSlurred = slurred;
      if (e.slurStart && !loose.has(`${e.id}:slurStart`)) slurred = true;
      if (options.vowels) {
        const verse = Math.min(...Object.keys(e.lyrics).map(Number));
        const text = e.lyrics[verse]?.text;
        if (text) vowel = vowelOf(text) ?? vowel;
      }
      if (e.pitches.length === 0 || e.cue) { // a cue note is for reading: it does not sound
        graces = [];
        if (e.slurStop) slurred = false;
        return;
      }
      if (e.grace) {
        graces.push(it);
        if (e.slurStop) slurred = false;
        return;
      }

      // Tie chain: extend while the next real note carries the same pitches.
      let length = eventTicks(e);
      let last = e;
      let j = idx + 1;
      while (last.tieToNext) {
        while (j < items.length && items[j]!.e.grace) j++;
        const next = items[j];
        if (!next || next.e.pitches.length === 0 || !samePitches(next.e.pitches, e.pitches)) break;
        consumed.add(j);
        length += eventTicks(next.e);
        last = next.e;
        j++;
      }

      const velBase = velAt(it.tick) + (e.articulations?.includes('accent') ? 14 : 0) + (e.articulations?.includes('marcato') ? 20 : 0);
      let startTick = it.tick;
      let len = length;

      // Grace notes in front of this note.
      if (graces.length > 0) {
        const g = graces;
        graces = [];
        const appog = g.some((x) => x.e.grace === 'appoggiatura');
        if (appog) {
          const share = Math.floor((len * (len % 3 === 0 && e.duration.dots > 0 ? 2 / 3 : 1 / 2)) / g.length);
          g.forEach((x, k) => x.e.pitches.forEach((p) => push(x.e, x.bar, toMidi(p), startTick + k * share, startTick + (k + 1) * share, velBase - 6, true)));
          startTick += share * g.length;
          len -= share * g.length;
        } else {
          const step = 120;
          g.forEach((x, k) => {
            const s = Math.max(0, startTick - step * (g.length - k));
            x.e.pitches.forEach((p) => push(x.e, x.bar, toMidi(p), s, s + step, velBase - 8, true));
          });
        }
      }

      const staccato = e.articulations?.includes('staccato') ?? false;
      // a breath mark takes a little off the end of the note it follows (never more than a quarter of it)
      const breathCut = e.articulations?.includes('breath') || e.articulations?.includes('caesura') ? Math.min(240, Math.floor(len / 4)) : 0;
      const sounding = staccato ? Math.max(60, Math.floor(len * 0.5)) : len - breathCut;
      const gap = !slurred && !wasSlurred && !last.tieToNext;
      const endTick = startTick + sounding;

      const key0 = keyAt(score, it.bar);
      const top = [...e.pitches].sort((a, b) => toMidi(b) - toMidi(a))[0]!;
      const sortedUp = [...e.pitches].sort((a, b) => toMidi(a) - toMidi(b));
      e.pitches.forEach((p) => {
        const isTop = p === top;
        const orn = e.ornament && isTop && e.ornament !== 'arpeggio' && !e.ornament.startsWith('tremolo') ? e.ornament : undefined;
        if (e.ornament === 'arpeggio' && e.pitches.length > 1) {
          // Rolled chord: lowest note first, each following one a little later, all ending together.
          const roll = Math.min(120, Math.floor(sounding / (e.pitches.length * 2)));
          const s = startTick + sortedUp.indexOf(p) * roll;
          push(e, it.bar, toMidi(p), s, Math.max(s + 1, endTick), velBase, gap);
          return;
        }
        if (e.ornament?.startsWith('tremolo')) {
          // Repeated notes: one slash = eighths, two = sixteenths, three = thirty-seconds.
          const every = 480 / 2 ** (Number(e.ornament.slice(-1)) - 1);
          for (let t = 0; t < sounding; t += every) push(e, it.bar, toMidi(p), startTick + t, Math.min(endTick, startTick + t + every), velBase, false);
          return;
        }
        if (!orn) {
          // a glissando holds the note for its first half, then steps by semitones towards the next note
          const after = e.gliss && e.pitches.length === 1 ? items.slice(idx + 1).find((x) => !x.e.grace)?.e : undefined;
          if (after && after.pitches.length === 1) {
            const from = toMidi(p);
            const distance = toMidi(after.pitches[0]!) - from;
            const half = startTick + Math.floor(sounding / 2);
            push(e, it.bar, from, startTick, distance === 0 ? endTick : half, velBase, false);
            const steps = Math.abs(distance) - 1;
            for (let k = 1; k <= steps; k++) {
              const at = half + Math.floor(((endTick - half) * (k - 1)) / steps);
              push(e, it.bar, from + Math.sign(distance) * k, at, half + Math.floor(((endTick - half) * k) / steps), velBase - 8, false);
            }
            return;
          }
          push(e, it.bar, toMidi(p), startTick, endTick, velBase, gap);
          return;
        }
        const upper = toMidi(stepPitch(p, 1, key0));
        const lower = toMidi(stepPitch(p, -1, key0));
        const main = toMidi(p);
        const step = Math.max(30, Math.min(120, Math.floor(sounding / 4 / 30) * 30));
        const seq: number[] = [];
        if (orn === 'trill') for (let t = 0, k = 0; t < sounding && k < 96; t += step, k++) seq.push(k % 2 === 0 ? main : upper);
        else if (orn === 'mordent') seq.push(main, lower, main);
        else if (orn === 'inverted-mordent') seq.push(main, upper, main);
        else seq.push(upper, main, lower, main);
        const fixed = orn === 'trill' ? step : orn === 'turn' ? Math.floor(sounding / 4) : step;
        seq.forEach((m, k) => {
          const s = startTick + k * fixed;
          const isLast = k === seq.length - 1;
          const eTick = isLast ? endTick : Math.min(endTick, s + fixed);
          if (s < endTick) push(e, it.bar, m, s, Math.max(s + 1, eTick), velBase, false);
        });
      });
      if (e.slurStop) slurred = false;
    });
  }

  notes.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  const totalSeconds = Math.max(time.toSec(total), ...notes.map((n) => n.endSec), 0);
  return {
    notes,
    totalSeconds,
    totalTicks: total,
    tempos,
    bars: order.map((bar, slot) => ({ bar, startTick: barStartTick[slot]!, startSec: time.toSec(barStartTick[slot]!) })),
  };
}

