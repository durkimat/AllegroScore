import { ProposalStore, applyNotation, serializeNotation } from '@allegroscore/core';
import type { IdGenerator, NewProposal, ProposalRange, Score, ValidationOptions } from '@allegroscore/core';
import type { ProfOption, ProfProvider, ProfReply } from './provider';

export interface AskProfOptions {
  provider: ProfProvider;
  score: Score;
  task: string;
  range: ProposalRange;
  /** Bars of read-only context to include before and after the selection. */
  contextBars?: number;
  nextId: IdGenerator;
  validation?: ValidationOptions;
}

export interface RejectedOption {
  title: string;
  errors: string[];
}

export interface AskProfResult {
  message: string;
  proposals: Omit<NewProposal, 'id'>[];
  /** Options that still failed validation after the one retry. Shown to the user as "Prof couldn't make this work". */
  rejected: RejectedOption[];
}

/**
 * Asks Prof for options and turns each reply into a validated proposal. Options that fail validation get exactly one retry
 * with the validator's errors; if they still fail they are reported, never shown as proposals.
 */
export async function askProf(opts: AskProfOptions): Promise<AskProfResult> {
  const { score, range } = opts;
  const ctx = opts.contextBars ?? 2;
  const from = Math.max(0, range.fromMeasure - ctx);
  const to = Math.min(score.measures.length - 1, range.toMeasure + ctx);
  // Selection staves only; surrounding bars are context but the AI may only change the selection (applyNotation enforces it).
  const notation = serializeNotation(score, { fromMeasure: from, toMeasure: to, staves: range.staves });

  const reply = await opts.provider.ask({ task: opts.task, notation });
  const proposals: AskProfResult['proposals'] = [];
  const rejected: RejectedOption[] = [];

  for (const option of reply.options) {
    let attempt: ProfOption = option;
    let errors: string[] = [];
    for (let tries = 0; tries < 2; tries++) {
      const r = applyNotation(score, attempt.notation, { nextId: opts.nextId, range, ...(opts.validation ? { validation: opts.validation } : {}) });
      errors = r.errors;
      if (errors.length === 0) {
        proposals.push({ title: attempt.title, explanation: attempt.explanation, techniques: attempt.techniques, source: 'prof', range, commands: r.commands });
        break;
      }
      if (tries === 0) {
        const retry: ProfReply = await opts.provider.ask({ task: opts.task, notation, errors, previous: attempt.notation });
        const fixed = retry.options[0];
        if (!fixed) break;
        attempt = fixed;
      }
    }
    if (errors.length > 0) rejected.push({ title: option.title, errors });
  }
  return { message: reply.message, proposals, rejected };
}

/** Convenience for the UI: add every proposal from a result to the store with sequential letters A, B, C... */
export function addProposals(store: ProposalStore, result: AskProfResult, prefix = ''): string[] {
  return result.proposals.map((p, i) => {
    const id = `${prefix}${String.fromCharCode(65 + i)}`;
    store.add({ ...p, id });
    return id;
  });
}
