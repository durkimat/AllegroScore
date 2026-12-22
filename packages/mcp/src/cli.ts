import { execFileSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

/** `helper --allow <address> [...]`: the addresses given, in order. */
export function parseAllow(args: string[]): string[] {
  const allow: string[] = [];
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] !== '--allow' || !args[i + 1]) throw new Error(`Expected --allow followed by the app's address, not "${args.slice(i).join(' ')}".`);
    allow.push(new URL(args[i + 1]!).origin);
  }
  if (allow.length === 0) throw new Error('Say which app may connect: --allow http://address-of-your-AllegroScore');
  return allow;
}

export function findClaude(env: NodeJS.ProcessEnv = process.env): string {
  if (env.ALLEGROSCORE_CLAUDE) return env.ALLEGROSCORE_CLAUDE;
  for (const dir of [...(env.PATH ?? '').split(delimiter), join(homedir(), '.local', 'bin')]) {
    const path = join(dir, 'claude');
    try { accessSync(path, constants.X_OK); return path; } catch { /* not in this folder */ }
  }
  throw new Error('Claude Code was not found. Install it, run "claude" once to sign in, then run this again.');
}

/** A systemd user unit that keeps the helper running. Paths and addresses are quoted so that spaces survive. */
export function serviceUnit(node: string, script: string, claude: string, allow: string[]): string {
  const q = (s: string) => `"${s.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('%', '%%')}"`;
  return `[Unit]
Description=AllegroScore helper (chat with your Claude inside AllegroScore)

[Service]
Environment=${q(`ALLEGROSCORE_CLAUDE=${claude}`)}
ExecStart=${[node, script, 'helper', ...allow.flatMap((a) => ['--allow', a])].map(q).join(' ')}
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
`;
}

/** Writes the unit and starts it now and at every login (Linux with systemd). */
export function installService(script: string, allow: string[]): string {
  if (process.platform !== 'linux') throw new Error('Starting at login is only set up for Linux so far. Run the "helper" command instead and leave its window open.');
  const unit = join(homedir(), '.config', 'systemd', 'user', 'allegroscore-helper.service');
  mkdirSync(dirname(unit), { recursive: true });
  writeFileSync(unit, serviceUnit(process.execPath, script, findClaude(), allow));
  for (const args of [['daemon-reload'], ['enable', 'allegroscore-helper'], ['restart', 'allegroscore-helper']]) execFileSync('systemctl', ['--user', ...args], { stdio: 'inherit' });
  return unit;
}
