/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BANK_PATH } from './env';
import { handle } from './app';
import type { Env } from './env';

const SITE = 'https://score.example';
const b64 = (data: Uint8Array | string) => Buffer.from(data).toString('base64url');

let keys: CryptoKeyPair;
let jwk: JsonWebKey;
beforeAll(async () => {
  keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  jwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
});

/** The slice of Cloudflare's database the server uses, over SQLite in memory, built from the real migration. */
function database(): D1Database {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(new URL(file, dir), 'utf8'));
  return {
    prepare(sql: string) {
      let args: (string | number)[] = [];
      const s = {
        bind: (...a: (string | number)[]) => ((args = a), s),
        first: async () => db.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...args) }),
        run: async () => void db.prepare(sql).run(...args),
      };
      return s;
    },
  } as unknown as D1Database;
}

let env: Env;
let clock: number;
let claims: Record<string, unknown>;
let tamper: boolean;
beforeEach(() => {
  clock = 1_800_000_000_000;
  claims = {};
  tamper = false;
  const bank = { size: 4, httpEtag: '"x"' };
  env = {
    DB: database(),
    BANK: { head: async () => bank, get: async () => ({ ...bank, body: 'bank' }) } as unknown as R2Bucket,
    ASSETS: { fetch: async () => new Response('the editor') } as unknown as Fetcher,
    ENVIRONMENT: 'test',
    GOOGLE_CLIENT_ID: 'our-app',
    GOOGLE_CLIENT_SECRET: 'secret',
    ADMIN_EMAILS: 'Owner@example.com',
  };
});

/** A visitor with their own cookies, and a pretend Google that says they are `email`. */
function visitor(email: string) {
  const jar = new Map<string, string>();
  let nonce = '';
  const google: typeof fetch = async (input) => {
    if (String(input).endsWith('/certs')) return Response.json({ keys: [{ ...jwk, kid: 'k1' }] });
    const head = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
    const body = b64(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'our-app', exp: clock / 1000 + 600, sub: `sub-${email}`, email, email_verified: true, name: 'A Person', nonce, ...claims }));
    const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${head}.${body}`)));
    if (tamper) signature[0]! ^= 1;
    return Response.json({ id_token: `${head}.${body}.${b64(signature)}` });
  };
  const go = async (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => {
    const headers = { accept: 'text/html', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...init.headers };
    const res = await handle(new Request(`${SITE}${path}`, { ...init, headers }), env, { fetch: google, now: () => clock });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0]!.split('=');
      if (v) jar.set(k!, v);
      else jar.delete(k!);
    }
    return res;
  };
  const signIn = async () => {
    const start = await go('/auth/google');
    const q = new URL(start.headers.get('location')!).searchParams;
    nonce = q.get('nonce')!;
    return go(`/auth/google/callback?code=c&state=${q.get('state')}`);
  };
  const post = (path: string, fields: Record<string, string>, origin = SITE) =>
    go(path, { method: 'POST', body: new URLSearchParams(fields).toString(), headers: { origin, 'content-type': 'application/x-www-form-urlencoded' } });
  return { go, post, signIn, jar };
}

describe('signing in', () => {
  it('shows nothing of the app to someone not signed in', async () => {
    const v = visitor('who@example.com');
    const home = await v.go('/');
    expect([home.status, home.headers.get('location')]).toEqual([302, '/signin']);
    expect((await v.go('/assets/app.js', { headers: { accept: '*/*' } })).status).toBe(401);
    expect((await v.go(BANK_PATH, { headers: { accept: '*/*' } })).status).toBe(401);
    expect(await (await v.go('/signin')).text()).toContain('Continue with Google');
  });

  it('tells an uninvited person what to do, and records nothing about them', async () => {
    const res = await visitor('stranger@example.com').signIn();
    expect(res.status).toBe(403);
    expect(await res.text()).toMatch(/not on the list yet[\s\S]*stranger@example\.com/);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())!.n).toBe(0);
  });

  it('lets the owner in, who invites someone, who gets in and can later be removed', async () => {
    const owner = visitor('owner@example.com');
    expect((await owner.signIn()).headers.get('location')).toBe('/');
    expect(await (await owner.go('/')).text()).toBe('the editor');
    expect(await (await owner.post('/admin/invite', { email: ' Friend@Example.com ' })).text()).toContain('friend@example.com can now sign in');
    const friend = visitor('friend@example.com');
    await friend.signIn();
    expect(await (await friend.go('/api/me')).json()).toEqual({ email: 'friend@example.com', name: 'A Person', mayInvite: false });
    expect((await friend.go('/admin')).status).toBe(404);
    await owner.post('/admin/remove', { email: 'friend@example.com' });
    expect((await friend.go('/')).status).toBe(302);
  });

  it('keeps one person one person across sign-ins', async () => {
    const a = visitor('owner@example.com');
    await a.signIn();
    await visitor('owner@example.com').signIn();
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())!.n).toBe(1);
  });

  it.each([
    ['for another app', { aud: 'someone-else' }],
    ['from someone else', { iss: 'https://evil.example' }],
    ['out of date', { exp: 1 }],
    ['from another attempt', { nonce: 'old' }],
    ['with an unchecked address', { email_verified: false }],
  ])('refuses an identity %s', async (_what, bad) => {
    claims = bad;
    const v = visitor('owner@example.com');
    expect((await v.signIn()).status).toBe(400);
    expect(v.jar.has('as_session')).toBe(false);
  });

  it('refuses a forged signature and a callback it did not start', async () => {
    tamper = true;
    expect((await visitor('owner@example.com').signIn()).status).toBe(400);
    tamper = false;
    expect((await visitor('owner@example.com').go('/auth/google/callback?code=c&state=made-up')).status).toBe(400);
  });

  it('signs out, and sessions run out', async () => {
    const v = visitor('owner@example.com');
    await v.signIn();
    const old = v.jar.get('as_session')!;
    expect((await v.post('/auth/signout', {})).headers.get('location')).toBe('/signin');
    v.jar.set('as_session', old);
    expect((await v.go('/')).status).toBe(302);
    await v.signIn();
    clock += 31 * 24 * 3600 * 1000;
    expect((await v.go('/')).status).toBe(302);
  });

  it('ignores a form posted from another site', async () => {
    const owner = visitor('owner@example.com');
    await owner.signIn();
    expect((await owner.post('/admin/invite', { email: 'evil@example.com' }, 'https://evil.example')).status).toBe(403);
  });

  it('honours a pretend Google only when running locally', async () => {
    env.LOCAL_GOOGLE_URL = 'http://127.0.0.1:1';
    const where = async () => new URL((await visitor('a@b.co').go('/auth/google')).headers.get('location')!).host;
    expect(await where()).toBe('accounts.google.com');
    env.ENVIRONMENT = 'local';
    expect(await where()).toBe('127.0.0.1:1');
  });
});

describe('the site', () => {
  it('serves the sound bank from file storage', async () => {
    const v = visitor('owner@example.com');
    await v.signIn();
    expect((await v.go(BANK_PATH, { method: 'HEAD' })).headers.get('content-length')).toBe('4');
    expect(await (await v.go(BANK_PATH)).text()).toBe('bank');
  });

  it('says plainly that the home server\'s model routes are not here', async () => {
    const v = visitor('owner@example.com');
    await v.signIn();
    expect((await v.go('/llm/v1/models')).status).toBe(404);
  });

  it('reports what is missing without giving anything away', async () => {
    expect(await (await visitor('x@y.co').go('/healthz')).json()).toEqual({ ok: true, checks: { database: true, soundBank: true, signIn: true, owner: true } });
    delete env.GOOGLE_CLIENT_SECRET;
    const res = await visitor('x@y.co').go('/healthz');
    expect(res.status).toBe(503);
    expect((await visitor('x@y.co').go('/auth/google')).status).toBe(503);
  });
});

describe('problem reports', () => {
  const send = (v: ReturnType<typeof visitor>, body: unknown) => v.go('/api/report', { method: 'POST', body: JSON.stringify(body), headers: { origin: SITE, 'content-type': 'application/json' } });
  const good = { version: '2026-12-23T12:00', checks: [{ id: 'sound', status: 'fail' }] };

  it('keeps one, and the owner can see it', async () => {
    const v = visitor('owner@example.com');
    await v.signIn();
    expect((await send(v, good)).status).toBe(200);
    expect(await (await v.go('/admin')).text()).toContain('sound:fail');
  });

  it('refuses anything that is not the expected words, so music and chat cannot arrive', async () => {
    const v = visitor('owner@example.com');
    await v.signIn();
    for (const bad of [{ ...good, version: 'my song <b>' }, { ...good, checks: [{ id: 'note', status: 'fail' }] }, { ...good, checks: [{ id: 'sound', status: 'C D E' }] }, 'x'.repeat(5000)]) {
      expect((await send(v, bad)).status).toBe(400);
    }
  });

  it('limits how many one person can send in a day', async () => {
    const v = visitor('owner@example.com');
    await v.signIn();
    for (let i = 0; i < 20; i++) await send(v, good);
    expect((await send(v, good)).status).toBe(429);
  });
});

describe('connecting Claude', () => {
  it('asks a signed-out person to sign in, then brings them back to the question', async () => {
    const v = visitor('owner@example.com');
    const first = await v.go('/authorize?client_id=abc&state=s');
    expect(first.headers.get('location')).toBe('/signin');
    expect((await v.signIn()).headers.get('location')).toBe('/authorize?client_id=abc&state=s');
    expect(v.jar.has('as_next')).toBe(false);
  });

  it('never goes anywhere else after signing in', async () => {
    const v = visitor('owner@example.com');
    v.jar.set('as_next', encodeURIComponent('https://evil.example/authorize?'));
    expect((await v.signIn()).headers.get('location')).toBe('/');
  });

  it('opens the live link only for our own pages', async () => {
    const reached: string[] = [];
    env.SWITCHBOARD = { idFromName: (n: string) => n, get: (id: string) => ({ fetch: async () => (reached.push(id), new Response('joined')) }) } as unknown as Env['SWITCHBOARD'];
    const v = visitor('owner@example.com');
    await v.signIn();
    expect((await v.go('/link', { headers: { upgrade: 'websocket', origin: 'https://evil.example' } })).status).toBe(403);
    expect(reached).toEqual([]);
    expect(await (await v.go('/link', { headers: { upgrade: 'websocket', origin: SITE } })).text()).toBe('joined');
    expect(reached).toHaveLength(1);
  });
});
