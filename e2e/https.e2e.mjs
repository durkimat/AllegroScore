// http and https on one port (tools/make-cert.sh + packages/app/https-same-port.ts): starts its own preview server on a throwaway certificate.
// Needs a built app (npm run build) and openssl.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from './browser.mjs';

const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const dir = mkdtempSync(join(tmpdir(), 'allegro-cert-'));
execFileSync('sh', ['tools/make-cert.sh', '127.0.0.1'], { env: { ...process.env, CERT_DIR: dir }, stdio: 'pipe' });
const port = 4480 + Math.floor(Math.random() * 15);
let log = '';
const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: 'packages/app', env: { ...process.env, CERT_DIR: dir } });
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
const get = (url, ca) => new Promise((done) => {
  if (url.startsWith('http:')) fetch(url).then((r) => done(r.status), (e) => done(e.cause?.code ?? e.message));
  else https.get(url, { ca, agent: false }, (r) => { r.resume(); done(r.statusCode); }).on('error', (e) => done(e.code));
});
try {
  for (let i = 0; i < 100 && (await get(`http://127.0.0.1:${port}/`)) !== 200; i++) await new Promise((r) => setTimeout(r, 100));
  check('plain http still works', (await get(`http://127.0.0.1:${port}/`)) === 200);
  const ca = readFileSync(join(dir, 'ca.crt'));
  check('https answers on the same port, verified against the certificate', (await get(`https://127.0.0.1:${port}/`, ca)) === 200);
  check('and is refused without it', (await get(`https://127.0.0.1:${port}/`)) !== 200);
  check('the log says https is on', /https is on/.test(log));
  const b = await chromium.launch();
  const p = await (await b.newContext({ ignoreHTTPSErrors: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`https://127.0.0.1:${port}/`);
  await p.waitForSelector('.sheet svg', { timeout: 30000 });
  check('the app runs over https, as a secure page that may use a MIDI keyboard', await p.evaluate(() => window.isSecureContext && typeof navigator.requestMIDIAccess === 'function'));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
