import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script without types
import { configFor, deploy } from '../../../tools/deploy.mjs';

const template = JSON.parse(readFileSync(new URL('../wrangler.json', import.meta.url), 'utf8'));

/** A pretend Cloudflare account that remembers what was created in it. */
function account(start: { loggedIn?: boolean; r2?: boolean; confirm?: string; noAddress?: boolean } = {}) {
  const made = { loggedIn: start.loggedIn ?? false, database: false, store: false, bucket: false, bank: false, deployed: 0, secrets: new Map<string, string>() };
  const said: string[] = [];
  const calls: string[] = [];
  let config: { name?: string } = {};
  const wrangler = (args: string[], options: { input?: string } = {}) => {
    const cmd = args.join(' ');
    calls.push(cmd);
    const ok = (out = '') => ({ ok: true, out });
    if (cmd === 'whoami --json') return made.loggedIn ? ok('{"email":"o@example.com","accounts":[{"name":"New account"}]}') : { ok: false, out: '{"loggedIn":false}' };
    if (cmd === 'login') return ((made.loggedIn = true), ok());
    if (cmd === 'd1 list --json') return ok(JSON.stringify(made.database ? [{ name: config.name ?? 'allegroscore-test', uuid: 'abc' }] : []));
    if (cmd === 'kv namespace list') return ok(JSON.stringify(made.store ? [{ title: 'allegroscore-test', id: 'kv1' }] : []));
    if (args[0] === 'kv') return ((made.store = true), ok());
    if (args[1] === 'create' && args[0] === 'd1') return ((made.database = true), ok());
    if (args[0] === 'r2' && args[1] === 'bucket') {
      if (start.r2 === false) return { ok: false, out: 'Please enable R2 through the Cloudflare Dashboard' };
      if (made.bucket) return { ok: false, out: 'The bucket you tried to create already exists' };
      return ((made.bucket = true), ok());
    }
    if (args[0] === 'r2') return ((made.bank = true), ok());
    if (cmd === 'deploy' && start.noAddress) return { ok: false, out: 'register a workers.dev subdomain here:\n\n  https://dash.cloudflare.com/abc123/workers/onboarding\n' };
    if (cmd === 'deploy') return (made.deployed++, ok('Published\n  https://allegroscore-test.someone.workers.dev\n'));
    if (args[1] === 'list') return ok(JSON.stringify([...made.secrets.keys()].map((name) => ({ name }))));
    if (args[1] === 'put') return (made.secrets.set(args[2]!, options.input!), ok());
    return ok();
  };
  const run = (answers: Record<string, string> = {}) =>
    deploy({
      stage: 'test',
      wrangler,
      ask: async (q: string) => (q.includes('Type yes') ? (start.confirm ?? 'yes') : (Object.entries(answers).find(([k]) => q.includes(k))?.[1] ?? '')),
      say: (s: string) => said.push(s),
      get: async () => ({ checks: { database: true, soundBank: made.bank, signIn: made.secrets.has('GOOGLE_CLIENT_ID') && made.secrets.has('GOOGLE_CLIENT_SECRET'), owner: made.secrets.has('ADMIN_EMAILS') } }),
      build: () => calls.push('build'),
      haveBank: () => true,
      template,
      saveConfig: (c: { name: string }) => (config = c),
    }) as Promise<{ site: string; ready: boolean }>;
  return { made, said, calls, run };
}

const ALL = { 'email address': 'o@example.com', 'Client ID': 'id', 'Client secret': 'shh' };

describe('deploy', () => {
  it('sets up an empty account from nothing', async () => {
    const a = account();
    expect(await a.run(ALL)).toEqual({ site: 'https://allegroscore-test.someone.workers.dev', ready: true });
    expect(a.made).toMatchObject({ database: true, store: true, bucket: true, bank: true, deployed: 1 });
    expect(a.said.join('\n')).toContain('https://allegroscore-test.someone.workers.dev/auth/google/callback');
    expect(a.said.join('\n')).not.toContain('shh');
  });

  it('can be run again, keeping what exists and asking only for what is missing', async () => {
    const a = account();
    expect((await a.run({ 'email address': 'o@example.com' })).ready).toBe(false);
    a.calls.length = 0;
    expect((await a.run(ALL)).ready).toBe(true);
    expect(a.calls.filter((c) => /^(login|d1 create|kv namespace create|r2 object|secret put ADMIN)/.test(c))).toEqual([]);
  });

  it('changes nothing unless the account is confirmed', async () => {
    const a = account({ loggedIn: true, confirm: 'no' });
    await expect(a.run(ALL)).rejects.toThrow('Nothing was changed');
    expect(a.made.database).toBe(false);
  });

  it('says how to turn file storage on', async () => {
    await expect(account({ r2: false }).run(ALL)).rejects.toThrow(/turn it on/);
  });

  it('says where to choose a web address on a new account', async () => {
    await expect(account({ noAddress: true }).run(ALL)).rejects.toThrow(/choose a name[\s\S]*https:\/\/dash\.cloudflare\.com\/abc123\/workers\/onboarding/);
  });

  it('keeps the test and live copies apart', () => {
    expect([configFor(template, 'test', 'a', 'k').name, configFor(template, 'live', 'b', 'k').name]).toEqual(['allegroscore-test', 'allegroscore']);
    expect(configFor(template, 'live', 'b', 'k').vars).toEqual({ ENVIRONMENT: 'live' });
  });
});
