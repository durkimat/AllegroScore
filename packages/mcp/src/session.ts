import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { createSequentialIds, parseScoreFile, writeMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { ScoreSession } from './score-session';

export type { Preview } from './score-session';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const SCORE_FILES = new Set(['.musicxml', '.xml', '.mxl', '.mid', '.midi']);

/** A session on the composer's own computer, with a workspace folder of score files. */
export class Session extends ScoreSession {
  readonly workspace: string;
  protected override noScore = 'No score is open. Use open_score (a file in the workspace) or new_score first.';

  constructor(workspace?: string) {
    super();
    // an extension host that could not fill in the folder setting leaves its placeholder text behind: that means "not set"
    const fromEnv = process.env.ALLEGROSCORE_WORKSPACE?.trim();
    this.workspace = resolve(workspace ?? (fromEnv && !fromEnv.includes('${') ? fromEnv : undefined) ?? join(homedir(), 'AllegroScore-workspace'));
    mkdirSync(this.workspace, { recursive: true });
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

  /** A copy of the working score in the workspace after every change, so an interrupted conversation loses nothing. */
  override autosave(): void {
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
