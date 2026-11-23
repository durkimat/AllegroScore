import { CommandError } from './commands';
import type { Command } from './commands';
import type { IdGenerator } from './ids';
import { eventTicks, measureLength, parseVoiceKey, timeAt, voiceKey } from './model';
import type { Score, ScoreEvent } from './model';
import { normalizeSelection } from './selection';
import type { Selection, StaffRef } from './selection';

/** Every staff of the score in reading order (top to bottom). */
export function staffList(score: Score): StaffRef[] {
  return score.parts.flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
}

export interface ClipVoice {
  voice: number;
  /** Events per bar, in bar order. Event IDs are ignored when pasting (fresh ones are made). */
  bars: ScoreEvent[][];
}

/** A copied region: some consecutive staves over some consecutive bars. Plain JSON, so it can go on the system clipboard later. */
export interface Clip {
  version: 1;
  /** Per staff (top to bottom): its voices. */
  staves: { voices: ClipVoice[] }[];
  /** Length of each copied bar in ticks, so pasting can check the destination bars have the same length. */
  barLengths: number[];
}

const sameStaff = (a: StaffRef, b: StaffRef) => a.part === b.part && a.staff === b.staff;

/** Deep copy of plain data (scores are JSON-like). `structuredClone` is not available in every target, so use JSON. */
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The selection's staves in score order, as a contiguous list. */
function orderedStaves(score: Score, sel: Selection): StaffRef[] {
  const all = staffList(score);
  const idx = sel.staves.map((s) => all.findIndex((a) => sameStaff(a, s))).sort((a, b) => a - b);
  return all.slice(idx[0], idx.at(-1)! + 1);
}

export function copyRegion(score: Score, selection: Selection): Clip {
  const sel = normalizeSelection(score, selection);
  const staves = orderedStaves(score, sel);
  const bars = sel.toMeasure - sel.fromMeasure + 1;
  const barLengths = Array.from({ length: bars }, (_, b) => measureLength(score, sel.fromMeasure + b));
  return {
    version: 1,
    barLengths,
    staves: staves.map((s) => {
      const voiceNumbers = new Set<number>();
      for (let m = sel.fromMeasure; m <= sel.toMeasure; m++) {
        for (const [key, events] of Object.entries(score.measures[m]!.voices)) {
          const v = parseVoiceKey(key);
          if (sameStaff(v, { part: s.part, staff: s.staff }) && events.length > 0) voiceNumbers.add(v.voice);
        }
      }
      return {
        voices: [...voiceNumbers].sort((a, b) => a - b).map((voice) => ({
          voice,
          bars: Array.from({ length: bars }, (_, b) => clone(score.measures[sel.fromMeasure + b]!.voices[voiceKey({ ...s, voice })] ?? [])),
        })),
      };
    }),
  };
}

/** Removes links that would dangle once the clip is cut out of its surroundings (open slurs and hairpins, a tie out of the region). */
function sanitize(voice: ClipVoice): void {
  let slurOpen = false;
  let slur2Open = false;
  let hairOpen = false;
  const flat = voice.bars.flat();
  for (const e of flat) {
    if (e.slur2Stop && !slur2Open) delete e.slur2Stop;
    if (e.slur2Start) slur2Open = true;
    if (e.slur2Stop) slur2Open = false;
    if (e.slurStop && !slurOpen) delete e.slurStop;
    if (e.slurStart) slurOpen = true;
    if (e.slurStop) slurOpen = false;
    if (e.hairpin === 'stop' && !hairOpen) delete e.hairpin;
    if (e.hairpin === 'cresc' || e.hairpin === 'dim') hairOpen = true;
    if (e.hairpin === 'stop') hairOpen = false;
  }
  // Anything still open at the end has no partner: drop the openers.
  if (slur2Open) for (const e of [...flat].reverse()) if (e.slur2Start) { delete e.slur2Start; break; }
  if (slurOpen) for (const e of [...flat].reverse()) if (e.slurStart) { delete e.slurStart; break; }
  if (hairOpen) for (const e of [...flat].reverse()) if (e.hairpin === 'cresc' || e.hairpin === 'dim') { delete e.hairpin; break; }
  const last = flat.at(-1);
  if (last) last.tieToNext = false;
}

/** Commands that empty one staff's voices in one bar (every voice on that staff). */
function clearStaffBar(score: Score, measureIndex: number, staff: StaffRef): Command[] {
  const cmds: Command[] = [];
  for (const [key, events] of Object.entries(score.measures[measureIndex]!.voices)) {
    const v = parseVoiceKey(key);
    if (sameStaff(v, staff)) for (const e of events) cmds.push({ type: 'deleteEvent', eventId: e.id });
  }
  return cmds;
}

/** Empties the selected region (notes and rests become empty bars). */
export function clearRegion(score: Score, selection: Selection): Command {
  const sel = normalizeSelection(score, selection);
  const commands: Command[] = [];
  for (const s of orderedStaves(score, sel)) for (let m = sel.fromMeasure; m <= sel.toMeasure; m++) commands.push(...clearStaffBar(score, m, s));
  return { type: 'batch', label: 'Clear', commands };
}

export interface PasteTarget {
  /** The staff the first copied staff goes on; further copied staves go on the staves below it. */
  staff: StaffRef;
  /** 0-based bar the first copied bar goes on. */
  measure: number;
}

/**
 * Pastes a clip, overwriting the destination region. Fresh IDs are made for every pasted event.
 * Bars are appended if the paste runs past the end. Fails if there are not enough staves below the target,
 * or a destination bar has a different length from the bar it was copied from.
 */
export function pasteClip(score: Score, clip: Clip, target: PasteTarget, nextId: IdGenerator): Command {
  const all = staffList(score);
  const first = all.findIndex((s) => sameStaff(s, target.staff));
  if (first < 0) throw new CommandError('Unknown paste position');
  if (first + clip.staves.length > all.length) throw new CommandError('There are not enough staves below the paste position for what was copied.');
  const bars = clip.barLengths.length;

  const commands: Command[] = [];
  let working = score;
  const missing = target.measure + bars - score.measures.length;
  if (missing > 0) {
    const insert: Command = { type: 'insertMeasures', measures: Array.from({ length: missing }, () => ({ id: nextId('measure'), voices: {} })) };
    commands.push(insert);
    working = { ...score, measures: [...score.measures, ...(insert.measures)] };
  }
  for (let b = 0; b < bars; b++) {
    const t = timeAt(working, target.measure + b);
    if (measureLength(working, target.measure + b) !== clip.barLengths[b]) {
      throw new CommandError(`Bar ${target.measure + b + 1} has a different length from the bar that was copied (${t.beats}/${t.beatType}). Change the time signature or bar length first.`);
    }
  }

  clip.staves.forEach((cs, si) => {
    const staff = all[first + si]!;
    const voices = clone(cs.voices);
    voices.forEach(sanitize);
    for (let b = 0; b < bars; b++) {
      const mi = target.measure + b;
      commands.push(...clearStaffBar(working, mi, staff));
      for (const v of voices) {
        v.bars[b]!.forEach((e, index) => {
          const fresh: ScoreEvent = { ...e, id: nextId(e.pitches.length === 0 ? 'rest' : 'note') };
          // A note shown on the other staff only makes sense relative to the staff it came from: keep it only if that is still a different staff.
          if (fresh.crossStaff !== undefined && (fresh.crossStaff === staff.staff || fresh.crossStaff >= (score.parts.find((p) => p.id === staff.part)?.staves.length ?? 0))) delete fresh.crossStaff;
          commands.push({ type: 'insertEvent', measureId: working.measures[mi]!.id, voice: { ...staff, voice: v.voice }, event: fresh, index });
        });
      }
    }
  });
  return { type: 'batch', label: 'Paste', commands };
}

/** Number of ticks of music in a clip bar (for tests and previews). */
export const clipBarTicks = (events: ScoreEvent[]): number => events.reduce((s, e) => s + eventTicks(e), 0);
