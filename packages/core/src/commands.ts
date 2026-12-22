import type { HarmonyMark, Barline, ClefSign, Ending, LyricSyllable, Measure, Part, Score, ScoreEvent, TimeSignature, KeySignature, VoiceRef } from './model';
import { parseVoiceKey, cleanMix } from './model';
import { styleInfo } from './knowledge';
import { normaliseChordSymbol } from './chords';
import { PART_PRESETS } from './presets';
import type { Decision, Passage, PassageRange, PassageStatus } from './passages';
import { PASSAGE_STATUSES } from './passages';
import { findPart, locateEvent, measureIndexById, measureLength, voiceKey } from './model';
import type { Pitch } from './pitch';

/**
 * Every change to a score is a serialisable command. User edits, imports, AI proposals and (later) collaboration all use
 * this one path. Commands carry their own IDs, so replaying a command list on the same starting score is deterministic.
 */
/** Changes to a bar's own properties. `null` removes a property; `clefs` entries are merged per staff (`null` removes that staff's change). */
export interface MeasurePatch {
  time?: TimeSignature | null;
  key?: KeySignature | null;
  tempo?: Measure['tempo'] | null;
  clefs?: Record<string, ClefSign | null>;
  repeatStart?: boolean | null;
  systemBreak?: boolean | null;
  pageBreak?: boolean | null;
  repeatEnd?: boolean | null;
  segno?: boolean | null;
  coda?: boolean | null;
  toCoda?: boolean | null;
  fine?: boolean | null;
  jump?: Measure['jump'] | null;
  barline?: Barline | null;
  ending?: Ending | null;
  /** Bar length in ticks (pick-up bars); null returns to the time signature's length. */
  length?: number | null;
  rehearsal?: string | null;
}

/** Changes to a passage. `style: null` makes it follow the score again. */
export interface PassagePatch {
  title?: string;
  style?: string | null;
  techniques?: string[];
  notes?: string;
  status?: PassageStatus;
  range?: PassageRange;
}

/** True for commands that only change notes about the music (passages), not the music. They do not take part in undo and redo. */
export const isMetadataCommand = (c: Command): boolean => c.type === 'addPassage' || c.type === 'updatePassage' || c.type === 'removePassage' || c.type === 'addDecision' || c.type === 'setPartMix';

export type Command =
  | { type: 'insertEvent'; measureId: string; voice: VoiceRef; event: ScoreEvent; index?: number }
  | { type: 'deleteEvent'; eventId: string }
  | { type: 'replaceEvent'; eventId: string; event: ScoreEvent }
  | { type: 'setPitches'; eventId: string; pitches: Pitch[] }
  | { type: 'setLyric'; eventId: string; verse: number; syllable: LyricSyllable | null }
  | { type: 'setTime'; measureId: string; time: TimeSignature | null }
  | { type: 'setKey'; measureId: string; key: KeySignature | null }
  | { type: 'insertMeasures'; measures: Measure[]; atIndex?: number }
  | { type: 'setMeasure'; measureId: string; patch: MeasurePatch }
  /** Replaces the chord symbols of a bar (an empty list removes them). Symbols are tidied; one that is not a chord, or lies outside the bar, is refused. */
  | { type: 'setChords'; measureId: string; chords: HarmonyMark[] }
  | { type: 'deleteMeasures'; measureIds: string[] }
  | { type: 'addPart'; part: Part; atIndex?: number }
  | { type: 'removePart'; partId: string }
  | { type: 'renamePart'; partId: string; name: string }
  | { type: 'setPartSound'; partId: string; sound: string }
  /** Sets how hard a part may be (a whole number 1 to 8), or removes the grade with null. */
  | { type: 'setPartGrade'; partId: string; grade: number | null }
  /** Gives a part an instrument from the preset table: its sound, its transposition and (when the staves match) its clef. The notes keep sounding as they were. */
  | { type: 'setPartInstrument'; partId: string; instrument: string; name?: string }
  /** How loud a part is and where it sits; an omitted value stays as it is. Not an undo step. */
  | { type: 'setPartMix'; partId: string; volume?: number; pan?: number }
  | { type: 'setTitle'; title: string }
  | { type: 'setComposer'; composer: string }
  | { type: 'setStyle'; style: string | null }
  | { type: 'addPassage'; passage: Passage }
  | { type: 'updatePassage'; passageId: string; patch: PassagePatch; at: string }
  | { type: 'removePassage'; passageId: string }
  | { type: 'addDecision'; passageId: string; decision: Decision; at: string }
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
    case 'addPart': {
      if (score.parts.some((p) => p.id === command.part.id)) throw new CommandError(`Part id '${command.part.id}' already exists`);
      if (command.part.staves.length === 0) throw new CommandError('A part needs at least one staff');
      const at = command.atIndex ?? score.parts.length;
      if (at < 0 || at > score.parts.length) throw new CommandError(`Part position ${at} out of range`);
      return { ...score, parts: [...score.parts.slice(0, at), command.part, ...score.parts.slice(at)] };
    }
    case 'removePart': {
      findPart(score, command.partId);
      if (score.parts.length === 1) throw new CommandError('A score needs at least one part.');
      const measures = score.measures.map((m) => {
        const voices: Measure['voices'] = {};
        for (const [k, v] of Object.entries(m.voices)) if (parseVoiceKey(k).part !== command.partId) voices[k] = v;
        const next: Measure = { ...m, voices };
        if (m.clefs) {
          const clefs = Object.fromEntries(Object.entries(m.clefs).filter(([k]) => k.split(':')[0] !== command.partId));
          if (Object.keys(clefs).length > 0) next.clefs = clefs;
          else delete next.clefs;
        }
        return next;
      });
      return { ...score, parts: score.parts.filter((p) => p.id !== command.partId), measures };
    }
    case 'renamePart': {
      findPart(score, command.partId);
      const name = command.name.trim();
      if (!name) throw new CommandError('A part needs a name');
      return { ...score, parts: score.parts.map((p) => (p.id === command.partId ? { ...p, name } : p)) };
    }
    case 'setPartSound': {
      findPart(score, command.partId);
      return { ...score, parts: score.parts.map((p) => (p.id === command.partId ? { ...p, sound: command.sound } : p)) };
    }
    case 'setPartGrade': {
      findPart(score, command.partId);
      const g = command.grade;
      if (g !== null && !(Number.isInteger(g) && g >= 1 && g <= 8)) throw new CommandError('A grade is a whole number from 1 to 8');
      return {
        ...score,
        parts: score.parts.map((p) => {
          if (p.id !== command.partId) return p;
          const rest: Part = { ...p };
          delete rest.grade;
          return g === null ? rest : { ...rest, grade: g };
        }),
      };
    }
    case 'setPartInstrument': {
      findPart(score, command.partId);
      const preset = PART_PRESETS.find((p) => p.key === command.instrument);
      if (!preset) throw new CommandError(`Unknown instrument '${command.instrument}'`);
      const name = command.name?.trim();
      return {
        ...score,
        parts: score.parts.map((p) => {
          if (p.id !== command.partId) return p;
          const rest: Part = { ...p };
          delete rest.transpose;
          return {
            ...rest,
            ...(name ? { name } : {}),
            sound: preset.sound,
            instrument: preset.key,
            ...(preset.transpose ? { transpose: preset.transpose } : {}),
            staves: p.staves.length === preset.clefs.length ? p.staves.map((st, i) => ({ ...st, clef: preset.clefs[i]! })) : p.staves,
          };
        }),
      };
    }
    case 'addPassage': {
      if ((score.passages ?? []).some((p) => p.id === command.passage.id)) throw new CommandError(`Passage '${command.passage.id}' already exists`);
      for (const id of [command.passage.range.fromMeasureId, command.passage.range.toMeasureId]) measureIndexById(score, id);
      if (command.passage.style && !styleInfo(command.passage.style)) throw new CommandError(`Unknown style '${command.passage.style}'`);
      return { ...score, passages: [...(score.passages ?? []), command.passage] };
    }
    case 'updatePassage': {
      const passages = score.passages ?? [];
      if (!passages.some((p) => p.id === command.passageId)) throw new CommandError(`Unknown passage '${command.passageId}'`);
      const { patch } = command;
      if (typeof patch.style === 'string' && !styleInfo(patch.style)) throw new CommandError(`Unknown style '${patch.style}'`);
      if (patch.status && !PASSAGE_STATUSES.includes(patch.status)) throw new CommandError(`Unknown passage status '${patch.status}'`);
      if (patch.range) for (const id of [patch.range.fromMeasureId, patch.range.toMeasureId]) measureIndexById(score, id);
      return {
        ...score,
        passages: passages.map((p) => {
          if (p.id !== command.passageId) return p;
          const next: Passage = { ...p, updatedAt: command.at };
          if (patch.title !== undefined) next.title = patch.title.trim() || p.title;
          if (patch.notes !== undefined) next.notes = patch.notes;
          if (patch.techniques) next.techniques = [...new Set(patch.techniques)];
          if (patch.status) next.status = patch.status;
          if (patch.range) next.range = patch.range;
          if (patch.style === null) delete next.style;
          else if (patch.style) next.style = patch.style;
          return next;
        }),
      };
    }
    case 'removePassage': {
      const passages = score.passages ?? [];
      if (!passages.some((p) => p.id === command.passageId)) throw new CommandError(`Unknown passage '${command.passageId}'`);
      const rest = passages.filter((p) => p.id !== command.passageId);
      if (rest.length > 0) return { ...score, passages: rest };
      const { passages: _gone, ...others } = score;
      void _gone;
      return others;
    }
    case 'addDecision': {
      const passages = score.passages ?? [];
      if (!passages.some((p) => p.id === command.passageId)) throw new CommandError(`Unknown passage '${command.passageId}'`);
      return { ...score, passages: passages.map((p) => (p.id === command.passageId ? { ...p, decisions: [...p.decisions, command.decision], updatedAt: command.at } : p)) };
    }
    case 'setStyle': {
      if (command.style === null) {
        const { style: _style, ...rest } = score;
        void _style;
        return rest;
      }
      if (!styleInfo(command.style)) throw new CommandError(`Unknown style '${command.style}'`);
      return { ...score, style: command.style };
    }
    case 'setPartMix': {
      if (!score.parts.some((p) => p.id === command.partId)) throw new CommandError(`Unknown part '${command.partId}'`);
      const { mix: before, ...rest } = score;
      const mix = { ...(before ?? {}) };
      const next = cleanMix({ ...mix[command.partId], ...(command.volume !== undefined ? { volume: command.volume } : {}), ...(command.pan !== undefined ? { pan: command.pan } : {}) });
      if (next) mix[command.partId] = next;
      else delete mix[command.partId];
      return Object.keys(mix).length > 0 ? { ...rest, mix } : rest;
    }
    case 'setTitle':
      return { ...score, title: command.title.trim() || 'Untitled' };
    case 'setComposer': {
      const { composer: _composer, ...rest } = score;
      void _composer;
      const composer = command.composer.trim();
      return composer ? { ...rest, composer } : rest;
    }
    case 'setChords': {
      const mi = measureIndexById(score, command.measureId);
      const len = measureLength(score, mi);
      const marks: HarmonyMark[] = command.chords.map((c) => {
        const symbol = normaliseChordSymbol(c.symbol);
        if (!symbol) throw new CommandError(`"${c.symbol}" is not a chord symbol I know (examples: C, Am7, F/A, Bbmaj7, G7sus4)`);
        if (!Number.isInteger(c.at) || c.at < 0 || c.at >= len) throw new CommandError(`Chord ${symbol} starts outside bar ${mi + 1}`);
        return { at: c.at, symbol };
      }).sort((a, b) => a.at - b.at);
      for (let i = 1; i < marks.length; i++) if (marks[i]!.at === marks[i - 1]!.at) throw new CommandError(`Two chords start at the same place in bar ${mi + 1}`);
      return withMeasure(score, mi, (m) => {
        const next: Measure = { ...m };
        if (marks.length > 0) next.harmony = marks;
        else delete next.harmony;
        return next;
      });
    }
    case 'setMeasure': {
      const mi = measureIndexById(score, command.measureId);
      return withMeasure(score, mi, (m) => {
        const next: Record<string, unknown> = { ...m };
        for (const [k, v] of Object.entries(command.patch)) {
          if (k === 'clefs') {
            const merged: Record<string, ClefSign> = { ...(m.clefs ?? {}) };
            for (const [staff, clef] of Object.entries(v as Record<string, ClefSign | null>)) {
              if (clef === null) delete merged[staff];
              else merged[staff] = clef;
            }
            if (Object.keys(merged).length > 0) next.clefs = merged;
            else delete next.clefs;
          } else if (v === null || v === undefined || v === false) delete next[k];
          else next[k] = v;
        }
        return next as unknown as Measure;
      });
    }
    case 'deleteMeasures': {
      const gone = new Set(command.measureIds);
      for (const id of gone) measureIndexById(score, id);
      if (gone.size >= score.measures.length) throw new CommandError('A score needs at least one bar.');
      // Time, key, tempo and clef changes that lived in deleted bars carry forward to the next kept bar, unless it sets its own.
      let carry: Pick<Measure, 'time' | 'key' | 'tempo' | 'clefs'> = {};
      const kept: Measure[] = [];
      for (const m of score.measures) {
        if (gone.has(m.id)) {
          carry = { ...carry, ...(m.time ? { time: m.time } : {}), ...(m.key ? { key: m.key } : {}), ...(m.tempo ? { tempo: m.tempo } : {}), ...(m.clefs ? { clefs: { ...(carry.clefs ?? {}), ...m.clefs } } : {}) };
          continue;
        }
        if (Object.keys(carry).length > 0) {
          kept.push({
            ...m,
            ...(carry.time && !m.time ? { time: carry.time } : {}),
            ...(carry.key && !m.key ? { key: carry.key } : {}),
            ...(carry.tempo && !m.tempo ? { tempo: carry.tempo } : {}),
            ...(carry.clefs ? { clefs: { ...carry.clefs, ...(m.clefs ?? {}) } } : {}),
          });
          carry = {};
        } else kept.push(m);
      }
      return { ...score, measures: kept };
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
