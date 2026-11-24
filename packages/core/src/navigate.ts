import { CommandError } from './commands';
import type { Command } from './commands';
import { dur, durationTicks } from './duration';
import type { Duration, DurationBase } from './duration';
import { eventPosition, replaceSpan } from './entry';
import type { IdGenerator } from './ids';
import { eventTicks, locateEvent, measureLength, parseVoiceKey } from './model';
import type { Score, ScoreEvent } from './model';
import { toMidi } from './pitch';
import type { Pitch } from './pitch';

/* ------------------------------------------------------------------------------------------------
 * Keyboard editing and navigation of notes: moving through notes and parts, moving a note in time, changing its length,
 * and shifting it a semitone. All edits return commands, like every other change to a score.
 * -------------------------------------------------------------------------------------------- */

const hasPitch = (e: ScoreEvent): boolean => e.pitches.length > 0 && !e.grace;

/** The next or previous note (not rest) in the same voice, continuing across bars. */
export function neighbourNote(score: Score, eventId: string, direction: 1 | -1): string | undefined {
  const loc = locateEvent(score, eventId);
  if (!loc) return undefined;
  let mi = loc.measureIndex;
  let i = loc.index + direction;
  while (mi >= 0 && mi < score.measures.length) {
    const events = score.measures[mi]!.voices[loc.voice] ?? [];
    for (; i >= 0 && i < events.length; i += direction) if (hasPitch(events[i]!)) return events[i]!.id;
    mi += direction;
    i = direction > 0 ? 0 : (score.measures[mi]?.voices[loc.voice]?.length ?? 0) - 1;
  }
  return undefined;
}

/** The first note of the next or previous bar in the same voice (skipping bars with no notes). */
export function barNeighbourNote(score: Score, eventId: string, direction: 1 | -1): string | undefined {
  const loc = locateEvent(score, eventId);
  if (!loc) return undefined;
  for (let mi = loc.measureIndex + direction; mi >= 0 && mi < score.measures.length; mi += direction) {
    const first = (score.measures[mi]!.voices[loc.voice] ?? []).find(hasPitch);
    if (first) return first.id;
  }
  return undefined;
}

/** Staves in score order (top to bottom), as the page shows them. */
export function staffOrder(score: Score): { part: string; staff: number }[] {
  return score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
}

/** The note on the staff above (`direction` -1) or below (+1) that sounds at, or nearest to, the time this note starts. Skips staves with no notes in this bar. */
export function noteOnNeighbouringStaff(score: Score, eventId: string, direction: 1 | -1): string | undefined {
  const loc = locateEvent(score, eventId);
  if (!loc) return undefined;
  const here = parseVoiceKey(loc.voice);
  const order = staffOrder(score);
  const at = order.findIndex((s) => s.part === here.part && s.staff === here.staff);
  const t = eventPosition(score, eventId).startTicks;
  const bar = score.measures[loc.measureIndex]!;
  for (let k = at + direction; k >= 0 && k < order.length; k += direction) {
    const target = order[k]!;
    let best: { id: string; dist: number } | undefined;
    for (const [key, events] of Object.entries(bar.voices)) {
      const v = parseVoiceKey(key);
      if (v.part !== target.part || v.staff !== target.staff) continue;
      let start = 0;
      for (const e of events) {
        const len = eventTicks(e);
        if (hasPitch(e)) {
          const dist = t >= start && t < start + len ? 0 : t < start ? start - t : t - (start + len) + 1;
          if (!best || dist < best.dist) best = { id: e.id, dist };
        }
        start += len;
      }
    }
    if (best) return best.id;
  }
  return undefined;
}

const MOVE_BASES: DurationBase[] = ['quarter', 'eighth', '16th', '32nd'];

/** The distance a note moves with one key press: its own length, but never more than a quarter note. */
export function moveStep(e: ScoreEvent): Duration {
  const base = MOVE_BASES.includes(e.duration.base) ? e.duration.base : 'quarter';
  return dur(base);
}

const restOf = (d: Duration, nextId: IdGenerator): ScoreEvent => ({ id: nextId('rest'), duration: d, pitches: [], tieToNext: false, lyrics: {} });

/**
 * Moves a note one step earlier or later in its bar, leaving a rest behind. It only moves into rests: if another note is in the way,
 * or it would cross a barline, this throws and the composer deals with that separately. Everything else about the note is kept.
 */
export function moveEvent(score: Score, eventId: string, direction: 1 | -1, nextId: IdGenerator): Command {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  const e = loc.event;
  if (e.tuplet || e.grace) throw new CommandError('Tuplet and grace notes cannot be moved with the keys yet.');
  const pos = eventPosition(score, eventId);
  const step = moveStep(e);
  const stepTicks = durationTicks(step);
  const len = eventTicks(e);
  const barLen = measureLength(score, loc.measureIndex);
  const start = pos.startTicks;
  const newStart = start + direction * stepTicks;
  if (newStart < 0 || newStart + len > barLen) throw new CommandError('That would move the note across the barline.');
  const zoneStart = direction > 0 ? start + len : newStart;
  const zoneEnd = direction > 0 ? newStart + len : start;
  let t = 0;
  for (const other of score.measures[loc.measureIndex]!.voices[loc.voice]!) {
    const end = t + eventTicks(other);
    if (other.id !== e.id && hasPitch(other) && t < zoneEnd && end > zoneStart) throw new CommandError('There is a note in the way. Move or delete it first.');
    t = end;
  }
  const rest = restOf(step, nextId);
  const span = direction > 0 ? { start, end: newStart + len, events: [rest, e] } : { start: newStart, end: start + len, events: [e, rest] };
  return replaceSpan(score, { measureId: pos.measureId, voice: pos.voice, ...span, reuseId: e.id }, nextId, direction > 0 ? 'Move note later' : 'Move note earlier');
}

const LENGTHS: DurationBase[] = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd'];

/** The duration one step longer or shorter (undotted), or undefined at the ends. */
export function adjacentDuration(d: Duration, longer: boolean): Duration | undefined {
  const i = LENGTHS.indexOf(d.base) + (longer ? -1 : 1);
  return i >= 0 && i < LENGTHS.length ? dur(LENGTHS[i]!) : undefined;
}

/**
 * Makes a note one step longer or shorter, keeping its lyrics, marks and pitches. Longer notes overwrite following rests (and fail if a note is in the way);
 * shorter notes leave a rest.
 */
export function resizeEvent(score: Score, eventId: string, longer: boolean, nextId: IdGenerator): Command {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  const e = loc.event;
  if (e.tuplet || e.grace) throw new CommandError('Tuplet and grace notes cannot be resized with the keys yet.');
  const next = adjacentDuration(e.duration, longer);
  if (!next) throw new CommandError(longer ? 'It is already a whole note.' : 'That is the shortest note.');
  const pos = eventPosition(score, eventId);
  const newEnd = pos.startTicks + durationTicks(next);
  let t = 0;
  for (const other of score.measures[loc.measureIndex]!.voices[loc.voice]!) {
    const end = t + eventTicks(other);
    if (other.id !== e.id && hasPitch(other) && t < newEnd && end > pos.startTicks) throw new CommandError('There is a note in the way. Move or delete it first.');
    t = end;
  }
  return replaceSpan(score, { measureId: pos.measureId, voice: pos.voice, start: pos.startTicks, end: newEnd, events: [{ ...e, duration: next }], reuseId: e.id }, nextId, longer ? 'Make note longer' : 'Make note shorter');
}

const SHARP_NAMES: [Pitch['step'], number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
const FLAT_NAMES: [Pitch['step'], number][] = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];

/** Moves a pitch up or down one semitone: sharps going up, flats going down. */
export function shiftSemitone(p: Pitch, direction: 1 | -1): Pitch {
  const midi = toMidi(p) + direction;
  const pc = ((midi % 12) + 12) % 12;
  const [step, alter] = (direction > 0 ? SHARP_NAMES : FLAT_NAMES)[pc]!;
  return { step, alter, octave: Math.floor(midi / 12) - 1 };
}
