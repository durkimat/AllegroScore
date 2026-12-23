import type { Env } from './env';

/** Sign in with Google (OpenID Connect, authorisation code with PKCE). We receive a name and a verified address, never a password. */

export class SignInError extends Error {}

export interface Identity {
  subject: string;
  email: string;
  name: string;
}

function endpoints(env: Env) {
  const local = env.ENVIRONMENT === 'local' ? env.LOCAL_GOOGLE_URL : undefined;
  return local
    ? { issuer: local, authorise: `${local}/authorize`, token: `${local}/token`, keys: `${local}/certs` }
    : { issuer: 'https://accounts.google.com', authorise: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', keys: 'https://www.googleapis.com/oauth2/v3/certs' };
}

export function authoriseUrl(env: Env, p: { redirectUri: string; state: string; nonce: string; challenge: string }): string {
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: p.redirectUri, response_type: 'code', scope: 'openid email profile',
    state: p.state, nonce: p.nonce, code_challenge: p.challenge, code_challenge_method: 'S256', prompt: 'select_account',
  });
  return `${endpoints(env).authorise}?${q}`;
}

const decode = (part: string) => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (part: string) => JSON.parse(new TextDecoder().decode(decode(part))) as Record<string, unknown>;

/** Checks the signed identity Google sent back: their signature, meant for us, still valid, from this sign-in attempt, and a verified address. */
export async function verifyIdToken(env: Env, token: string, nonce: string, now: number, fetcher: typeof fetch): Promise<Identity> {
  const [head, body, signature] = token.split('.');
  if (!head || !body || !signature) throw new SignInError('token is not in three parts');
  const header = json(head);
  if (header.alg !== 'RS256') throw new SignInError('token is signed an unexpected way');
  const res = await fetcher(endpoints(env).keys);
  if (!res.ok) throw new SignInError(`could not read Google's keys (${res.status})`);
  const jwk = ((await res.json()) as { keys: (JsonWebKey & { kid: string })[] }).keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new SignInError('token is signed with an unknown key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(signature), new TextEncoder().encode(`${head}.${body}`)))) throw new SignInError('token signature is wrong');
  const claims = json(body);
  const { issuer } = endpoints(env);
  if (claims.iss !== issuer && claims.iss !== issuer.replace('https://', '')) throw new SignInError('token is from someone else');
  if (claims.aud !== env.GOOGLE_CLIENT_ID) throw new SignInError('token was made for another app');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now) throw new SignInError('token has expired');
  if (claims.nonce !== nonce) throw new SignInError('token belongs to another sign-in attempt');
  if (claims.email_verified !== true || typeof claims.email !== 'string' || typeof claims.sub !== 'string') throw new SignInError('Google has not verified this email address');
  return { subject: claims.sub, email: claims.email, name: typeof claims.name === 'string' && claims.name ? claims.name : claims.email };
}

export async function exchangeCode(env: Env, p: { code: string; verifier: string; redirectUri: string }, fetcher: typeof fetch): Promise<string> {
  const res = await fetcher(endpoints(env).token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: p.code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: p.redirectUri, code_verifier: p.verifier }).toString(),
  });
  if (!res.ok) throw new SignInError(`Google refused the sign-in (${res.status})`);
  const token = ((await res.json()) as { id_token?: unknown }).id_token;
  if (typeof token !== 'string') throw new SignInError('Google sent no identity');
  return token;
}
