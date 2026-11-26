import { applyCommand, keyAt, locateEvent, stepPitch } from '@allegroscore/core';
import type { Command, Problem, Score } from '@allegroscore/core';

export interface Judgement {
  /** Messages of the errors this set of commands introduces. */
  errors: string[];
  /** Those errors as problems (with the notes involved). */
  problems: Problem[];
}

export interface Repair {
  commands: Command[];
  /** Notes the engine moved. */
  moved: number;
}

/**
 * The rules engine's own fix for an option that breaks a rule: it tries moving the offending notes (only notes the option itself wrote) up or down a
 * step or two in the key, keeping a change only if it leaves fewer rule errors, and repeats. If that reaches no errors the repaired commands are
 * returned; otherwise nothing is changed (the model is asked again instead). It saves a trip to the model and puts correctness in our code.
 */
export function repairErrors(score: Score, commands: Command[], changed: Set<string>, judge: (commands: Command[]) => Judgement, maxRounds = 6): Repair | undefined {
  let cur = commands;
  let state = judge(cur);
  let moved = 0;
  for (let round = 0; round < maxRounds && state.errors.length > 0; round++) {
    const preview = applyCommand(score, { type: 'batch', commands: cur });
    const ids = [...new Set(state.problems.flatMap((p) => p.eventIds ?? []))].filter((id) => changed.has(id));
    let best: { cmd: Command; state: Judgement; size: number } | undefined;
    for (const id of ids) {
      const loc = locateEvent(preview, id);
      // a chord is left alone: moving all its notes together would rewrite it
      if (!loc || loc.event.pitches.length !== 1) continue;
      const key = keyAt(preview, loc.measureIndex);
      for (const k of [1, -1, 2, -2]) {
        const cmd: Command = { type: 'setPitches', eventId: id, pitches: loc.event.pitches.map((p) => stepPitch(p, k, key)) };
        const trial = judge([...cur, cmd]);
        if (trial.errors.length < state.errors.length && (!best || trial.errors.length < best.state.errors.length || (trial.errors.length === best.state.errors.length && Math.abs(k) < best.size))) {
          best = { cmd, state: trial, size: Math.abs(k) };
        }
      }
    }
    if (!best) return undefined;
    cur = [...cur, best.cmd];
    state = best.state;
    moved++;
  }
  return state.errors.length === 0 && moved > 0 ? { commands: cur, moved } : undefined;
}
