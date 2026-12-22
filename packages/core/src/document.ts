import { CommandError, applyCommand, isMetadataCommand } from './commands';
import type { Command } from './commands';
import type { Score } from './model';

interface HistoryEntry {
  label: string;
  before: Score;
  after: Score;
}

export type DocumentListener = (score: Score) => void;

/**
 * The live document: the current score plus undo/redo history.
 * Scores are immutable and share structure, so history is a cheap list of snapshots.
 * A batch command is one history entry (this is what accepting a proposal uses).
 */
export class ScoreDocument {
  #score: Score;
  #undo: HistoryEntry[] = [];
  #redo: HistoryEntry[] = [];
  #listeners = new Set<DocumentListener>();
  #revision = 0;
  #locked = false;

  constructor(initial: Score) {
    this.#score = initial;
  }

  /** A locked document refuses every change (a source score open for reference). */
  get locked(): boolean {
    return this.#locked;
  }
  lock(locked: boolean): void {
    this.#locked = locked;
  }

  get score(): Score {
    return this.#score;
  }
  /** Increases on every change (execute, undo, redo). Lets other objects detect that the score moved on. */
  get revision(): number {
    return this.#revision;
  }
  get canUndo(): boolean {
    return this.#undo.length > 0;
  }
  get canRedo(): boolean {
    return this.#redo.length > 0;
  }
  get undoLabel(): string | undefined {
    return this.#undo.at(-1)?.label;
  }
  get redoLabel(): string | undefined {
    return this.#redo.at(-1)?.label;
  }

  /**
   * Applies a command as one undo step. If the command throws, the document is unchanged.
   * Commands that only change passage notes (`isMetadataCommand`) are applied without an undo step: undoing a music edit must never erase
   * the composer's notes or the decision log.
   */
  execute(command: Command, label?: string): void {
    if (this.#locked) throw new CommandError('This score is a locked source. Switch to another score to edit, or unlock it first.');
    const before = this.#score;
    const after = applyCommand(before, command);
    if (!isMetadataCommand(command)) {
      this.#undo.push({ label: label ?? defaultLabel(command), before, after });
      this.#redo = [];
    }
    this.#score = after;
    this.#revision++;
    this.#emit();
  }

  undo(): boolean {
    if (this.#locked) return false;
    const entry = this.#undo.pop();
    if (!entry) return false;
    this.#redo.push(entry);
    this.#score = keepPassages(entry.before, this.#score);
    this.#revision++;
    this.#emit();
    return true;
  }

  redo(): boolean {
    if (this.#locked) return false;
    const entry = this.#redo.pop();
    if (!entry) return false;
    this.#undo.push(entry);
    this.#score = keepPassages(entry.after, this.#score);
    this.#revision++;
    this.#emit();
    return true;
  }

  subscribe(listener: DocumentListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(): void {
    for (const l of this.#listeners) l(this.#score);
  }
}

function defaultLabel(c: Command): string {
  return c.type === 'batch' ? (c.label ?? 'Edit') : c.type;
}

/** Takes the music of `next` but the passages (notes, decisions) of `current`: passages are not part of undo. */
function keepPassages(next: Score, current: Score): Score {
  if (next.passages === current.passages && next.mix === current.mix) return next;
  const { passages: _drop, mix: _mix, ...rest } = next;
  void _drop;
  void _mix;
  return { ...rest, ...(current.passages ? { passages: current.passages } : {}), ...(current.mix ? { mix: current.mix } : {}) };
}
