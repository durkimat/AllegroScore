// Runs every browser check: builds the app, serves it on its own port, runs each e2e/*.e2e.mjs in turn and prints one summary.
//   npm run test:e2e                 all of them
//   npm run test:e2e -- app midi     only these
// Exits with a failure if any check fails. On a minimal Linux image Chromium may need LD_LIBRARY_PATH (see e2e/README.md).
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import net from 'node:net';

const only = process.argv.slice(2);
const names = readdirSync('e2e').filter((f) => f.endsWith('.e2e.mjs')).map((f) => f.replace('.e2e.mjs', '')).sort().filter((n) => only.length === 0 || only.includes(n));
if (names.length === 0 || only.some((n) => !names.includes(n))) {
  console.error(`No such check. There are: ${readdirSync('e2e').filter((f) => f.endsWith('.e2e.mjs')).map((f) => f.replace('.e2e.mjs', '')).join(', ')}`);
  process.exit(2);
}
const answers = (port, host) => new Promise((resolve) => {
  const s = net.connect({ port, host }, () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});
// a program may listen on either loopback address, and "localhost" can mean both
const busy = async (port) => (await answers(port, '127.0.0.1')) || (await answers(port, '::1'));

const build = spawnSync('npm', ['run', 'build'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (build.status !== 0) {
  console.error(`${build.stdout ?? ''}${build.stderr ?? ''}\nThe build failed; nothing was tested.`);
  process.exit(1);
}
let port = 4190;
while (await busy(port)) port++;
const server = spawn(process.execPath, ['../../node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: 'packages/app', stdio: 'ignore' });
const url = `http://localhost:${port}/`;
const results = [];
try {
  for (let i = 0; !(await busy(port)); i++) {
    if (i > 100) throw new Error('The preview server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  for (const name of names) {
    // The assistant link looks for a tool server on a fixed set of ports, and finds someone else's first.
    if (name === 'assistant-link' && (await busy(47321))) {
      results.push({ name, state: 'SKIPPED', detail: 'another AllegroScore tool server is running on port 47321' });
      console.log(`${name}: SKIPPED`);
      continue;
    }
    const r = spawnSync(process.execPath, [`e2e/${name}.e2e.mjs`], { env: { ...process.env, APP_URL: url }, encoding: 'utf8', timeout: 900_000, maxBuffer: 64 * 1024 * 1024 });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    const passed = (out.match(/^PASS /gm) ?? []).length;
    const failed = out.split('\n').filter((l) => l.startsWith('FAIL '));
    const ok = r.status === 0 && failed.length === 0 && passed > 0;
    results.push({ name, state: ok ? 'ok' : 'FAILED', detail: `${passed} passed, ${failed.length} failed` });
    console.log(`${name}: ${ok ? 'ok' : 'FAILED'} (${passed} passed, ${failed.length} failed)`);
    if (!ok) console.log(failed.slice(0, 10).join('\n') || out.split('\n').slice(-15).join('\n'));
  }
} finally {
  server.kill();
}
console.log('\nSummary');
for (const r of results) console.log(`  ${r.state.padEnd(8)} ${r.name.padEnd(16)} ${r.detail}`);
process.exit(results.some((r) => r.state === 'FAILED') ? 1 : 0);
