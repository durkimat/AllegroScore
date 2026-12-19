import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { applyCommand, createScore, createSequentialIds, parseScoreFile, writeMusicXml, PART_PRESETS, textToKey, uniquePartId } from '@allegroscore/core';
import type { Part, Score } from '@allegroscore/core';

/** One score being worked on, its undo history and the options (previews) not yet taken: the state a tool conversation shares. */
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
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const SCORE_FILES = new Set(['.musicxml', '.xml', '.mxl', '.mid', '.midi']);

export class Session {
  score: Score | undefined;
  /** Counts committed changes. */
  version = 0;
  readonly history: Score[] = [];
  readonly previews = new Map<string, Preview>();
  /** Gives every note a new identity across the whole session, so edits never collide with notes read from a file. */
  readonly nextId = createSequentialIds(1_000_000);
  #previewCount = 0;
  readonly workspace: string;
  /** The file the score was opened from or last saved to (for the user's information). */
  file: string | undefined;

  constructor(workspace?: string) {
    // an extension host that could not fill in the folder setting leaves its placeholder text behind: that means "not set"
    const fromEnv = process.env.ALLEGROSCORE_WORKSPACE?.trim();
    this.workspace = resolve(workspace ?? (fromEnv && !fromEnv.includes('${') ? fromEnv : undefined) ?? join(homedir(), 'AllegroScore-workspace'));
    mkdirSync(this.workspace, { recursive: true });
  }

  need(): Score {
    if (!this.score) throw new Error('No score is open. Use open_score (a file in the workspace) or new_score first.');
    return this.score;
  }

  /** A path inside the workspace, or an error: tools never read or write anywhere else. */
  path(name: string, kind: 'score' | 'any' = 'any'): string {
    if (!name || name.includes('\0')) throw new Error('A file name is needed.');
    const full = resolve(this.workspace, name);
    if (full !== this.workspace && !full.startsWith(this.workspace + sep)) throw new Error(`"${name}" is outside the workspace (${this.workspace}); give a name relative to it.`);
    if (kind === 'score' && !SCORE_FILES.has(extname(full).toLowerCase())) throw new Error(`"${basename(full)}" is not a score file (.musicxml, .xml, .mxl, .mid or .midi).`);
    // a shortcut (symbolic link) inside the workspace must not lead out of it: judge the real location of the nearest part that exists
    let real = full;
    while (!existsSync(real) && real !== dirname(real)) real = dirname(real);
    const root = realpathSync(this.workspace);
    const where = realpathSync(real);
    if (where !== root && !where.startsWith(root + sep)) throw new Error(`"${name}" leads outside the workspace (${this.workspace}); only files inside it can be used.`);
    return full;
  }

  files(): { name: string; bytes: number; modified: string }[] {
    const out: { name: string; bytes: number; modified: string }[] = [];
    const walk = (dir: string, prefix: string, depth: number) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith('.')) continue;
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        if (e.isDirectory() && depth < 2) walk(join(dir, e.name), rel, depth + 1);
        else if (e.isFile() && SCORE_FILES.has(extname(e.name).toLowerCase())) {
          const st = statSync(join(dir, e.name));
          out.push({ name: rel, bytes: st.size, modified: st.mtime.toISOString().slice(0, 16).replace('T', ' ') });
        }
      }
    };
    walk(this.workspace, '', 0);
    return out.sort((a, b) => b.modified.localeCompare(a.modified));
  }

  open(name: string): { score: Score; warnings: string[] } {
    const full = this.path(name, 'score');
    if (!existsSync(full)) throw new Error(`There is no file "${name}" in the workspace. list_workspace shows what is there.`);
    if (statSync(full).size > MAX_FILE_BYTES) throw new Error(`"${name}" is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
    const r = parseScoreFile(new Uint8Array(readFileSync(full)), createSequentialIds(1));
    this.replace(r.score);
    this.file = name;
    return { score: r.score, warnings: r.warnings.map((w) => `${w.code}${w.measure ? ` (bar ${w.measure})` : ''}: ${w.message}`) };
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

  /** A copy of the working score in the workspace after every change, so an interrupted conversation loses nothing. */
  autosave(): void {
    if (!this.score) return;
    writeFileSync(join(this.workspace, '_autosave.musicxml'), writeMusicXml(this.score, { extended: true }));
  }

  save(name: string, content: string | Uint8Array, overwrite: boolean): string {
    const full = this.path(name);
    if (existsSync(full) && !overwrite) throw new Error(`"${name}" already exists. Choose another name, or pass overwrite: true if you mean to replace it.`);
    mkdirSync(resolve(full, '..'), { recursive: true });
    writeFileSync(full, content);
    return full;
  }
}
