import { applyCommand } from '../commands';
import type { Command } from '../commands';
import type { IdGenerator } from '../ids';
import { timeAt, voiceKey } from '../model';
import { parseChordsText } from '../chords';
import { beatTicksFor } from '../entry';
import type { Score, ScoreEvent } from '../model';
import type { StaffRef } from '../selection';
import { validateScore } from '../validate';
import type { ValidationOptions } from '../validate';
import { parseNotation } from './parse';
import type { ParsedEvent } from './parse';
import { resolveLabel } from './shared';

export interface EventDiff {
  /** Existing events whose content changed (the ID is kept so the UI can show old versus new in place). */
  changed: string[];
  /** New events (new IDs). */
  added: string[];
  /** Existing events that no longer exist. */
  removed: string[];
}

export interface ApplyNotationOptions {
  nextId: IdGenerator;
  /** The range the AI was allowed to change (0-based inclusive measures, and which staves). Anything outside is an error. */
  range: { fromMeasure: number; toMeasure: number; staves: StaffRef[] };
  /**
   * When the selection is several separate regions, `range` is their bounding box and this lists the regions. A bar and staff outside every region
   * may be written out unchanged (so the AI can show context) but any difference there is an error.
   */
  regions?: { fromMeasure: number; toMeasure: number; staves: StaffRef[] }[];
  validation?: ValidationOptions;
}

export interface ApplyNotationResult {
  /** Empty when `errors` is non-empty. Apply as one batch so accepting is a single undo step. */
  commands: Command[];
  diff: EventDiff;
  /** Prompt-ready messages to feed back to the model for its retry. */
  errors: string[];
}

const sameContent = (a: ParsedEvent, b: ScoreEvent): boolean =>
  a.duration.base === b.duration.base &&
  a.duration.dots === b.duration.dots &&
  a.tieToNext === b.tieToNext &&
  (a.articulations ?? []).join() === (b.articulations ?? []).join() &&
  a.dynamic === b.dynamic &&
  a.text === b.text &&
  a.pedal === b.pedal &&
  a.ornament === b.ornament &&
  a.crossStaff === b.crossStaff &&
  a.grace === b.grace &&
  a.tuplet?.actual === b.tuplet?.actual &&
  a.tuplet?.normal === b.tuplet?.normal &&
  Boolean(a.tupletStart) === Boolean(b.tupletStart) &&
  Boolean(a.tupletStop) === Boolean(b.tupletStop) &&
  a.hairpin === b.hairpin &&
  Boolean(a.slurStart) === Boolean(b.slurStart) &&
  Boolean(a.slurStop) === Boolean(b.slurStop) &&
  Boolean(a.slur2Start) === Boolean(b.slur2Start) &&
  Boolean(a.slur2Stop) === Boolean(b.slur2Stop) &&
  a.pitches.length === b.pitches.length &&
  a.pitches.every((p, i) => p.step === b.pitches[i]!.step && p.alter === b.pitches[i]!.alter && p.octave === b.pitches[i]!.octave) &&
  JSON.stringify(a.lyrics) === JSON.stringify(b.lyrics);

/**
 * Turns AI-written notation into commands that make the score match it inside the allowed range.
 * Events are matched by position within each voice and bar: identical events keep their ID and cost nothing; differing ones are
 * replaced in place (same ID, so the UI can show them as "changed"); extra ones are inserted or deleted.
 * Voices not mentioned are left alone; a mentioned voice with no events clears that voice in that bar.
 */
export function applyNotation(score: Score, text: string, options: ApplyNotationOptions): ApplyNotationResult {
  const empty: ApplyNotationResult = { commands: [], diff: { changed: [], added: [], removed: [] }, errors: [] };
  const { doc, errors: parseErrors } = parseNotation(text);
  const errors = [...parseErrors];
  const { fromMeasure, toMeasure, staves } = options.range;
  const commands: Command[] = [];
  const diff: EventDiff = { changed: [], added: [], removed: [] };
  const touched = new Set<number>();
  const seen = new Set<string>();

  for (const nm of doc.measures) {
    const mi = nm.number - 1;
    if (mi < fromMeasure || mi > toMeasure) {
      errors.push(`m${nm.number}: outside the selected range m${fromMeasure + 1}-m${toMeasure + 1}; do not change other bars`);
      continue;
    }
    if (nm.key || nm.time || nm.tempo !== undefined || nm.tempoText !== undefined || nm.clefs || nm.repeatStart || nm.systemBreak || nm.repeatEnd || nm.barline || nm.ending || nm.rehearsal !== undefined || nm.length !== undefined) {
      errors.push(`m${nm.number}: key, time, tempo, clef, repeat, barline, ending, rehearsal and bar length changes are not allowed in a replacement`);
    }
    const measure = score.measures[mi]!;
    if (nm.chords !== undefined) {
      const parsed = parseChordsText(nm.chords, beatTicksFor(timeAt(score, mi)));
      if ('error' in parsed) errors.push(`m${nm.number}: ${parsed.error}`);
      else if (JSON.stringify(parsed.marks) !== JSON.stringify(measure.harmony ?? [])) {
        commands.push({ type: 'setChords', measureId: measure.id, chords: parsed.marks });
        touched.add(mi);
      }
    }

    for (const nv of nm.voices) {
      const resolved = resolveLabel(score, nv.label);
      if (typeof resolved === 'string') {
        errors.push(`m${nm.number}: ${resolved}`);
        continue;
      }
      if (!staves.some((s) => s.part === resolved.staff.part && s.staff === resolved.staff.staff)) {
        errors.push(`m${nm.number} ${nv.label}: this staff is outside the selection; do not change it`);
        continue;
      }
      const home = score.parts.find((p) => p.id === resolved.staff.part)!;
      const badCross = nv.events.find((e) => e.crossStaff !== undefined && (e.crossStaff === resolved.staff.staff || e.crossStaff >= home.staves.length || e.pitches.length === 0));
      if (badCross) {
        errors.push(`m${nm.number} ${nv.label}: !staff${badCross.crossStaff! + 1} must name the OTHER staff of this instrument and go on a note`);
        continue;
      }
      const key = voiceKey({ ...resolved.staff, voice: resolved.voice });
      if (options.regions && !options.regions.some((r) => mi >= r.fromMeasure && mi <= r.toMeasure && r.staves.some((x) => x.part === resolved.staff.part && x.staff === resolved.staff.staff))) {
        const here = measure.voices[key] ?? [];
        if (here.length !== nv.events.length || here.some((o, i) => !sameContent(nv.events[i]!, o))) {
          errors.push(`m${nm.number} ${nv.label}: this bar and staff are outside the regions you may change; leave it exactly as it is`);
        }
        continue;
      }
      if (seen.has(`${mi}|${key}`)) {
        errors.push(`m${nm.number} ${nv.label}: written more than once`);
        continue;
      }
      seen.add(`${mi}|${key}`);
      touched.add(mi);

      const old = measure.voices[key] ?? [];
      const wanted = nv.events;
      for (let i = 0; i < Math.max(old.length, wanted.length); i++) {
        const o = old[i];
        const w = wanted[i];
        if (o && w) {
          if (!sameContent(w, o)) {
            commands.push({ type: 'replaceEvent', eventId: o.id, event: { ...w, id: o.id } });
            diff.changed.push(o.id);
          }
        } else if (w) {
          const id = options.nextId(w.pitches.length === 0 ? 'rest' : 'note');
          commands.push({ type: 'insertEvent', measureId: measure.id, voice: { ...resolved.staff, voice: resolved.voice }, event: { ...w, id }, index: i });
          diff.added.push(id);
        } else if (o) {
          commands.push({ type: 'deleteEvent', eventId: o.id });
          diff.removed.push(o.id);
        }
      }
    }
  }

  if (errors.length > 0) return { ...empty, errors };

  // Validate the result (bar durations) on the touched bars only.
  let next: Score;
  try {
    next = applyCommand(score, { type: 'batch', commands });
  } catch (e) {
    return { ...empty, errors: [`internal: ${(e as Error).message}`] };
  }
  const problems = validateScore(next, options.validation).filter((p) => p.severity === 'error' && touched.has(p.measureNumber - 1));
  if (problems.length > 0) return { ...empty, errors: problems.map((p) => p.message) };
  return { commands, diff, errors: [] };
}
