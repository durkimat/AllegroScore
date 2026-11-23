import { addProposals, askProf, gloriaDemoProvider } from '@allegroscore/ai';
import type { ProfProvider, RejectedOption } from '@allegroscore/ai';
import { ProposalStore, ScoreDocument, createRandomIds, createSequentialIds, normalizeSelection, parseMusicXml } from '@allegroscore/core';
import type { Score, Selection } from '@allegroscore/core';
import { ScoreRenderer, WorkerBackend, wrapWorker } from '@allegroscore/render';
import choirXml from '../../core/fixtures/choir-gloria.musicxml?raw';

export type ViewMode = 'full' | 'focus';
export type Level = 'learn' | 'compose';

export interface ProfLog {
  task: string;
  message: string;
  rejected: RejectedOption[];
}

/**
 * Everything the UI needs, in one observable object. React reads it through `useSyncExternalStore` (see App.tsx).
 * Core objects (document, proposals) stay UI-free; this class only coordinates them.
 */
export class AppModel {
  readonly doc: ScoreDocument;
  readonly proposals: ProposalStore;
  readonly renderer: ScoreRenderer;
  readonly provider: ProfProvider;
  readonly nextId = createRandomIds();
  selection: Selection;
  view: ViewMode = typeof window !== 'undefined' && window.innerWidth <= 700 ? 'focus' : 'full';
  level: Level = 'learn';
  thinking = false;
  log: ProfLog | null = null;
  error: string | null = null;
  #version = 0;
  #listeners = new Set<() => void>();

  constructor(options: { score?: Score; provider?: ProfProvider; backend?: ConstructorParameters<typeof ScoreRenderer>[0] } = {}) {
    const score = options.score ?? parseMusicXml(choirXml, createSequentialIds()).score;
    this.doc = new ScoreDocument(score);
    this.proposals = new ProposalStore(this.doc);
    this.provider = options.provider ?? gloriaDemoProvider();
    const backend =
      options.backend ?? new WorkerBackend(wrapWorker(new Worker(new URL('../../render/src/worker.ts', import.meta.url), { type: 'module' })));
    this.renderer = new ScoreRenderer(backend);
    this.selection = { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 4, toMeasure: 5 };
    this.doc.subscribe(() => this.#bump());
    this.proposals.subscribe(() => this.#bump());
  }

  get version(): number {
    return this.#version;
  }
  subscribe = (l: () => void): (() => void) => {
    this.#listeners.add(l);
    return () => this.#listeners.delete(l);
  };
  getVersion = (): number => this.#version;

  /** The score the user is looking at: the visible proposal's preview if one is shown, else the real score. */
  get displayed(): Score {
    const shown = this.proposals.visible[0];
    return shown ? shown.preview : this.doc.score;
  }

  select(sel: Selection): void {
    this.selection = normalizeSelection(this.doc.score, sel);
    this.proposals.clear();
    this.log = null;
    this.error = null;
    this.#bump();
  }
  setView(view: ViewMode): void {
    this.view = view;
    this.#bump();
  }
  setLevel(level: Level): void {
    this.level = level;
    this.#bump();
  }

  async ask(task: string): Promise<void> {
    this.thinking = true;
    this.error = null;
    this.proposals.clear();
    this.#bump();
    try {
      const sel = this.selection;
      const result = await askProf({
        provider: this.provider,
        score: this.doc.score,
        task,
        range: { fromMeasure: sel.fromMeasure, toMeasure: sel.toMeasure, staves: sel.staves },
        nextId: this.nextId,
      });
      this.log = { task, message: result.message, rejected: result.rejected };
      const ids = addProposals(this.proposals, result);
      if (ids[0]) this.proposals.showOnly(ids[0]);
    } catch (e) {
      this.error = (e as Error).message;
    } finally {
      this.thinking = false;
      this.#bump();
    }
  }

  accept(id: string): void {
    try {
      this.proposals.accept(id);
      this.error = null;
      // Options made against the old score are stale now; keep only those that still apply cleanly.
      for (const p of [...this.proposals.proposals]) if (this.proposals.status(p.id) !== 'fresh') this.proposals.reject(p.id);
    } catch (e) {
      this.error = (e as Error).message;
    }
    this.#bump();
  }
  reject(id: string): void {
    this.proposals.reject(id);
  }
  undo(): void {
    this.doc.undo();
  }
  redo(): void {
    this.doc.redo();
  }

  #bump(): void {
    this.#version++;
    for (const l of this.#listeners) l();
  }
}
