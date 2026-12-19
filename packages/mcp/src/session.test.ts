import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from './session.js';

describe('the workspace folder from the environment', () => {
  const saved = process.env.ALLEGROSCORE_WORKSPACE;
  const made: string[] = [];
  afterEach(() => {
    if (saved === undefined) delete process.env.ALLEGROSCORE_WORKSPACE;
    else process.env.ALLEGROSCORE_WORKSPACE = saved;
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('uses the folder it is given', () => {
    const dir = mkdtempSync(join(tmpdir(), 'allegro-ws-'));
    made.push(dir);
    process.env.ALLEGROSCORE_WORKSPACE = dir;
    expect(new Session().workspace).toBe(dir);
  });

  it('treats an unfilled extension placeholder as not set, rather than making a folder named after it', () => {
    const home = mkdtempSync(join(tmpdir(), 'allegro-home-'));
    made.push(home);
    const oldHome = process.env.HOME;
    process.env.HOME = home;
    process.env.ALLEGROSCORE_WORKSPACE = '${user_config.workspace_dir}';
    try {
      const ws = new Session().workspace;
      expect(ws).toBe(join(home, 'AllegroScore-workspace'));
    } finally {
      process.env.HOME = oldHome;
    }
  });
});
