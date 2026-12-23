import { authorise, forgetClaude } from './claude';
import { SESSION_SECONDS, can, endSession, normaliseEmail, randomToken, sessionUser, sha256, startSession, userFor } from './accounts';
import type { User } from './accounts';
import { BANK_KEY, BANK_PATH } from './env';
import type { Env } from './env';
import { recentReports, saveReport } from './reports';
import { SignInError, authoriseUrl, exchangeCode, verifyIdToken } from './google';
import { invitePage, notInvitedPage, notSetUpPage, signInPage, tryAgainPage } from './pages';

export type { Env } from './env';

export interface Deps {
  fetch: typeof fetch;
  now: () => number;
}

const SESSION = 'as_session';
const ATTEMPT = 'as_signin';
/** Where to go back to after signing in, when sign-in interrupted connecting Claude. */
const NEXT = 'as_next';
/** Readable by the app, and says only that this site has accounts, so it knows to ask who is signed in. The home server never sets it. */
const HAS_ACCOUNTS = 'as_accounts';
const hasAccounts = (url: URL, seconds: number) => `${HAS_ACCOUNTS}=${seconds ? 1 : ''}; Path=/; SameSite=Lax; Max-Age=${seconds}${url.protocol === 'https:' ? '; Secure' : ''}`;

function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

function setCookie(url: URL, name: string, value: string, seconds: number): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${url.protocol === 'https:' ? '; Secure' : ''}`;
}

function redirect(to: string, cookies: string[] = []): Response {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

const data = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function signedIn(request: Request, env: Env, deps: Deps): Promise<User | null> {
  const token = cookie(request, SESSION);
  const user = token ? await sessionUser(env, token, deps.now()) : null;
  // asked every time, so removing an invitation takes effect at once
  return user && (await can(env, user.email, 'use')) ? user : null;
}

/** What a person, or the set-up command, needs to know to see that each part is there. Gives away nothing private. */
async function health(env: Env): Promise<Response> {
  const attempt = async (check: () => Promise<unknown>) => { try { return Boolean(await check()); } catch { return false; } };
  const checks = {
    database: await attempt(async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first()) !== null),
    soundBank: await attempt(() => env.BANK.head(BANK_KEY)),
    signIn: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    owner: Boolean(env.ADMIN_EMAILS),
  };
  const ok = Object.values(checks).every(Boolean);
  return data({ ok, checks }, ok ? 200 : 503);
}

async function auth(request: Request, url: URL, env: Env, deps: Deps): Promise<Response> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return notSetUpPage();
  const redirectUri = `${url.origin}/auth/google/callback`;
  if (url.pathname === '/auth/google') {
    const state = randomToken(16);
    const nonce = randomToken(16);
    const verifier = randomToken(32);
    return redirect(authoriseUrl(env, { redirectUri, state, nonce, challenge: await sha256(verifier) }), [setCookie(url, ATTEMPT, `${state}.${nonce}.${verifier}`, 600)]);
  }
  const [state, nonce, verifier] = (cookie(request, ATTEMPT) ?? '').split('.');
  const clear = setCookie(url, ATTEMPT, '', 0);
  if (url.searchParams.get('error')) return redirect('/signin', [clear]);
  const code = url.searchParams.get('code');
  if (!state || !nonce || !verifier || !code || url.searchParams.get('state') !== state) return tryAgainPage('The sign-in took too long or was started somewhere else.');
  try {
    const identity = await verifyIdToken(env, await exchangeCode(env, { code, verifier, redirectUri }, deps.fetch), nonce, deps.now(), deps.fetch);
    // nobody is recorded unless they are allowed in
    if (!(await can(env, identity.email, 'use'))) return notInvitedPage(identity.email);
    const user = await userFor(env, { provider: 'google', ...identity }, deps.now());
    const next = decodeURIComponent(cookie(request, NEXT) ?? '');
    // only back to our own connecting page, never somewhere a link chose
    return redirect(next.startsWith('/authorize?') ? next : '/', [clear, setCookie(url, NEXT, '', 0), setCookie(url, SESSION, await startSession(env, user.id, deps.now()), SESSION_SECONDS), hasAccounts(url, SESSION_SECONDS)]);
  } catch (e) {
    if (!(e instanceof SignInError)) throw e;
    console.error('sign-in failed:', e.message);
    return tryAgainPage('Google could not confirm who you are.');
  }
}

async function admin(request: Request, url: URL, env: Env, user: User, deps: Deps): Promise<Response> {
  if (!(await can(env, user.email, 'invite'))) return new Response('Not found', { status: 404 });
  let message = '';
  if (request.method === 'POST') {
    const email = normaliseEmail(String((await request.formData()).get('email') ?? ''));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) message = 'That does not look like an email address.';
    else if (url.pathname === '/admin/invite') {
      await env.DB.prepare('INSERT OR IGNORE INTO invites (email, invited_at) VALUES (?, ?)').bind(email, deps.now()).run();
      message = `${email} can now sign in.`;
    } else {
      await env.DB.prepare('DELETE FROM invites WHERE email = ?').bind(email).run();
      message = `${email} can no longer sign in.`;
    }
  }
  const { results } = await env.DB.prepare('SELECT email FROM invites ORDER BY email').all<{ email: string }>();
  return invitePage(results.map((r) => r.email), message, await recentReports(env));
}

/** The sound bank comes from file storage; everything else from the app's own files. */
async function serve(request: Request, url: URL, env: Env): Promise<Response> {
  if (url.pathname !== BANK_PATH) return env.ASSETS.fetch(request);
  const object = request.method === 'HEAD' ? await env.BANK.head(BANK_KEY) : await env.BANK.get(BANK_KEY, { onlyIf: request.headers });
  if (!object) return new Response('The sound bank has not been uploaded', { status: 404 });
  const headers = new Headers({ 'content-type': 'application/octet-stream', etag: object.httpEtag, 'cache-control': 'private, max-age=86400' });
  if (request.method === 'HEAD') {
    headers.set('content-length', String(object.size));
    return new Response(null, { headers });
  }
  // a matching copy is already in the browser
  if (!('body' in object)) return new Response(null, { status: 304, headers });
  return new Response((object as R2ObjectBody).body, { headers });
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === '/healthz') return health(env);
  // a form on another site must not act as the person signed in here
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) return new Response('Refused', { status: 403 });
  if (path === '/auth/google' || path === '/auth/google/callback') return auth(request, url, env, deps);
  if (path === '/auth/signout' && request.method === 'POST') {
    const token = cookie(request, SESSION);
    if (token) await endSession(env, token);
    return redirect('/signin', [setCookie(url, SESSION, '', 0), hasAccounts(url, 0)]);
  }
  if (path === '/signin') return signInPage();

  const user = await signedIn(request, env, deps);
  if (!user) {
    if (request.method !== 'GET' || !(request.headers.get('accept') ?? '').includes('text/html')) return data({ error: 'Please sign in again.' }, 401);
    return redirect('/signin', path === '/authorize' ? [setCookie(url, NEXT, encodeURIComponent(path + url.search), 600)] : []);
  }
  if (path === '/authorize') return authorise(request, env, user);
  if (path === '/api/claude/forget' && request.method === 'POST') return forgetClaude(env, user).then(() => data({ ok: true }));
  if (path === '/link') {
    // a socket is not covered by the browser's usual rules, so only our own pages may open one
    if (request.headers.get('upgrade') !== 'websocket' || request.headers.get('origin') !== url.origin) return new Response('Refused', { status: 403 });
    return env.SWITCHBOARD.get(env.SWITCHBOARD.idFromName(user.id)).fetch(request);
  }
  if (path === '/api/me') return data({ email: user.email, name: user.name, mayInvite: await can(env, user.email, 'invite') });
  if (path === '/admin' || path === '/admin/invite' || path === '/admin/remove') return admin(request, url, env, user, deps);
  if (path === '/api/report' && request.method === 'POST') {
    const text = await request.text();
    let body: unknown;
    try { body = text.length <= 4000 ? JSON.parse(text) : undefined; } catch { body = undefined; }
    const status = await saveReport(env, user, body, deps.now());
    return data({ ok: status === 200 }, status);
  }
  // the home server can pass requests on to a model; this site does not
  if (/^\/(llm|gemini|api)(\/|$)/.test(path)) return data({ error: 'This is not available on this site.' }, 404);
  return serve(request, url, env);
}
