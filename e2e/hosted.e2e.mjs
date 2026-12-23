// The hosted site as it will run on Cloudflare, but entirely on this computer: the real server in Cloudflare's local runtime, a local database and file store, and a
// stand-in for Google. Invite-only sign-in, inviting and removing people, the editor and its sound bank, and signing out. Starts its own server (APP_URL is not used);
// the app must already be built. Usage: node e2e/hosted.e2e.mjs
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';

const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) process.exitCode = 1; };
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

// ---- the stand-in for Google: whoever `person` is at the time "signs in" at once
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
let person = 'owner@example.com';
const codes = new Map();
const b64 = (v) => Buffer.from(v).toString('base64url');
const googlePort = await freePort();
const googleUrl = `http://127.0.0.1:${googlePort}`;
const google = http.createServer((req, res) => {
  const url = new URL(req.url, googleUrl);
  const json = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (url.pathname === '/authorize') {
    const code = `code-${codes.size}`;
    codes.set(code, { email: person, nonce: url.searchParams.get('nonce') });
    res.writeHead(302, { location: `${url.searchParams.get('redirect_uri')}?code=${code}&state=${url.searchParams.get('state')}` });
    return res.end();
  }
  if (url.pathname === '/certs') return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    const { email, nonce } = codes.get(new URLSearchParams(body).get('code'));
    const head = `${b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64(JSON.stringify({ iss: googleUrl, aud: 'local-app', exp: Date.now() / 1000 + 600, sub: email, email, email_verified: true, name: 'Test Person', nonce }))}`;
    json({ id_token: `${head}.${sign('RSA-SHA256', Buffer.from(head), privateKey).toString('base64url')}` });
  });
}).listen(googlePort, '127.0.0.1');

// ---- the server
const state = mkdtempSync(path.join(tmpdir(), 'allegro-hosted-'));
const cwd = 'packages/server';
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' };
const wrangler = path.resolve('node_modules/wrangler/bin/wrangler.js');
const run = (...args) => {
  const r = spawnSync(process.execPath, [wrangler, ...args, '--local', '--persist-to', state], { cwd, env, encoding: 'utf8', timeout: 120_000 });
  if (r.status !== 0) throw new Error(`wrangler ${args.join(' ')} failed:\n${r.stdout}${r.stderr}`);
};
const bank = 'packages/app/dist/packs/musescore-general/MuseScore_General.sf3';
let server;
let browser;
try {
  run('d1', 'migrations', 'apply', 'DB');
  const haveBank = existsSync(bank);
  if (haveBank) run('r2', 'object', 'put', 'allegroscore-local/MuseScore_General.sf3', '--file', path.resolve(bank));
  const port = await freePort();
  const site = `http://localhost:${port}`;
  const vars = { GOOGLE_CLIENT_ID: 'local-app', GOOGLE_CLIENT_SECRET: 'local-secret', ADMIN_EMAILS: 'owner@example.com', LOCAL_GOOGLE_URL: googleUrl };
  server = spawn(process.execPath, [wrangler, 'dev', '--local', '--persist-to', state, '--port', String(port), '--inspector-port', String(await freePort()), '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  for (let i = 0; ; i++) {
    if (await fetch(`${site}/healthz`).then(() => true, () => false)) break;
    if (i > 300) throw new Error(`the server did not start:\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  const health = await (await fetch(`${site}/healthz`)).json();
  check('the health page reports every part', health.checks.database && health.checks.signIn && health.checks.owner && health.checks.soundBank === haveBank, JSON.stringify(health));
  check('the app files are not given to someone signed out', (await fetch(`${site}/index.html`)).status === 401);

  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const visit = async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await context.newPage();
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(site);
    return p;
  };
  const signIn = async (p, email) => { person = email; await p.getByRole('link', { name: /Continue with Google|Try another account/ }).click(); await p.waitForLoadState(); };

  const friend = await visit();
  check('a visitor is asked to sign in', friend.url().endsWith('/signin'));
  await signIn(friend, 'friend@example.com');
  check('someone not invited is told so, with their address', /not on the list yet[\s\S]*friend@example\.com/.test(await friend.locator('main').textContent()));

  const owner = await visit();
  await signIn(owner, 'owner@example.com');
  await owner.waitForSelector('.sheet svg', { timeout: 30000 });
  check('the owner gets the editor', true);
  await owner.getByTestId('file-menu').click();
  check('the File menu says who is signed in', (await owner.getByTestId('account-name').textContent()).includes('owner@example.com'));
  await owner.getByTestId('account-invite').click();
  await owner.getByLabel('Email address to invite').fill('friend@example.com');
  await owner.getByRole('button', { name: 'Invite', exact: true }).click();
  check('the owner invites someone', (await owner.locator('main').textContent()).includes('friend@example.com can now sign in'));

  await signIn(friend, 'friend@example.com');
  await friend.waitForSelector('.sheet svg', { timeout: 30000 });
  check('the invited person now gets the editor', true);
  await friend.getByTestId('file-menu').click();
  check('they cannot invite others', (await friend.getByTestId('account-invite').count()) === 0);
  await friend.keyboard.press('Escape');

  if (haveBank) {
    await friend.getByTestId('play').click();
    await friend.waitForFunction(() => __model.soundfont.status === 'ready' || __model.soundfont.status === 'failed', null, { timeout: 120000 });
    check('the sound bank loads from file storage', await friend.evaluate(() => __model.soundfont.status === 'ready'), await friend.evaluate(() => __model.soundfont.error ?? ''));
    await friend.getByTestId('play').click();
  }

  await friend.evaluate(() => __model.openDialog('check'));
  await friend.getByTestId('checkup').waitFor();
  check('Check my setup confirms the account', (await friend.getByTestId('check-account').getAttribute('data-status')) === 'ok');
  await friend.getByTestId('report').locator('summary').click();
  await friend.getByTestId('report-send').click();
  await friend.getByTestId('report-sent').waitFor();
  check('a problem report is sent', (await friend.getByTestId('report-sent').textContent()) === 'Sent. Thank you.');
  await friend.context().clearCookies({ name: 'as_session' });
  await friend.getByTestId('check-again').click();
  await friend.getByTestId('fix-account').waitFor();
  check('being signed out is noticed and said plainly', /signed out/.test(await friend.getByTestId('check-account').textContent()));
  await friend.getByTestId('fix-account').click();
  await friend.waitForURL('**/signin', { timeout: 10000 });
  await signIn(friend, 'friend@example.com');
  await friend.waitForSelector('.sheet svg', { timeout: 30000 });

  await friend.getByTestId('file-menu').click();
  await friend.getByTestId('account-signout').click();
  await friend.waitForURL('**/signin', { timeout: 10000 });
  await friend.goto(site);
  check('signing out signs out', friend.url().endsWith('/signin'));

  await signIn(friend, 'friend@example.com');
  await friend.waitForSelector('.sheet svg', { timeout: 30000 });
  await owner.goto(`${site}/admin`);
  await owner.getByRole('button', { name: 'Remove' }).click();
  await owner.waitForLoadState();
  await friend.reload();
  check('a removed person is out at once', friend.url().endsWith('/signin'));
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (e) {
  check('the check ran to the end', false, String(e.stack ?? e));
} finally {
  await browser?.close();
  // the whole group: wrangler starts the runtime as a child of its own
  if (server?.pid) try { process.kill(-server.pid); } catch { /* already gone */ }
  google.close();
  rmSync(state, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
