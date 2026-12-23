import { applyCommand, createScore, createSequentialIds, PART_PRESETS, textToKey, uniquePartId } from '@allegroscore/core';
import type { Part, Score } from '@allegroscore/core';

/** One score being worked on, its undo history and the options (previews) not yet taken: the state a tool conversation shares. No files here: see `Session`. */
export interface Preview {
  id: string;
  score: Score;
  /** The score version it was made against: a preview is stale once another change has been committed. */
  base: number;
  bars: [number, number];
  title: string;
}

const MAX_HISTORY = 50;
const MAX_PREVIEWS = 20;
const SNAPSHOT_HISTORY = 5;

export interface SessionSnapshot {
  score: Score;
  version: number;
  history: Score[];
  previews: Preview[];
  previewCount: number;
}

export class ScoreSession {
  score: Score | undefined;
  /** Counts committed changes. */
  version = 0;
  readonly history: Score[] = [];
  readonly previews = new Map<string, Preview>();
  /** Gives every note a new identity across the whole session, so edits never collide with notes read from a file. */
  nextId = createSequentialIds(1_000_000);
  #previewCount = 0;
  /** The file the score was opened from or last saved to (for the user's information). */
  file: string | undefined;
  /** What to say when a tool needs a score and there is none. */
  protected noScore = 'No score is open. Use pull_live_score to take the one open in AllegroScore.';

  need(): Score {
    if (!this.score) throw new Error(this.noScore);
    return this.score;
  }

  /** Starts a different score (nothing carries over: history and previews belong to the old one). */
  replace(score: Score): void {
    this.score = score;
    this.version++;
    this.history.length = 0;
    this.previews.clear();
  }

  create(opts: { parts: string[]; bars: number; key?: string; beats?: number; beatType?: number; tempo?: number; style?: string; title?: string }): Score {
    if (opts.bars < 1 || opts.bars > 400) throw new Error('bars must be between 1 and 400.');
    const parts: { id: string; name: string; clefs: Part['staves'][number]['clef'][]; sound: string }[] = [];
    for (const key of opts.parts) {
      const preset = PART_PRESETS.find((p) => p.key === key);
      if (!preset) throw new Error(`Unknown part "${key}". Choose from: ${PART_PRESETS.map((p) => p.key).join(', ')}.`);
      const id = uniquePartId({ parts: parts.map((p) => ({ id: p.id })) } as unknown as Score, preset.idStem);
      parts.push({ id, name: parts.some((p) => p.name === preset.name) ? `${preset.name} ${parts.filter((p) => p.name.startsWith(preset.name)).length + 1}` : preset.name, clefs: preset.clefs, sound: preset.sound });
    }
    const [tonic, mode] = (opts.key ?? 'C major').split(' ');
    const key = tonic && mode ? textToKey(tonic, mode) : undefined;
    if (!key) throw new Error(`Unknown key "${opts.key}". Write it like "G major", "E minor" or "Bb major".`);
    let s = createScore({ parts, measures: opts.bars, key, time: { beats: opts.beats ?? 4, beatType: opts.beatType ?? 4 }, ...(opts.tempo ? { tempoBpm: opts.tempo } : {}) }, createSequentialIds(1));
    if (opts.title) s = applyCommand(s, { type: 'setTitle', title: opts.title });
    if (opts.style) s = applyCommand(s, { type: 'setStyle', style: opts.style });
    this.replace(s);
    this.file = undefined;
    return s;
  }

  addPreview(score: Score, bars: [number, number], title: string): Preview {
    const id = `p${++this.#previewCount}`;
    const preview: Preview = { id, score, base: this.version, bars, title };
    this.previews.set(id, preview);
    while (this.previews.size > MAX_PREVIEWS) this.previews.delete(this.previews.keys().next().value!);
    return preview;
  }

  /** Makes a preview the current score (one undo step). The previews made against the old score are now stale. */
  commit(id: string): Preview {
    const p = this.previews.get(id);
    if (!p) throw new Error(`There is no preview "${id}" (previews are kept only for the last ${MAX_PREVIEWS}, and a new score clears them).`);
    if (p.base !== this.version) throw new Error(`Preview ${id} was made before the score last changed, so it no longer fits. Run apply_notation again on the current score.`);
    this.push(p.score);
    this.previews.delete(id);
    return p;
  }

  push(score: Score): void {
    this.history.push(this.need());
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.score = score;
    this.version++;
    this.autosave();
  }

  undo(steps: number): number {
    let n = 0;
    while (n < steps && this.history.length > 0) {
      this.score = this.history.pop()!;
      n++;
    }
    if (n > 0) { this.version++; this.autosave(); }
    return n;
  }

  /** What has to be kept for the conversation to carry on after a restart. Only a few undo steps: scores are large. */
  snapshot(): SessionSnapshot | undefined {
    return this.score && { score: this.score, version: this.version, history: this.history.slice(-SNAPSHOT_HISTORY), previews: [...this.previews.values()], previewCount: this.#previewCount };
  }

  restore(s: SessionSnapshot): void {
    this.score = s.score;
    this.version = s.version;
    this.history.splice(0, Infinity, ...s.history);
    this.previews.clear();
    for (const p of s.previews) this.previews.set(p.id, p);
    this.#previewCount = s.previewCount;
    // the clock keeps new note identities clear of every one handed out before the restart
    this.nextId = createSequentialIds(Date.now() * 1000);
  }

  /** Keeps a copy somewhere safe, where there is somewhere. */
  autosave(): void {}
}
