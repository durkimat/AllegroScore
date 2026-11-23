import { addProposals, askProf, gloriaDemoProvider } from '@allegroscore/ai';
import type { ProfProvider, RejectedOption } from '@allegroscore/ai';
import {
  ProposalStore, ScoreDocument, accidentalAlter, createRandomIds, createSequentialIds, deleteToRest, eventTicks, keyAlter, keyAt, locateEvent,
  normalizeSelection, parseMusicXml, pitchAtStaffPosition, placeEvent, setEventDuration, stepPitch, voiceKey,
} from '@allegroscore/core';
import type { AccidentalChoice, Command, Dots, DurationBase, Score, Selection } from '@allegroscore/core';
import { ScoreRenderer, WorkerBackend, wrapWorker } from '@allegroscore/render';
import choirXml from '../../core/fixtures/choir-gloria.musicxml?raw';

export type ViewMode = 'full' | 'focus';
export type Level = 'learn' | 'compose';
export type Tool = 'select' | 'note' | 'rest';

/** Where a pointer landed on a staff, as the editor sees it. */
export interface EntryTarget {
  part: string;
  staff: number;
  measure: number;
  startTicks: number;
  halfSpaces: number;
}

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
  // Note entry state
  tool: Tool = 'select';
  entryDuration: DurationBase = 'quarter';
  entryDots: Dots = 0;
  entryAccidental: AccidentalChoice = '';
  selectedEventId: string | null = null;
  /** A short message about the last edit that did not work (shown in the status bar). */
  notice: string | null = null;
  /** Changes with every new notice so the UI can restart its fade-out. */
  noticeSeq = 0;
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

  /* ---------- note entry (pointer / touch) ---------- */

  /** Runs an edit; on failure shows the reason instead of changing anything. Drops proposals the edit made stale. */
  #edit(fn: () => void): boolean {
    try {
      fn();
      this.notice = null;
      for (const p of [...this.proposals.proposals]) if (this.proposals.status(p.id) !== 'fresh') this.proposals.reject(p.id);
      this.#bump();
      return true;
    } catch (e) {
      this.notice = (e as Error).message;
      this.noticeSeq++;
      this.#bump();
      return false;
    }
  }

  #guardPreview(): void {
    if (this.proposals.visible.length > 0) throw new Error('Accept or reject the proposal you are previewing before editing.');
  }

  setTool(tool: Tool): void {
    this.tool = tool;
    if (tool !== 'select') this.selectedEventId = null;
    this.notice = null;
    this.#bump();
  }
  selectEvent(id: string | null): void {
    this.selectedEventId = id && locateEvent(this.doc.score, id) ? id : null;
    this.#bump();
    if (this.selectedEventId && this.tool === 'select') {
      const e = locateEvent(this.doc.score, this.selectedEventId)!.event;
      this.entryDuration = e.duration.base;
      this.entryDots = e.duration.dots;
    }
  }
  get selectedEvent() {
    return this.selectedEventId ? locateEvent(this.doc.score, this.selectedEventId)?.event : undefined;
  }

  setEntryDuration(base: DurationBase): void {
    this.entryDuration = base;
    const id = this.tool === 'select' ? this.selectedEventId : null;
    if (id) this.#edit(() => { this.#guardPreview(); this.doc.execute(setEventDuration(this.doc.score, id, { base, dots: this.entryDots }, this.nextId)); });
    else this.#bump();
  }
  toggleDot(): void {
    this.entryDots = this.entryDots === 0 ? 1 : 0;
    const id = this.tool === 'select' ? this.selectedEventId : null;
    if (id) this.#edit(() => { this.#guardPreview(); this.doc.execute(setEventDuration(this.doc.score, id, { base: this.entryDuration, dots: this.entryDots }, this.nextId)); });
    else this.#bump();
  }
  setAccidental(a: AccidentalChoice): void {
    const next: AccidentalChoice = this.entryAccidental === a ? '' : a;
    this.entryAccidental = next;
    const sel = this.tool === 'select' ? this.selectedEvent : undefined;
    if (sel && sel.pitches.length > 0) {
      this.#edit(() => {
        this.#guardPreview();
        const loc = locateEvent(this.doc.score, sel.id)!;
        const key = keyAt(this.doc.score, loc.measureIndex);
        const pitches = sel.pitches.map((p) => ({ ...p, alter: accidentalAlter(next) ?? keyAlter(key, p.step) }));
        this.doc.execute({ type: 'setPitches', eventId: sel.id, pitches }, 'Change accidental');
      });
    } else this.#bump();
  }
  /** Moves the selected note up or down by a letter step. */
  stepSelected(direction: 1 | -1): void {
    const sel = this.selectedEvent;
    if (!sel || sel.pitches.length === 0) return;
    this.#edit(() => {
      this.#guardPreview();
      const key = keyAt(this.doc.score, locateEvent(this.doc.score, sel.id)!.measureIndex);
      this.doc.execute({ type: 'setPitches', eventId: sel.id, pitches: sel.pitches.map((p) => stepPitch(p, direction, key)) }, direction > 0 ? 'Move up' : 'Move down');
    });
  }
  deleteSelected(): void {
    const id = this.selectedEventId;
    if (!id) return;
    this.#edit(() => { this.#guardPreview(); this.doc.execute(deleteToRest(this.doc.score, id), 'Delete note'); });
  }

  /** Places a note or rest where the pointer landed, then selects it so it can be nudged. */
  placeAt(t: EntryTarget): void {
    this.#edit(() => {
      this.#guardPreview();
      const score = this.doc.score;
      const part = score.parts.find((p) => p.id === t.part)!;
      const clef = part.staves[t.staff]!.clef;
      const pitches = this.tool === 'rest' ? [] : [pitchAtStaffPosition(clef, t.halfSpaces, keyAt(score, t.measure), this.entryAccidental)];
      const measureId = score.measures[t.measure]!.id;
      const voice = { part: t.part, staff: t.staff, voice: 1 };
      const cmd: Command = placeEvent(score, { measureId, voice, startTicks: t.startTicks, duration: { base: this.entryDuration, dots: this.entryDots }, pitches }, this.nextId);
      this.doc.execute(cmd);
      // Select what we just placed.
      let at = 0;
      for (const e of this.doc.score.measures[t.measure]!.voices[voiceKey(voice)] ?? []) {
        if (at === t.startTicks) {
          this.selectedEventId = e.id;
          break;
        }
        at += eventTicks(e);
      }
    });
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
    this.#dropMissingSelection();
  }
  redo(): void {
    this.doc.redo();
    this.#dropMissingSelection();
  }
  #dropMissingSelection(): void {
    if (this.selectedEventId && !locateEvent(this.doc.score, this.selectedEventId)) this.selectedEventId = null;
    this.#bump();
  }

  #bump(): void {
    this.#version++;
    for (const l of this.#listeners) l();
  }
}
