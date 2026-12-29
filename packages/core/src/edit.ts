import { looseSlurs } from './slurs';
import { CommandError } from './commands';
import type { Command } from './commands';
import { eventTicks, locateEvent, parseVoiceKey, ARTICULATIONS } from './model';
import type { Articulation, Dynamic, GraceKind, Hairpin, LyricSyllable, Ornament, Score, ScoreEvent, TupletRatio } from './model';
import { isSupportedTuplet } from './model';
import type { IdGenerator } from './ids';
import { toMidi } from './pitch';
import type { Pitch } from './pitch';
import type { Duration } from './duration';
import { nextEventInVoice, replaceSpan } from './entry';
import type { VoiceRef } from './model';

/* ------------------------------------------------------------------------------------------------
 * Editing operations beyond placing notes: chords, tuplets, lyrics and marks (dynamics, articulations, slurs, hairpins).
 * Each returns a command (or a batch), so the UI, Prof and any future input method use the same path.
 * -------------------------------------------------------------------------------------------- */

function mustLocate(score: Score, eventId: string) {
  const loc = locateEvent(score, eventId);
  if (!loc) throw new CommandError(`Unknown event '${eventId}'`);
  return loc;
}

/** Replaces an event with a changed copy (same ID). Keys set to undefined in `patch` are removed. */
export function updateEvent(score: Score, eventId: string, patch: Partial<Record<keyof ScoreEvent, unknown>>, label?: string): Command {
  const e = mustLocate(score, eventId).event;
  const next: Record<string, unknown> = { ...e };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  const cmd: Command = { type: 'replaceEvent', eventId, event: next as unknown as ScoreEvent };
  return label ? { type: 'batch', label, commands: [cmd] } : cmd;
}

function mustBeNote(e: ScoreEvent, what: string): void {
  if (e.pitches.length === 0) throw new CommandError(`${what} can only go on a note, not a rest.`);
}

/* ---- ornaments and grace notes ---- */

export function setOrnament(score: Score, eventId: string, ornament: Ornament | null): Command {
  const e = mustLocate(score, eventId).event;
  mustBeNote(e, 'An ornament');
  return updateEvent(score, eventId, { ornament: ornament ?? undefined }, ornament ? 'Set ornament' : 'Remove ornament');
}

/** Draws a note on the other staff of its part (for example a piano right-hand note written on the bass staff). `null` puts it back. */
export function setCrossStaff(score: Score, eventId: string, staff: number | null): Command {
  const { event, voice: key } = mustLocate(score, eventId);
  const voice = parseVoiceKey(key);
  mustBeNote(event, 'A cross-staff note');
  if (staff !== null) {
    const part = score.parts.find((p) => p.id === voice.part);
    if (!part || part.staves.length < 2) throw new CommandError('This instrument has only one staff.');
    if (!Number.isInteger(staff) || staff < 0 || staff >= part.staves.length) throw new CommandError('That staff does not exist.');
    if (staff === voice.staff) throw new CommandError('The note is already on that staff.');
  }
  return updateEvent(score, eventId, { crossStaff: staff ?? undefined }, staff === null ? 'Put note back on its staff' : 'Show note on the other staff');
}

/**
 * Adds a grace note just before an event (after any grace notes it already has). The grace note takes no time, so the bar stays correct.
 * `written` is only how it is drawn (an eighth by default).
 */
export function addGraceNote(score: Score, beforeEventId: string, pitch: Pitch, kind: GraceKind, nextId: IdGenerator, written: Duration = { base: 'eighth', dots: 0 }): Command {
  const loc = mustLocate(score, beforeEventId);
  if (loc.event.grace) throw new CommandError('Add grace notes before a normal note, not before another grace note.');
  const event: ScoreEvent = { id: nextId('note'), duration: written, pitches: [pitch], tieToNext: false, lyrics: {}, grace: kind };
  const [part, staff, voice] = loc.voice.split(':');
  return {
    type: 'insertEvent',
    measureId: score.measures[loc.measureIndex]!.id,
    voice: { part: part!, staff: Number(staff), voice: Number(voice) },
    event,
    index: loc.index,
  };
}

/* ---- text and pedal ---- */

/** Sets (or clears, with null or empty) a word above a note, such as "dolce". */
export function setEventText(score: Score, eventId: string, text: string | null): Command {
  mustBeNote(mustLocate(score, eventId).event, 'Text');
  const t = text?.trim();
  if (t && /["<>]/.test(t)) throw new CommandError('Text cannot contain quotes or angle brackets.');
  return updateEvent(score, eventId, { text: t ? t : undefined }, t ? 'Set text' : 'Remove text');
}

export function setPedal(score: Score, eventId: string, pedal: 'start' | 'stop' | 'change' | null): Command {
  mustBeNote(mustLocate(score, eventId).event, 'A pedal mark');
  return updateEvent(score, eventId, { pedal: pedal ?? undefined }, pedal ? 'Set pedal' : 'Remove pedal');
}

/* ---- chords ---- */

const samePitch = (a: Pitch, b: Pitch): boolean => a.step === b.step && a.alter === b.alter && a.octave === b.octave;

/** Adds a pitch to a note's chord, or removes it if it is already there (a chord must keep at least one pitch). */
export function toggleChordPitch(score: Score, eventId: string, pitch: Pitch): Command {
  const e = mustLocate(score, eventId).event;
  if (e.pitches.length === 0) throw new CommandError('Place a note first; chords are built by adding pitches to a note.');
  const has = e.pitches.some((p) => samePitch(p, pitch));
  if (has && e.pitches.length === 1) throw new CommandError('A chord needs at least one note. Use delete to remove the note.');
  const pitches = has ? e.pitches.filter((p) => !samePitch(p, pitch)) : [...e.pitches, pitch].sort((a, b) => toMidi(a) - toMidi(b));
  return updateEvent(score, eventId, { pitches }, has ? 'Remove chord note' : 'Add chord note');
}

/* ---- marks ---- */


export function setDynamic(score: Score, eventId: string, dynamic: Dynamic | null): Command {
  mustBeNote(mustLocate(score, eventId).event, 'A dynamic');
  return updateEvent(score, eventId, { dynamic: dynamic ?? undefined }, dynamic ? 'Set dynamic' : 'Remove dynamic');
}

export function setHairpin(score: Score, eventId: string, hairpin: Hairpin | null): Command {
  mustBeNote(mustLocate(score, eventId).event, 'A hairpin');
  return updateEvent(score, eventId, { hairpin: hairpin ?? undefined }, hairpin ? 'Set hairpin' : 'Remove hairpin');
}

/** Adds the articulation if absent, removes it if present. Keeps the canonical order. */
export function toggleArticulation(score: Score, eventId: string, articulation: Articulation): Command {
  const e = mustLocate(score, eventId).event;
  mustBeNote(e, 'An articulation');
  const has = e.articulations?.includes(articulation) ?? false;
  const next = ARTICULATIONS.filter((a) => (a === articulation ? !has : (e.articulations ?? []).includes(a)));
  return updateEvent(score, eventId, { articulations: next.length > 0 ? next : undefined }, has ? 'Remove articulation' : 'Add articulation');
}

/** The events from `aId` to `bId` inclusive, in score order. Both must be in the same voice (and staff). */
export function eventsBetween(score: Score, aId: string, bId: string): ScoreEvent[] {
  const a = mustLocate(score, aId);
  const b = mustLocate(score, bId);
  if (a.voice !== b.voice) throw new CommandError('Both notes must be in the same voice.');
  const [first, last] = a.measureIndex < b.measureIndex || (a.measureIndex === b.measureIndex && a.index <= b.index) ? [a, b] : [b, a];
  const out: ScoreEvent[] = [];
  for (let mi = first.measureIndex; mi <= last.measureIndex; mi++) {
    const events = score.measures[mi]!.voices[first.voice] ?? [];
    const from = mi === first.measureIndex ? first.index : 0;
    const to = mi === last.measureIndex ? last.index : events.length - 1;
    out.push(...events.slice(from, to + 1));
  }
  return out;
}

/** Puts a slur from one note to another, or removes it if that exact slur is already there. */
export function toggleSlur(score: Score, fromId: string, toId: string, level: 1 | 2 = 1): Command {
  if (fromId === toId) throw new CommandError('A slur needs at least two notes.');
  const span = eventsBetween(score, fromId, toId);
  const first = span[0]!;
  const last = span.at(-1)!;
  if (first.pitches.length === 0 || last.pitches.length === 0) throw new CommandError('A slur must start and end on notes.');
  const start = level === 1 ? 'slurStart' : 'slur2Start';
  const stop = level === 1 ? 'slurStop' : 'slur2Stop';
  const what = level === 1 ? 'slur' : 'phrase slur';
  if (first[start] && last[stop]) {
    return { type: 'batch', label: `Remove ${what}`, commands: [updateEvent(score, first.id, { [start]: undefined }), updateEvent(score, last.id, { [stop]: undefined })] };
  }
  // two slurs of one kind cannot overlap: the signs in the file could not be told apart
  const loose = looseSlurs(score);
  const has = (e: ScoreEvent, field: typeof start | typeof stop) => Boolean(e[field]) && !loose.has(`${e.id}:${field}`);
  const voice = locateEvent(score, first.id)!.voice;
  let under = false;
  for (const e of score.measures.flatMap((m) => m.voices[voice] ?? [])) {
    if (e.id === first.id) break;
    if (has(e, stop)) under = false;
    if (has(e, start)) under = true;
  }
  if (has(first, stop)) under = false;
  if (under || span.some((e) => (e !== last && has(e, start)) || (e !== first && has(e, stop)))) throw new CommandError(`There is already a ${what} over some of these notes. Remove it first${level === 1 ? ', or use the phrase slur for one that goes round it' : ''}.`);
  return { type: 'batch', label: `Add ${what}`, commands: [updateEvent(score, first.id, { [start]: true }), updateEvent(score, last.id, { [stop]: true })] };
}

/* ---- tuplets ---- */

export interface PlaceTupletOptions {
  measureId: string;
  voice: VoiceRef;
  startTicks: number;
  /** The written value of each member (an eighth for eighth-note triplets). */
  written: Duration;
  ratio: TupletRatio;
  /** Pitches for the first member; the rest start as rests, ready to be filled. Empty = all rests. */
  firstPitches: Pitch[];
}

/** Creates a tuplet group (`ratio.actual` members) over rests. Members after the first are rests to fill in. */
export function placeTuplet(score: Score, opts: PlaceTupletOptions, nextId: IdGenerator): Command {
  if (!isSupportedTuplet(opts.ratio)) throw new CommandError(`Tuplet ${opts.ratio.actual}:${opts.ratio.normal} is not supported`);
  const members: ScoreEvent[] = Array.from({ length: opts.ratio.actual }, (_, i) => {
    const pitches = i === 0 ? opts.firstPitches : [];
    const e: ScoreEvent = { id: nextId(pitches.length > 0 ? 'note' : 'rest'), duration: opts.written, pitches, tieToNext: false, lyrics: {}, tuplet: opts.ratio };
    if (i === 0) e.tupletStart = true;
    if (i === opts.ratio.actual - 1) e.tupletStop = true;
    return e;
  });
  const total = members.reduce((s, m) => s + eventTicks(m), 0);
  return replaceSpan(score, { measureId: opts.measureId, voice: opts.voice, start: opts.startTicks, end: opts.startTicks + total, events: members }, nextId, 'Enter tuplet');
}

/** Puts a note (or rest, for empty pitches) into one slot of an existing tuplet. */
export function setTupletSlot(score: Score, eventId: string, pitches: Pitch[]): Command {
  const e = mustLocate(score, eventId).event;
  if (!e.tuplet) throw new CommandError('That is not part of a tuplet.');
  return updateEvent(score, eventId, { pitches, tieToNext: false }, pitches.length > 0 ? 'Enter tuplet note' : 'Enter tuplet rest');
}

/** Removes a whole tuplet group, leaving ordinary rests. */
export function removeTuplet(score: Score, eventId: string, nextId: IdGenerator): Command {
  const loc = mustLocate(score, eventId);
  if (!loc.event.tuplet) throw new CommandError('That is not part of a tuplet.');
  const events = score.measures[loc.measureIndex]!.voices[loc.voice]!;
  let first = loc.index;
  while (first > 0 && !events[first]!.tupletStart && events[first - 1]!.tuplet) first--;
  let last = loc.index;
  while (last < events.length - 1 && !events[last]!.tupletStop && events[last + 1]!.tuplet) last++;
  const start = events.slice(0, first).reduce((s, e) => s + eventTicks(e), 0);
  const end = start + events.slice(first, last + 1).reduce((s, e) => s + eventTicks(e), 0);
  const [part, staff, voice] = loc.voice.split(':');
  return replaceSpan(
    score,
    { measureId: score.measures[loc.measureIndex]!.id, voice: { part: part!, staff: Number(staff), voice: Number(voice) }, start, end, events: [], overwriteTuplets: true },
    nextId,
    'Remove tuplet',
  );
}

/* ---- lyrics ---- */

/** The next event in the voice that has pitches (rests are skipped), crossing barlines. */
export function nextSingableEvent(score: Score, eventId: string): ScoreEvent | undefined {
  let e = nextEventInVoice(score, eventId);
  while (e && (e.pitches.length === 0 || e.grace)) e = nextEventInVoice(score, e.id);
  return e;
}

export function previousSingableEvent(score: Score, eventId: string): ScoreEvent | undefined {
  const loc = mustLocate(score, eventId);
  let mi = loc.measureIndex;
  let i = loc.index - 1;
  while (mi >= 0) {
    const events = score.measures[mi]!.voices[loc.voice] ?? [];
    for (; i >= 0; i--) if (events[i]!.pitches.length > 0 && !events[i]!.grace) return events[i];
    mi--;
    i = mi >= 0 ? (score.measures[mi]!.voices[loc.voice]?.length ?? 0) - 1 : -1;
  }
  return undefined;
}

/** Text to show when editing an existing syllable: a trailing hyphen means the word continues. */
export function lyricToInput(l: LyricSyllable | undefined): string {
  if (!l) return '';
  return l.syllabic === 'begin' || l.syllabic === 'middle' ? `${l.text}-` : l.text;
}

export interface LyricEntryResult {
  command: Command;
  /** The next note to move to (rests skipped), if any. */
  next: string | undefined;
}

/**
 * Types a syllable onto a note. Conventions (as in common notation programs): a trailing `-` means the word continues on the next note,
 * `_` extends the previous syllable over this note (a melisma), empty clears. Whether the syllable begins, continues or ends a word follows
 * from the previous note's syllable.
 */
export function enterLyric(score: Score, eventId: string, verse: number, raw: string): LyricEntryResult {
  const e = mustLocate(score, eventId).event;
  mustBeNote(e, 'A lyric');
  const text = raw.trim();
  if (/\s/.test(text)) throw new CommandError('A syllable cannot contain spaces. Type one syllable at a time.');
  const next = nextSingableEvent(score, eventId)?.id;
  const prev = previousSingableEvent(score, eventId);
  const prevLyric = prev?.lyrics[verse];

  if (text === '') return { command: { type: 'setLyric', eventId, verse, syllable: null }, next };
  if (text === '_') {
    if (!prev || !prevLyric) throw new CommandError('Nothing to extend: the previous note has no syllable.');
    return {
      command: {
        type: 'batch',
        label: 'Extend syllable',
        commands: [{ type: 'setLyric', eventId: prev.id, verse, syllable: { ...prevLyric, melisma: true } }, { type: 'setLyric', eventId, verse, syllable: null }],
      },
      next,
    };
  }
  const continues = text.endsWith('-') && text.length > 1;
  const body = continues ? text.slice(0, -1) : text;
  if (body === '' || /[{}|_]/.test(body)) throw new CommandError(`'${text}' is not a valid syllable.`);
  const prevContinues = prevLyric?.syllabic === 'begin' || prevLyric?.syllabic === 'middle';
  const syllabic: LyricSyllable['syllabic'] = prevContinues ? (continues ? 'middle' : 'end') : continues ? 'begin' : 'single';
  return { command: { type: 'setLyric', eventId, verse, syllable: { text: body, syllabic } }, next };
}


/** Stem direction: up, down, or null to leave it to the engraver. */
export function setStem(score: Score, eventId: string, stem: 'up' | 'down' | null): Command {
  mustBeNote(mustLocate(score, eventId).event, 'A stem direction');
  return updateEvent(score, eventId, { stem: stem ?? undefined }, 'Stem direction');
}

/** Beaming at this note: break the beam before it, give it its own flag, or (null) as usual. */
export function setBeam(score: Score, eventId: string, beam: 'break' | 'none' | null): Command {
  mustBeNote(mustLocate(score, eventId).event, 'A beam setting');
  return updateEvent(score, eventId, { beam: beam ?? undefined }, 'Beaming');
}

export function toggleGlissando(score: Score, eventId: string): Command {
  const e = mustLocate(score, eventId).event;
  mustBeNote(e, 'A glissando');
  return updateEvent(score, eventId, { gliss: e.gliss ? undefined : true }, e.gliss ? 'Remove glissando' : 'Add glissando');
}

export function toggleCue(score: Score, eventId: string): Command {
  const e = mustLocate(score, eventId).event;
  mustBeNote(e, 'A cue note');
  return updateEvent(score, eventId, { cue: e.cue ? undefined : true }, e.cue ? 'Make full size' : 'Make a cue note');
}

/** An octave line over the notes from `fromId` to `toId` (the same note for one), or removes the one starting at `fromId`. */
export function toggleOttava(score: Score, fromId: string, toId: string, kind: '8va' | '8vb'): Command {
  const from = mustLocate(score, fromId).event;
  mustBeNote(from, 'An octave line');
  if (from.ottava === kind) {
    // take off the start and its matching end
    const all = eventsOfVoice(score, mustLocate(score, fromId).voice);
    const start = all.findIndex((x) => x.id === fromId);
    const end = all.slice(start).find((x) => x.ottavaStop);
    const commands = [updateEvent(score, fromId, { ottava: undefined, ...(end?.id === fromId ? { ottavaStop: undefined } : {}) })];
    if (end && end.id !== fromId) commands.push(updateEvent(score, end.id, { ottavaStop: undefined }));
    return { type: 'batch', label: 'Remove octave line', commands };
  }
  const commands = [updateEvent(score, fromId, { ottava: kind, ...(fromId === toId ? { ottavaStop: true } : {}) })];
  if (fromId !== toId) commands.push(updateEvent(score, toId, { ottavaStop: true }));
  return { type: 'batch', label: `Add ${kind}`, commands };
}

const eventsOfVoice = (score: Score, voice: string): ScoreEvent[] => score.measures.flatMap((m) => m.voices[voice] ?? []);

/**
 * How many octaves the sounding pitch of a note entered here lies above (positive) or below the position it is written at, because of an
 * octave line over this staff: 1 under an 8va, -1 under an 8vb, else 0.
 */
export function octaveLineAt(score: Score, part: string, staff: number, measure: number, ticks: number): number {
  const voices = new Set(score.measures.flatMap((m) => Object.keys(m.voices)).filter((k) => { const v = parseVoiceKey(k); return v.part === part && v.staff === staff; }));
  for (const voice of voices) {
    let shift = 0;
    for (let m = 0; m <= measure && m < score.measures.length; m++) {
      let at = 0;
      for (const ev of score.measures[m]!.voices[voice] ?? []) {
        if (ev.ottava) shift = ev.ottava === '8va' ? 1 : -1;
        const length = eventTicks(ev);
        if (m === measure && at <= ticks && ticks < at + length) return shift;
        if (ev.ottavaStop) shift = 0;
        at += length;
      }
    }
    if (shift !== 0) return shift; // the position is past the notes so far, under a line that has not ended
  }
  return 0;
}
