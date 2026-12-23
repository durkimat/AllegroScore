import type { Env } from './env';

export interface User {
  id: string;
  email: string;
  name: string;
}

const SESSION_DAYS = 30;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 3600;

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export function isAdmin(env: Env, email: string): boolean {
  return (env.ADMIN_EMAILS ?? '').split(',').map(normaliseEmail).includes(normaliseEmail(email));
}

/**
 * The one place that answers "may this person do this?". Today: admins and invited testers may use everything. Paid plans become more answers here,
 * not new checks scattered about.
 */
export async function can(env: Env, email: string, feature: 'use' | 'invite'): Promise<boolean> {
  if (isAdmin(env, email)) return true;
  if (feature === 'invite') return false;
  return (await env.DB.prepare('SELECT 1 AS ok FROM invites WHERE email = ?').bind(normaliseEmail(email)).first()) !== null;
}

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

export async function userById(env: Env, id: string): Promise<User | null> {
  return env.DB.prepare('SELECT id, email, name FROM users WHERE id = ?').bind(id).first<User>();
}

/** The person behind a proof of identity, creating them the first time. */
export async function userFor(env: Env, identity: { provider: string; subject: string; email: string; name: string }, now: number): Promise<User> {
  const email = normaliseEmail(identity.email);
  const known = await env.DB.prepare('SELECT u.id, u.email, u.name FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?')
    .bind(identity.provider, identity.subject).first<User>();
  if (known) {
    if (known.email !== email || known.name !== identity.name) await env.DB.prepare('UPDATE users SET email = ?, name = ? WHERE id = ?').bind(email, identity.name, known.id).run();
    return { id: known.id, email, name: identity.name };
  }
  // the same verified address proved a second way is the same person
  let user = await env.DB.prepare('SELECT id, email, name FROM users WHERE email = ?').bind(email).first<User>();
  if (!user) {
    user = { id: `user_${randomToken(12)}`, email, name: identity.name };
    await env.DB.prepare('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)').bind(user.id, user.email, user.name, now).run();
  }
  await env.DB.prepare('INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)').bind(identity.provider, identity.subject, user.id).run();
  return user;
}

/** Signs someone in. Only a fingerprint of the token is stored, so the database alone cannot be used to impersonate anyone. */
export async function startSession(env: Env, userId: string, now: number): Promise<string> {
  const token = randomToken();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, now + SESSION_SECONDS * 1000).run();
  return token;
}

export async function sessionUser(env: Env, token: string, now: number): Promise<User | null> {
  return env.DB.prepare('SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await sha256(token), now).first<User>();
}

export async function endSession(env: Env, token: string): Promise<void> {
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}
