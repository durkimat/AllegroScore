/** Who is signed in, on the hosted site. The home server has no accounts, and then there is nothing to show. */
export interface Account {
  email: string;
  name: string;
  mayInvite: boolean;
}

export async function fetchAccount(fetcher: typeof fetch = fetch, cookies: string = document.cookie): Promise<Account | undefined> {
  // only the hosted site sets this; elsewhere there is nothing to ask, and asking would only log an error
  if (!/(^|;\s*)as_accounts=1/.test(cookies)) return undefined;
  try {
    const res = await fetcher('/api/me', { headers: { accept: 'application/json' } });
    // a server without accounts answers with the app's own page, which is not an account
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return undefined;
    const body = (await res.json()) as Partial<Account>;
    return typeof body.email === 'string' ? { email: body.email, name: body.name ?? body.email, mayInvite: body.mayInvite === true } : undefined;
  } catch {
    return undefined; // offline: the editor works without knowing
  }
}
