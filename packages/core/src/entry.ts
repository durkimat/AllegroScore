import { CommandError } from './commands';
import type { Command } from './commands';
import { durationTicks, measureTicks } from './duration';
import type { Duration } from './duration';
import type { IdGenerator } from './ids';
import { eventTicks, keyAt, locateEvent, measureIndexById, timeAt, voiceKey } from './model';
import type { ClefSign, KeySignature, Score, ScoreEvent, VoiceRef } from './model';
import { STEPS } from './pitch';
import type { Pitch, Step } from './pitch';

/* ------------------------------------------------------------------------------------------------
 * Note entry rules. Pointer, touch, QWERTY and MIDI input all produce the same commands from these functions.
 * Rule: bars are kept full. Placing a note over a rest replaces the covered part of it and re-fills the remainder with rests;
 * an untouched empty bar counts as one bar-long rest. Notes can only be overwritten whole (delete them first otherwise).
 * -------------------------------------------------------------------------------------------- */

/** Rest/note lengths we use when filling a gap, largest first. Dotted values keep the number of rests small. */
const FILL_DURATIONS: Duration[] = [
  { base: 'whole', dots: 0 }, { base: 'half', dots: 1 }, { base: 'half', dots: 0 }, { base: 'quarter', dots: 1 }, { base: 'quarter', dots: 0 },
  { base: 'eighth', dots: 1 }, { base: 'eighth', dots: 0 }, { base: '16th', dots: 1 }, { base: '16th', dots: 0 }, { base: '32nd', dots: 1 }, { base: '32nd', dots: 0 },
];

/** Splits a gap into rest durations (greedy, largest first). Throws if the gap is not a multiple of a dotted 32nd's unit. */
export function restDurationsFor(ticks: number): Duration[] {
  const out: Duration[] = [];
  let left = ticks;
  while (left > 0) {
    const next = FILL_DURATIONS.find((d) => durationTicks(d) <= left);
    if (!next) throw new CommandError(`Cannot fill a gap of ${left} ticks with rests`);
    out.push(next);
    left -= durationTicks(next);
  }
  return out;
}

export interface PlaceOptions {
  measureId: string;
  voice: VoiceRef;
  /** Where in the bar the new event starts, in ticks. */
  startTicks: number;
  duration: Duration;
  /** Empty = a rest. */
  pitches: Pitch[];
  /** Reuse this ID for the new event (used when changing an existing event's duration). */
  reuseId?: string;
}

interface Segment {
  start: number;
  end: number;
  /** undefined = a gap that has not been written (counts as a rest). */
  event?: ScoreEvent;
}

function timeline(events: ScoreEvent[], barTicks: number): Segment[] {
  const segs: Segment[] = [];
  let t = 0;
  for (const e of events) {
    const len = eventTicks(e);
    segs.push({ start: t, end: t + len, event: e });
    t += len;
  }
  if (t > barTicks) throw new CommandError('This bar is already longer than its time signature; fix it before entering notes');
  if (t < barTicks) segs.push({ start: t, end: barTicks });
  return segs;
}

const restEvent = (d: Duration, nextId: IdGenerator): ScoreEvent => ({ id: nextId('rest'), duration: d, pitches: [], tieToNext: false, lyrics: {} });

/**
 * Builds the command that puts a note, chord or rest at a position in a bar, keeping the bar full.
 * Throws CommandError if it does not fit or would cut through a note or tuplet.
 */
export function placeEvent(score: Score, opts: PlaceOptions, nextId: IdGenerator): Command {
  const mi = measureIndexById(score, opts.measureId);
  const barLen = (() => {
    const t = timeAt(score, mi);
    return measureTicks(t.beats, t.beatType);
  })();
  const key = voiceKey(opts.voice);
  const events = score.measures[mi]!.voices[key] ?? [];
  const len = durationTicks(opts.duration);
  const start = opts.startTicks;
  const end = start + len;
  if (!Number.isInteger(start) || start < 0) throw new CommandError(`Invalid position ${start}`);
  if (end > barLen) throw new CommandError('That note does not fit in the bar. Choose a shorter duration or an earlier position.');

  const segs = timeline(events, barLen);
  const overlapped = segs.filter((s) => s.start < end && s.end > start);
  const commands: Command[] = [];
  const final: ScoreEvent[] = []; // the voice's events after the edit, in order
  const isNew = new Set<ScoreEvent>();

  for (const s of segs) {
    const overlaps = s.start < end && s.end > start;
    if (!overlaps) {
      if (s.event) final.push(s.event);
      continue;
    }
    if (s.event && s.event.pitches.length > 0 && s.event.id !== opts.reuseId && (s.start < start || s.end > end)) {
      throw new CommandError('That would cut through an existing note. Delete it first, or choose a position and duration that cover whole notes.');
    }
    if (s.event?.tuplet) throw new CommandError('That would cut through a tuplet. Delete the tuplet notes first.');
    if (s.event) commands.push({ type: 'deleteEvent', eventId: s.event.id });
    // Leading remainder, then the new event (once), then trailing remainder: all as rests.
    if (s === overlapped[0] && s.start < start) {
      for (const d of restDurationsFor(start - s.start)) {
        const r = restEvent(d, nextId);
        isNew.add(r);
        final.push(r);
      }
    }
    if (s === overlapped[0]) {
      const created: ScoreEvent = {
        id: opts.reuseId ?? nextId(opts.pitches.length === 0 ? 'rest' : 'note'),
        duration: opts.duration,
        pitches: opts.pitches,
        tieToNext: false,
        lyrics: {},
      };
      isNew.add(created);
      final.push(created);
    }
    if (s === overlapped.at(-1) && s.end > end) {
      for (const d of restDurationsFor(s.end - end)) {
        const r = restEvent(d, nextId);
        isNew.add(r);
        final.push(r);
      }
    }
  }

  // Inserts in ascending order of final index (deleted events are gone, kept events keep their relative order).
  final.forEach((event, index) => {
    if (isNew.has(event)) commands.push({ type: 'insertEvent', measureId: opts.measureId, voice: opts.voice, event, index });
  });
  return { type: 'batch', label: opts.pitches.length === 0 ? 'Enter rest' : 'Enter note', commands };
}

/** Where an existing event starts: its bar, voice and offset in ticks. */
export function eventPosition(score: Score, eventId: string): { measureId: string; voice: VoiceRef; startTicks: number } {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  const events = score.measures[loc.measureIndex]!.voices[loc.voice]!;
  const startTicks = events.slice(0, loc.index).reduce((s, e) => s + eventTicks(e), 0);
  const [part, staff, voice] = loc.voice.split(':');
  return { measureId: score.measures[loc.measureIndex]!.id, voice: { part: part!, staff: Number(staff), voice: Number(voice) }, startTicks };
}

/** Deleting a note turns it into a rest of the same length, so the bar stays full. */
export function deleteToRest(score: Score, eventId: string): Command {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  const e = loc.event;
  const rest: ScoreEvent = { id: e.id, duration: e.duration, pitches: [], tieToNext: false, lyrics: {} };
  if (e.tuplet) rest.tuplet = e.tuplet;
  if (e.tupletStart) rest.tupletStart = true;
  if (e.tupletStop) rest.tupletStop = true;
  return { type: 'replaceEvent', eventId, event: rest };
}

/** Changes an event's duration in place, overwriting following rests (or failing if it would cut a note). Keeps its ID and pitches. */
export function setEventDuration(score: Score, eventId: string, duration: Duration, nextId: IdGenerator): Command {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  if (loc.event.tuplet) throw new CommandError('Changing the duration of tuplet notes is not supported yet');
  const pos = eventPosition(score, eventId);
  const placed = placeEvent(score, { ...pos, duration, pitches: loc.event.pitches, reuseId: eventId }, nextId);
  return { ...placed, label: 'Change duration' } as Command;
}

/* ---- pitch from a position on the staff ---- */

const BOTTOM_LINE: Record<ClefSign, Pitch> = {
  treble: { step: 'E', alter: 0, octave: 4 },
  bass: { step: 'G', alter: 0, octave: 2 },
  alto: { step: 'F', alter: 0, octave: 3 },
  tenor: { step: 'D', alter: 0, octave: 3 },
  treble8vb: { step: 'E', alter: 0, octave: 3 },
  treble8va: { step: 'E', alter: 0, octave: 5 },
  percussion: { step: 'E', alter: 0, octave: 4 },
};

const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** The alteration a key signature applies to a letter (e.g. F in D major is +1). */
export function keyAlter(key: KeySignature, step: Step): number {
  if (key.fifths > 0) return SHARP_ORDER.slice(0, key.fifths).includes(step) ? 1 : 0;
  if (key.fifths < 0) return FLAT_ORDER.slice(0, -key.fifths).includes(step) ? -1 : 0;
  return 0;
}

export type AccidentalChoice = '' | '#' | 'b' | 'n' | '##' | 'bb';
const ACCIDENTAL_ALTER: Record<AccidentalChoice, number | undefined> = { '': undefined, '#': 1, b: -1, n: 0, '##': 2, bb: -2 };

/** The alteration an accidental choice stands for (undefined for `''`, meaning "use the key signature"). */
export const accidentalAlter = (a: AccidentalChoice): number | undefined => ACCIDENTAL_ALTER[a];

const diatonic = (p: { step: Step; octave: number }): number => p.octave * 7 + STEPS.indexOf(p.step);
function fromDiatonic(index: number): { step: Step; octave: number } {
  const octave = Math.floor(index / 7);
  return { step: STEPS[index - octave * 7]!, octave };
}

/**
 * The pitch at a vertical position on a staff. `halfSpaces` counts from the bottom line: 0 = bottom line, 1 = first space,
 * 8 = top line; negative and larger values are below/above (ledger lines). With no accidental chosen, the key signature applies.
 */
export function pitchAtStaffPosition(clef: ClefSign, halfSpaces: number, key: KeySignature, accidental: AccidentalChoice = ''): Pitch {
  const { step, octave } = fromDiatonic(diatonic(BOTTOM_LINE[clef]) + halfSpaces);
  return { step, octave, alter: ACCIDENTAL_ALTER[accidental] ?? keyAlter(key, step) };
}

/** Moves a pitch by whole letter steps (up positive), re-applying the key signature. */
export function stepPitch(p: Pitch, steps: number, key: KeySignature): Pitch {
  const { step, octave } = fromDiatonic(diatonic(p) + steps);
  return { step, octave, alter: keyAlter(key, step) };
}

/** Convenience: the key in force at a measure id. */
export function keyAtMeasure(score: Score, measureId: string): KeySignature {
  return keyAt(score, measureIndexById(score, measureId));
}
