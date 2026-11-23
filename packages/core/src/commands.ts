import type { LyricSyllable, Measure, Score, ScoreEvent, TimeSignature, KeySignature, VoiceRef } from './model';
import { findPart, locateEvent, measureIndexById, voiceKey } from './model';
import type { Pitch } from './pitch';

/**
 * Every change to a score is a serialisable command. User edits, imports, AI proposals and (later) collaboration all use
 * this one path. Commands carry their own IDs, so replaying a command list on the same starting score is deterministic.
 */
export type Command =
  | { type: 'insertEvent'; measureId: string; voice: VoiceRef; event: ScoreEvent; index?: number }
  | { type: 'deleteEvent'; eventId: string }
  | { type: 'replaceEvent'; eventId: string; event: ScoreEvent }
  | { type: 'setPitches'; eventId: string; pitches: Pitch[] }
  | { type: 'setLyric'; eventId: string; verse: number; syllable: LyricSyllable | null }
  | { type: 'setTime'; measureId: string; time: TimeSignature | null }
  | { type: 'setKey'; measureId: string; key: KeySignature | null }
  | { type: 'insertMeasures'; measures: Measure[]; atIndex?: number }
  | { type: 'batch'; label?: string; commands: Command[] };

export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandError';
  }
}

function withMeasure(score: Score, index: number, update: (m: Measure) => Measure): Score {
  const measures = score.measures.slice();
  measures[index] = update(score.measures[index]!);
  return { ...score, measures };
}

function mustLocate(score: Score, eventId: string) {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  return loc;
}

function withEvents(score: Score, measureIndex: number, voice: string, update: (events: ScoreEvent[]) => ScoreEvent[]): Score {
  return withMeasure(score, measureIndex, (m) => ({ ...m, voices: { ...m.voices, [voice]: update(m.voices[voice] ?? []) } }));
}

/** Applies a command and returns a new score. The input is never mutated. Throws CommandError if the command is invalid. */
export function applyCommand(score: Score, command: Command): Score {
  switch (command.type) {
    case 'batch': {
      let next = score;
      for (const c of command.commands) next = applyCommand(next, c);
      return next;
    }
    case 'insertEvent': {
      const part = findPart(score, command.voice.part);
      if (command.voice.staff < 0 || command.voice.staff >= part.staves.length) {
        throw new CommandError(`Part '${part.id}' has no staff ${command.voice.staff}`);
      }
      if (command.voice.voice < 1) throw new CommandError('Voice numbers start at 1');
      if (locateEvent(score, command.event.id)) throw new CommandError(`Event id '${command.event.id}' already exists`);
      const mi = measureIndexById(score, command.measureId);
      const key = voiceKey(command.voice);
      const current = score.measures[mi]!.voices[key] ?? [];
      const index = command.index ?? current.length;
      if (index < 0 || index > current.length) throw new CommandError(`Insert index ${index} out of range 0..${current.length}`);
      return withEvents(score, mi, key, (events) => [...events.slice(0, index), command.event, ...events.slice(index)]);
    }
    case 'deleteEvent': {
      const loc = mustLocate(score, command.eventId);
      return withEvents(score, loc.measureIndex, loc.voice, (events) => events.filter((e) => e.id !== command.eventId));
    }
    case 'replaceEvent': {
      if (command.event.id !== command.eventId) throw new CommandError('replaceEvent must keep the event id');
      const loc = mustLocate(score, command.eventId);
      return withEvents(score, loc.measureIndex, loc.voice, (events) => events.map((e) => (e.id === command.eventId ? command.event : e)));
    }
    case 'setPitches': {
      const loc = mustLocate(score, command.eventId);
      return withEvents(score, loc.measureIndex, loc.voice, (events) =>
        events.map((e) => (e.id === command.eventId ? { ...e, pitches: command.pitches } : e)),
      );
    }
    case 'setLyric': {
      if (!Number.isInteger(command.verse) || command.verse < 1) throw new CommandError('Verse numbers start at 1');
      const loc = mustLocate(score, command.eventId);
      return withEvents(score, loc.measureIndex, loc.voice, (events) =>
        events.map((e) => {
          if (e.id !== command.eventId) return e;
          const lyrics = { ...e.lyrics };
          if (command.syllable === null) delete lyrics[command.verse];
          else lyrics[command.verse] = command.syllable;
          return { ...e, lyrics };
        }),
      );
    }
    case 'setTime': {
      const mi = measureIndexById(score, command.measureId);
      return withMeasure(score, mi, (m) => {
        const next = { ...m };
        if (command.time) next.time = command.time;
        else delete next.time;
        return next;
      });
    }
    case 'setKey': {
      const mi = measureIndexById(score, command.measureId);
      return withMeasure(score, mi, (m) => {
        const next = { ...m };
        if (command.key) next.key = command.key;
        else delete next.key;
        return next;
      });
    }
    case 'insertMeasures': {
      const at = command.atIndex ?? score.measures.length;
      if (at < 0 || at > score.measures.length) throw new CommandError(`Measure index ${at} out of range`);
      for (const m of command.measures) {
        if (score.measures.some((x) => x.id === m.id)) throw new CommandError(`Measure id '${m.id}' already exists`);
      }
      return { ...score, measures: [...score.measures.slice(0, at), ...command.measures, ...score.measures.slice(at)] };
    }
  }
}
