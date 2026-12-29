import type { Command } from './commands';
import { placeEventAcross, replaceSpan } from './entry';
import type { IdGenerator } from './ids';
import { durationTicks } from './duration';
import { eventTicks, measureLength, voiceKey } from './model';
import type { Score, ScoreEvent, VoiceRef } from './model';

export interface DropOptions {
  measureId: string;
  voice: VoiceRef;
  startTicks: number;
  /** The note or rest to put there, without an id. Its marks and words are kept where it fits in the bar. */
  event: Omit<ScoreEvent, 'id'>;
  /** Keep this id on the note (one being moved), where it goes in as a single new event. */
  id?: string;
  /**
   * Put on a note that already starts here, join it: the same length makes a chord, another length goes into a second voice.
   * Without this the note simply takes the place of whatever is there.
   */
  stack: boolean;
}

export interface Dropped {
  command: Command;
  /** The voice the note ended up in. */
  voice: VoiceRef;
}

/** The sounding event that starts at this tick of a voice. */
export function eventStartingAt(score: Score, measureIndex: number, voice: VoiceRef, ticks: number): ScoreEvent | undefined {
  let at = 0;
  for (const e of score.measures[measureIndex]!.voices[voiceKey(voice)] ?? []) {
    if (at === ticks && !e.grace) return e;
    at += eventTicks(e);
  }
  return undefined;
}

/**
 * Puts a note or rest where it was dropped. It never refuses because a note is in the way: what is there is shortened or replaced
 * (see `notesDisturbed` to tell the composer), except inside tuplets.
 */
export function dropEvent(score: Score, opts: DropOptions, nextId: IdGenerator): Dropped {
  const mi = score.measures.findIndex((m) => m.id === opts.measureId);
  const { event, startTicks } = opts;
  let voice = opts.voice;
  if (opts.stack && event.pitches.length > 0) {
    let under = eventStartingAt(score, mi, voice, startTicks);
    if (under && under.pitches.length > 0 && eventTicks(under) !== durationTicks(event.duration)) {
      voice = { ...voice, voice: voice.voice === 1 ? 2 : 1 };
      under = eventStartingAt(score, mi, voice, startTicks);
    }
    if (under && !under.tuplet && under.pitches.length > 0 && eventTicks(under) === durationTicks(event.duration)) {
      const added = event.pitches.filter((p) => !under.pitches.some((q) => q.step === p.step && q.alter === p.alter && q.octave === p.octave));
      return { command: { type: 'setPitches', eventId: under.id, pitches: [...under.pitches, ...added] }, voice };
    }
  }
  const end = startTicks + durationTicks(event.duration);
  if (end <= measureLength(score, mi)) {
    const created: ScoreEvent = { ...event, id: opts.id ?? nextId(event.pitches.length === 0 ? 'rest' : 'note') };
    return { command: replaceSpan(score, { measureId: opts.measureId, voice, start: startTicks, end, events: [created], overwrite: true }, nextId, event.pitches.length === 0 ? 'Enter rest' : 'Enter note'), voice };
  }
  return { command: placeEventAcross(score, { measureId: opts.measureId, voice, startTicks, duration: event.duration, pitches: event.pitches, extendScore: true, overwrite: true }, nextId), voice };
}

/** Whether notes other than `except` were removed or changed in length between two versions of a score: worth telling the composer. */
export function notesDisturbed(before: Score, after: Score, except?: string): boolean {
  const notes = (s: Score) => new Map(s.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.pitches.length > 0).map((e) => [e.id, eventTicks(e)]));
  const now = notes(after);
  return [...notes(before)].some(([id, ticks]) => id !== except && now.get(id) !== ticks);
}

