import { CommandError, applyCommand } from './commands';
import type { Command } from './commands';
import { TICKS_PER_WHOLE, durationTicks } from './duration';
import type { Duration } from './duration';
import type { IdGenerator } from './ids';
import { eventTicks, keyAt, locateEvent, measureIndexById, measureLength, timeAt, voiceKey } from './model';
import type { ClefSign, KeySignature, Score, ScoreEvent, VoiceRef } from './model';
import { STEPS, spellMidi } from './pitch';
import { drumAtPosition } from './drums';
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

/** Ticks in one beat of a time signature: a quarter for x/4, a dotted quarter for compound metres (6/8, 9/8, 12/8), else 1/beatType of a whole. */
export function beatTicksFor(t: { beats: number; beatType: number }): number {
  return t.beatType === 8 && t.beats % 3 === 0 && t.beats >= 6 ? 1440 : TICKS_PER_WHOLE / t.beatType;
}

/**
 * Splits a span into note/rest durations the way an engraver would: each piece starts on a multiple of its own note value
 * (so nothing straddles the middle of a bar), and dotted values both start and end on a beat. Greedy, largest first.
 * `startTicks` is where the span begins within the bar; pass `barTicks` so the middle of 4-beat (or longer even) bars is respected.
 */
export function restDurationsFor(ticks: number, startTicks = 0, beatTicks = 960, barTicks?: number): Duration[] {
  // In bars of 4, 6, ... beats the middle of the bar is a boundary that nothing short of a whole-bar value may cross.
  const beats = barTicks ? barTicks / beatTicks : 0;
  const mid = barTicks && Number.isInteger(beats) && beats >= 4 && beats % 2 === 0 ? barTicks / 2 : undefined;
  const out: Duration[] = [];
  let left = ticks;
  let at = startTicks;
  while (left > 0) {
    const next = FILL_DURATIONS.find((d) => {
      const len = durationTicks(d);
      if (len > left) return false;
      if (mid !== undefined && at < mid && at + len > mid && !(at === 0 && len === barTicks)) return false;
      // Plain values start on a multiple of their own length; dotted values must start and end on a beat.
      if (d.dots === 0) return at % len === 0;
      return at % beatTicks === 0 && (at + len) % beatTicks === 0;
    });
    if (!next) throw new CommandError(`Cannot fill a gap of ${left} ticks starting at ${at}`);
    out.push(next);
    left -= durationTicks(next);
    at += durationTicks(next);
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
  /** Tie the new event to whatever follows it (used when a note is split across a barline). */
  tieToNext?: boolean;
  /** Shorten or replace notes that are in the way, instead of refusing. Tuplets are still refused. */
  overwrite?: boolean;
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

/** Replaces the span [start, end) of one voice in one bar with `events` (rests fill whatever they do not cover). See `placeEvent`. */
export function replaceSpan(
  score: Score,
  span: { measureId: string; voice: VoiceRef; start: number; end: number; events: ScoreEvent[]; reuseId?: string; overwriteTuplets?: boolean; overwrite?: boolean },
  nextId: IdGenerator,
  label: string,
): Command {
  const mi = measureIndexById(score, span.measureId);
  const time = timeAt(score, mi);
  const barLen = measureLength(score, mi);
  const beat = beatTicksFor(time);
  const { start, end } = span;
  if (!Number.isInteger(start) || start < 0) throw new CommandError(`Invalid position ${start}`);
  if (end > barLen) throw new CommandError('That does not fit in the bar. Choose a shorter duration or an earlier position.');

  const events = score.measures[mi]!.voices[voiceKey(span.voice)] ?? [];
  const segs = timeline(events, barLen);
  const overlapped = segs.filter((s) => s.start < end && s.end > start);
  const commands: Command[] = [];
  const final: ScoreEvent[] = []; // the voice's events after the edit, in order
  const isNew = new Set<ScoreEvent>();
  const addRests = (from: number, len: number) => {
    for (const d of restDurationsFor(len, from, beat, barLen)) {
      const r = restEvent(d, nextId);
      isNew.add(r);
      final.push(r);
    }
  };

  /** What is left of a note that was in the way, outside the new span: the same pitches, tied if it takes more than one value. */
  const addRemainder = (note: ScoreEvent, from: number, len: number, keepId: boolean, tieOn: boolean) => {
    const plain = plainDurations().find((d) => durationTicks(d) === len);
    const durations = plain ? [plain] : restDurationsFor(len, from, beat, barLen);
    durations.forEach((duration, i) => {
      const first = i === 0 && keepId;
      const piece: ScoreEvent = { ...(first ? note : { pitches: note.pitches, lyrics: {} }), id: first ? note.id : nextId('note'), duration, tieToNext: i < durations.length - 1 || tieOn };
      isNew.add(piece);
      final.push(piece);
    });
  };

  for (const s of segs) {
    const overlaps = s.start < end && s.end > start;
    if (!overlaps) {
      if (s.event) final.push(s.event);
      continue;
    }
    if (s.event && s.event.pitches.length > 0 && s.event.id !== span.reuseId && !span.overwrite && (s.start < start || s.end > end)) {
      throw new CommandError('That would cut through an existing note. Delete it first, or choose a position and duration that cover whole notes.');
    }
    if (s.event?.tuplet && !span.overwriteTuplets) throw new CommandError('That would cut through a tuplet. Delete the tuplet notes first.');
    if (s.event) commands.push({ type: 'deleteEvent', eventId: s.event.id });
    if (s === overlapped[0]) {
      if (s.start < start) {
        if (s.event && s.event.pitches.length > 0 && s.event.id !== span.reuseId) addRemainder(s.event, s.start, start - s.start, true, false);
        else addRests(s.start, start - s.start);
      }
      for (const e of span.events) {
        isNew.add(e);
        final.push(e);
      }
      if (span.events.length === 0) addRests(start, end - start);
    }
    if (s === overlapped.at(-1) && s.end > end) {
      // a note cut in two keeps its id on the part before
      if (s.event && s.event.pitches.length > 0 && s.event.id !== span.reuseId) addRemainder(s.event, end, s.end - end, s.start >= start, s.event.tieToNext);
      else addRests(end, s.end - end);
    }
  }

  // Inserts in ascending order of final index (deleted events are gone, kept events keep their relative order).
  final.forEach((event, index) => {
    if (isNew.has(event)) commands.push({ type: 'insertEvent', measureId: span.measureId, voice: span.voice, event, index });
  });
  return { type: 'batch', label, commands };
}

/**
 * Builds the command that puts a note, chord or rest at a position in a bar, keeping the bar full.
 * Throws CommandError if it does not fit or would cut through a note or tuplet.
 */
export function placeEvent(score: Score, opts: PlaceOptions, nextId: IdGenerator): Command {
  const len = durationTicks(opts.duration);
  const created: ScoreEvent = {
    id: opts.reuseId ?? nextId(opts.pitches.length === 0 ? 'rest' : 'note'),
    duration: opts.duration,
    pitches: opts.pitches,
    tieToNext: Boolean(opts.tieToNext) && opts.pitches.length > 0,
    lyrics: {},
  };
  return replaceSpan(
    score,
    { measureId: opts.measureId, voice: opts.voice, start: opts.startTicks, end: opts.startTicks + len, events: [created], ...(opts.reuseId ? { reuseId: opts.reuseId } : {}), ...(opts.overwrite ? { overwrite: true } : {}) },
    nextId,
    opts.pitches.length === 0 ? 'Enter rest' : 'Enter note',
  );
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
  if (e.grace) return { type: 'deleteEvent', eventId }; // a grace note takes no time, so deleting it leaves no rest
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
  if (loc.event.grace) throw new CommandError('Grace notes have no duration to change.');
  const pos = eventPosition(score, eventId);
  // the note keeps its words, marks, ties and slurs: only its length changes
  const end = pos.startTicks + durationTicks(duration);
  return replaceSpan(score, { measureId: pos.measureId, voice: pos.voice, start: pos.startTicks, end, events: [{ ...loc.event, duration }], reuseId: eventId }, nextId, 'Change duration');
}

/**
 * Adds or removes a note's dot. Where the next note starts straight after, the dot takes its time from that note, as in a dotted
 * quaver and semiquaver, provided what is left of it can be written as one note.
 */
export function setDots(score: Score, eventId: string, dots: Duration['dots'], nextId: IdGenerator): Command {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  if (loc.event.tuplet || loc.event.grace) return setEventDuration(score, eventId, { ...loc.event.duration, dots }, nextId); // refused there, with the reason
  const duration = { ...loc.event.duration, dots };
  const pos = eventPosition(score, eventId);
  const oldEnd = pos.startTicks + eventTicks(loc.event);
  const end = pos.startTicks + durationTicks(duration);
  if (end > measureLength(score, loc.measureIndex)) throw new CommandError('A dot would take this note over the barline. Write the extra part in the next bar and tie the two.');
  const next = score.measures[loc.measureIndex]!.voices[loc.voice]![loc.index + 1];
  if (end <= oldEnd || !next || next.pitches.length === 0) return setEventDuration(score, eventId, duration, nextId);
  const left = oldEnd + eventTicks(next) - end;
  const shortened = next.tuplet ? undefined : plainDurations().find((d) => durationTicks(d) === left);
  if (!shortened) throw new CommandError('There is no room for a dot: the note after it cannot give up that much time. Shorten or delete that note first.');
  return replaceSpan(score, { measureId: pos.measureId, voice: pos.voice, start: pos.startTicks, end: end + left, events: [{ ...loc.event, duration }, { ...next, duration: shortened }], reuseId: eventId }, nextId, dots ? 'Add dot' : 'Remove dot');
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
  if (clef === 'percussion') {
    // on a percussion staff a position is a drum: the one usually written there (a drum part's pitch is the General MIDI drum number)
    const drum = drumAtPosition(step, octave);
    if (drum !== undefined) return spellMidi(drum, 0);
  }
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

export interface PlaceAcrossOptions extends Omit<PlaceOptions, 'duration' | 'reuseId' | 'tieToNext'> {
  duration: Duration;
  /** If the note runs past the last bar, append bars to hold it (otherwise that is an error). */
  extendScore?: boolean;
}

/**
 * Like `placeEvent`, but a note longer than the rest of the bar is split at the barline into tied notes (rests are split without ties),
 * carrying on through following bars. Following bars are overwritten under the same rules (whole notes only).
 */
export function placeEventAcross(score: Score, opts: PlaceAcrossOptions, nextId: IdGenerator): Command {
  const startIndex = measureIndexById(score, opts.measureId);
  if (opts.startTicks + durationTicks(opts.duration) <= measureLength(score, startIndex)) {
    return placeEvent(score, { ...opts }, nextId);
  }

  // 1. Work out the pieces: (bar index, start, length) until the whole length is used.
  let working = score;
  const commands: Command[] = [];
  let remaining = durationTicks(opts.duration);
  let barIndex = startIndex;
  let at = opts.startTicks;
  const pieces: { barIndex: number; at: number; durations: Duration[] }[] = [];
  const newMeasures: { id: string; voices: Record<string, never> }[] = [];
  while (remaining > 0) {
    const t = timeAt(working, Math.min(barIndex, working.measures.length - 1));
    const barLen = measureLength(working, barIndex);
    const room = barLen - at;
    const take = Math.min(room, remaining);
    pieces.push({ barIndex, at, durations: restDurationsFor(take, at, beatTicksFor(t), barLen) });
    remaining -= take;
    if (remaining > 0) {
      barIndex++;
      at = 0;
      if (barIndex >= score.measures.length + newMeasures.length) {
        if (!opts.extendScore) throw new CommandError('There is no next bar to carry the note into. Add a bar first.');
        newMeasures.push({ id: nextId('measure'), voices: {} });
      }
    }
  }
  if (newMeasures.length > 0) {
    const cmd: Command = { type: 'insertMeasures', measures: newMeasures };
    working = applyCommand(working, cmd);
    commands.push(cmd);
  }

  // 2. Place each piece in turn on the evolving score; tie all but the last note piece.
  const flat = pieces.flatMap((p) => {
    let cursor = p.at;
    return p.durations.map((d) => {
      const piece = { barIndex: p.barIndex, at: cursor, duration: d };
      cursor += durationTicks(d);
      return piece;
    });
  });
  flat.forEach((piece, i) => {
    const cmd = placeEvent(
      working,
      { measureId: working.measures[piece.barIndex]!.id, voice: opts.voice, startTicks: piece.at, duration: piece.duration, pitches: opts.pitches, tieToNext: i < flat.length - 1, ...(opts.overwrite ? { overwrite: true } : {}) },
      nextId,
    );
    working = applyCommand(working, cmd);
    commands.push(cmd);
  });
  return { type: 'batch', label: opts.pitches.length === 0 ? 'Enter rest' : 'Enter note', commands };
}

/** The event that follows this one in the same voice, continuing into the next bar if needed. */
export function nextEventInVoice(score: Score, eventId: string): ScoreEvent | undefined {
  const loc = locateEvent(score, eventId);
  if (!loc) return undefined;
  const sameBar = score.measures[loc.measureIndex]!.voices[loc.voice]![loc.index + 1];
  if (sameBar) return sameBar;
  for (let mi = loc.measureIndex + 1; mi < score.measures.length; mi++) {
    const first = score.measures[mi]!.voices[loc.voice]?.[0];
    if (first) return first;
  }
  return undefined;
}

const samePitches = (a: Pitch[], b: Pitch[]): boolean => a.length === b.length && a.every((p, i) => p.step === b[i]!.step && p.alter === b[i]!.alter && p.octave === b[i]!.octave);

const sameLines = (a: Pitch[], b: Pitch[]): boolean => a.length === b.length && a.every((p, i) => p.step === b[i]!.step && p.octave === b[i]!.octave);

/** The note, rest or nothing straight before or after an event in its voice, passing over grace notes. A bar left empty is silence. */
function beside(score: Score, eventId: string, way: 1 | -1): ScoreEvent | undefined {
  const loc = locateEvent(score, eventId)!;
  let events = score.measures[loc.measureIndex]!.voices[loc.voice]!;
  let i = loc.index + way;
  for (let mi = loc.measureIndex; ; i += way) {
    if (i < 0 || i >= events.length) {
      mi += way;
      events = score.measures[mi]?.voices[loc.voice] ?? [];
      if (events.length === 0) return undefined;
      i = way === 1 ? 0 : events.length - 1;
    }
    if (!events[i]!.grace) return events[i];
  }
}

/**
 * Adds or removes a tie. Either of the two notes may be named. Notes on the same line or space are taken to be the same note: where
 * only a sharp, flat or natural differs (as when it was not repeated after a barline), the second takes the first's.
 */
export function toggleTie(score: Score, eventId: string): Command {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  const e = loc.event;
  if (e.pitches.length === 0) throw new CommandError('Rests cannot be tied');
  if (e.grace) throw new CommandError('Grace notes cannot be tied.');
  const setTie = (of: ScoreEvent, tieToNext: boolean): Command => ({ type: 'replaceEvent', eventId: of.id, event: { ...of, tieToNext } });
  if (e.tieToNext) return setTie(e, false);
  const tie = (from: ScoreEvent, to: ScoreEvent): Command => {
    if (samePitches(from.pitches, to.pitches)) return setTie(from, true);
    return { type: 'batch', label: 'Add tie', commands: [{ type: 'setPitches', eventId: to.id, pitches: from.pitches }, setTie(from, true)] };
  };
  const next = beside(score, eventId, 1);
  if (next && sameLines(e.pitches, next.pitches)) return tie(e, next);
  const previous = beside(score, eventId, -1);
  if (previous && previous.pitches.length > 0 && sameLines(previous.pitches, e.pitches)) return previous.tieToNext ? setTie(previous, false) : tie(previous, e);
  const why = !next ? 'there is no note straight after this one' : next.pitches.length === 0 ? 'there is a rest straight after this one' : 'the note after this one is on a different line or space';
  throw new CommandError(`Nothing to tie to: a tie joins two notes of the same pitch with nothing between, and ${why}.`);
}

/** Appends empty bars to the end of the score. */
export function appendMeasures(count: number, nextId: IdGenerator): Command {
  if (!Number.isInteger(count) || count < 1) throw new CommandError('Add at least one bar');
  return { type: 'insertMeasures', measures: Array.from({ length: count }, () => ({ id: nextId('measure'), voices: {} })) };
}

/**
 * Inserts empty bars before bar `atIndex` (0-based). Inserting before the first bar moves its time, key, tempo and clefs onto the new
 * first bar, so the score still starts with them.
 */
export function insertBarsAt(score: Score, atIndex: number, count: number, nextId: IdGenerator): Command {
  if (!Number.isInteger(count) || count < 1) throw new CommandError('Insert at least one bar');
  if (atIndex < 0 || atIndex > score.measures.length) throw new CommandError(`Bar position ${atIndex} is out of range`);
  const measures = Array.from({ length: count }, () => ({ id: nextId('measure'), voices: {} as Record<string, never> }));
  const commands: Command[] = [{ type: 'insertMeasures', measures, atIndex }];
  const first = score.measures[0]!;
  if (atIndex === 0) {
    commands.push({
      type: 'setMeasure',
      measureId: measures[0]!.id,
      patch: { time: first.time ?? null, key: first.key ?? null, tempo: first.tempo ?? null, clefs: Object.fromEntries(Object.entries(first.clefs ?? {})) },
    });
  }
  return { type: 'batch', label: count === 1 ? 'Insert bar' : 'Insert bars', commands };
}

/** Deletes bars `fromIndex..toIndex` (inclusive). Time/key/tempo/clef changes in them carry forward. */
export function deleteBarsAt(score: Score, fromIndex: number, toIndex: number): Command {
  if (fromIndex < 0 || toIndex >= score.measures.length || fromIndex > toIndex) throw new CommandError('Invalid bar range');
  return { type: 'deleteMeasures', measureIds: score.measures.slice(fromIndex, toIndex + 1).map((m) => m.id) };
}

/** The same line or space a semitone higher or lower (a sharp, flat or natural, as the key requires). No further than a double sharp or flat. */
export function nudgePitch<P extends { alter: number }>(p: P, semitones: number): P {
  return semitones ? { ...p, alter: Math.max(-2, Math.min(2, p.alter + semitones)) } : p;
}

/** Every length one note can be written as. */
function plainDurations(): Duration[] {
  return (['whole', 'half', 'quarter', 'eighth', '16th', '32nd'] as const).flatMap((base) => ([0, 1, 2] as const).map((dots) => ({ base, dots })));
}
