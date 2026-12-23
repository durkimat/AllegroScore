import { describe, expect, it } from 'vitest';
import { accountState, fetchAccount } from './account';

const answer = (res: Response) => (async () => res) as unknown as typeof fetch;

describe('fetchAccount', () => {
  it('reads who is signed in', async () => {
    expect(await fetchAccount(answer(Response.json({ email: 'a@b.co', name: 'Ann', mayInvite: true })), 'a=1; as_accounts=1')).toEqual({ email: 'a@b.co', name: 'Ann', mayInvite: true });
  });
  it('is nobody on a server without accounts, when refused, or offline', async () => {
    expect(await fetchAccount(answer(new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })), 'as_accounts=1')).toBeUndefined();
    expect(await fetchAccount(answer(Response.json({ error: 'x' }, { status: 401 })), 'as_accounts=1')).toBeUndefined();
    expect(await fetchAccount((() => Promise.reject(new Error('offline'))) as unknown as typeof fetch, 'as_accounts=1')).toBeUndefined();
  });
  it('does not even ask on a server that has never signed anyone in', async () => {
    let asked = 0;
    await fetchAccount((async () => { asked++; return Response.json({}); }) as unknown as typeof fetch, '');
    expect(asked).toBe(0);
  });
});

describe('accountState', () => {
  const at = (status: number) => accountState(answer(new Response('', { status })), 'as_accounts=1');
  it('tells signed out from a fault at our end, and is silent where there are no accounts', async () => {
    expect([await at(200), await at(401), await at(500)]).toEqual(['ok', 'signed-out', 'unreachable']);
    expect(await accountState(answer(new Response('')), '')).toBeUndefined();
  });
});
