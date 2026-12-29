import { applyCommand, applyNotation, checkScoreRules, reportSegments } from '@allegroscore/core';
import type { Command, EventDiff, IdGenerator, Problem, RuleReport, RuleSettings, Score, StaffRef } from '@allegroscore/core';
import { annotateDurationErrors, padShortBars } from './durations';

/**
 * Tests some replacement notation against a score the way Prof tests an option: the notation must read, every voice must add up to its bar, nothing outside the allowed
 * bars and staves may change, and the problems the new music adds (not the ones already there) are reported. Shared by Prof's callers that are not a model: the tool server
 * and the live link to an assistant.
 */
export interface PrepareOptionInput {
  score: Score;
  notation: string;
  /** 0-based inclusive bars the notation may change, and the staves it may write. */
  range: { fromMeasure: number; toMeasure: number; staves: StaffRef[] };
  nextId: IdGenerator;
  settings: RuleSettings;
}

export type PreparedOption =
  | { ok: true; commands: Command[]; preview: Score; diff: EventDiff; note: string; added: Problem[]; /** Errors and warnings that were there before and still are. */ remaining: Problem[]; report: RuleReport[] }
  | { ok: false; errors: string[] };

const key = (p: Problem) => `${p.code}|${p.message}`;

/** The problems the preview has in the bars that the score did not have. */
export function addedProblems(score: Score, preview: Score, range: { fromMeasure: number; toMeasure: number }, settings: RuleSettings) {
  const before = new Set(checkScoreRules(score, range, settings).problems.map(key));
  const after = checkScoreRules(preview, range, settings);
  const added = after.problems.filter((p) => !before.has(key(p)));
  const remaining = after.problems.filter((p) => before.has(key(p)) && p.severity !== 'info');
  return { added, remaining, report: reportSegments(after.segments, added) };
}

export function prepareOption(input: PrepareOptionInput): PreparedOption {
  const { score, range, nextId, settings } = input;
  let notation = input.notation;
  let note = '';
  let applied = applyNotation(score, notation, { nextId, range });
  if (applied.errors.length > 0) {
    // a bar that is merely too short is completed with rests, as Prof does, and the composer is told
    const padded = padShortBars(notation, applied.errors);
    if (padded) {
      const again = applyNotation(score, padded.notation, { nextId, range });
      if (again.errors.length === 0) {
        applied = again;
        notation = padded.notation;
        note = `Bars ${padded.padded.join(', ')} were short, so rests were added to fill them.`;
      }
    }
  }
  if (applied.errors.length > 0) return { ok: false, errors: annotateDurationErrors(notation, applied.errors) };
  const preview = applyCommand(score, { type: 'batch', commands: applied.commands });
  const { added, remaining, report } = addedProblems(score, preview, { fromMeasure: Math.max(0, range.fromMeasure), toMeasure: range.toMeasure }, settings);
  return { ok: true, commands: applied.commands, preview, diff: applied.diff, note, added, remaining, report };
}
