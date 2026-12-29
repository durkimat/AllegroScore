import { applyCommand } from '../commands';
import type { Command } from '../commands';
import type { ScoreDocument } from '../document';
import type { Score } from '../model';
import type { EventDiff } from '../notation/apply';
import { diffScores, rangeUnchanged } from './diff';
import type { ProposalRange } from './diff';
import type { RuleReport } from '../rules';

export interface TechniqueCitation {
  /** ID in the technique library, e.g. `suspension.4-3`. */
  id: string;
  /** Short note on where/how it was applied. */
  applied: string;
}

/** `library` is built by the engine's own harmoniser (no AI involved); `assistant` was sent by an assistant the composer linked to the app. */
export type ProposalSource = 'prof' | 'user' | 'library' | 'assistant';

export interface Proposal {
  id: string;
  title: string;
  explanation: string;
  techniques: TechniqueCitation[];
  source: ProposalSource;
  range: ProposalRange;
  /** The commands that make up the proposal. Applied as one batch (one undo step) when accepted. */
  commands: Command[];
  /** The score the proposal was made against. */
  base: Score;
  /** Result of applying `commands` to `base`. */
  preview: Score;
  /** What differs between base and preview inside the range. Kept in sync if the proposal is edited. */
  diff: EventDiff;
  /** Colour slot, assigned in the order proposals are added (0 = A, 1 = B, ...). */
  slot: number;
  /** What the rule checker found for this proposal (computed, not claimed by the AI). */
  checks: RuleReport[];
}

export type ProposalStatus = 'fresh' | 'stale' | 'invalid';

export interface NewProposal {
  id: string;
  title: string;
  explanation?: string;
  techniques?: TechniqueCitation[];
  source?: ProposalSource;
  range: ProposalRange;
  commands: Command[];
  checks?: RuleReport[];
}

type Listener = () => void;

/**
 * Holds the pending proposals for a document: add, show/hide, edit, accept, reject.
 * Proposals never change the score until accepted. Accepting is one batch command, so it is one undo step.
 */
export class ProposalStore {
  #items: Proposal[] = [];
  #visible = new Set<string>();
  #nextSlot = 0;
  #listeners = new Set<Listener>();

  constructor(private readonly doc: ScoreDocument) {}

  get proposals(): readonly Proposal[] {
    return this.#items;
  }
  get(id: string): Proposal {
    const p = this.#items.find((x) => x.id === id);
    if (!p) throw new Error(`Unknown proposal '${id}'`);
    return p;
  }
  isVisible(id: string): boolean {
    return this.#visible.has(id);
  }
  /** Proposals currently drawn on the score. */
  get visible(): Proposal[] {
    return this.#items.filter((p) => this.#visible.has(p.id));
  }

  /** Adds a proposal made against the current score. Throws if its commands do not apply. */
  add(input: NewProposal): Proposal {
    if (this.#items.some((p) => p.id === input.id)) throw new Error(`Proposal '${input.id}' already exists`);
    const base = this.doc.score;
    const preview = applyCommand(base, { type: 'batch', commands: input.commands });
    const proposal: Proposal = {
      id: input.id,
      title: input.title,
      explanation: input.explanation ?? '',
      techniques: input.techniques ?? [],
      source: input.source ?? 'prof',
      range: input.range,
      commands: input.commands,
      base,
      preview,
      diff: diffScores(base, preview, input.range),
      slot: this.#nextSlot++,
      checks: input.checks ?? [],
    };
    this.#items.push(proposal);
    this.#emit();
    return proposal;
  }

  show(id: string): void {
    this.get(id);
    this.#visible.add(id);
    this.#emit();
  }
  hide(id: string): void {
    this.#visible.delete(id);
    this.#emit();
  }
  /** Shows exactly one proposal (the usual "preview this option" action). */
  showOnly(id: string | null): void {
    this.#visible.clear();
    if (id !== null) {
      this.get(id);
      this.#visible.add(id);
    }
    this.#emit();
  }

  #now = new WeakMap<Proposal, { on: Score; result: Score }>();

  /**
   * The score as it would look if this proposal were accepted now, so that what has changed since it arrived (an instrument, a name, bars elsewhere) is seen
   * and heard. A proposal that can no longer be accepted shows as it was made.
   */
  previewScore(id: string): Score {
    const p = this.get(id);
    const on = this.doc.score;
    const cached = this.#now.get(p);
    if (cached?.on === on) return cached.result;
    const result = this.status(id) === 'fresh' ? applyCommand(on, { type: 'batch', commands: p.commands }) : p.preview;
    this.#now.set(p, { on, result });
    return result;
  }

  /**
   * Edits inside a proposal: applies extra commands on top of the proposal's preview (not on the real score).
   * The diff is recomputed so the overlay shows what the proposal now changes.
   */
  edit(id: string, extra: Command): Proposal {
    const p = this.get(id);
    const preview = applyCommand(p.preview, extra);
    const updated: Proposal = { ...p, commands: [...p.commands, extra], preview, diff: diffScores(p.base, preview, p.range) };
    this.#items = this.#items.map((x) => (x.id === id ? updated : x));
    this.#emit();
    return updated;
  }

  /**
   * `stale`: something inside the proposal's range changed since it was made (another proposal was accepted, or the user edited there).
   * `invalid`: its commands no longer apply to the current score.
   */
  status(id: string): ProposalStatus {
    const p = this.get(id);
    const current = this.doc.score;
    if (rangeUnchanged(p.base, current, p.range)) {
      try {
        applyCommand(current, { type: 'batch', commands: p.commands });
        return 'fresh';
      } catch {
        return 'invalid';
      }
    }
    return 'stale';
  }

  /** Accepts a proposal: applies it to the document as one undo step and removes it. Other proposals are re-checked by `status`. */
  accept(id: string): void {
    const p = this.get(id);
    const status = this.status(id);
    if (status !== 'fresh') throw new Error(`Proposal '${id}' is ${status} and cannot be accepted; ask Prof again`);
    this.doc.execute({ type: 'batch', label: `Accept: ${p.title}`, commands: p.commands });
    this.#remove(id);
  }

  reject(id: string): void {
    this.get(id);
    this.#remove(id);
  }

  clear(): void {
    this.#items = [];
    this.#visible.clear();
    this.#emit();
  }

  subscribe(l: Listener): () => void {
    this.#listeners.add(l);
    return () => this.#listeners.delete(l);
  }

  #remove(id: string): void {
    this.#items = this.#items.filter((p) => p.id !== id);
    this.#visible.delete(id);
    this.#emit();
  }
  #emit(): void {
    for (const l of this.#listeners) l();
  }
}
