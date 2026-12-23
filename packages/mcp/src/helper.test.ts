import { mkdtempSync, readFileSync, rmSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssistantLink } from '@allegroscore/ai';
import type { ChatEvent, LinkRequest } from '@allegroscore/ai';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { Bridge } from './bridge';
import { findClaude, parseAllow, serviceUnit } from './cli';
import { startHelper } from './helper';
import { Session } from './session';

const APP = 'http://192.168.1.50:4173';
const fake = fileURLToPath(new URL('../test/fake-claude.mjs', import.meta.url));

/** A browser's WebSocket says which page it is on; Node's does not, so these do it by hand. */
const socketFrom = (origin: string) => class extends WebSocket { constructor(url: string) { super(url, { origin }); } } as unknown as typeof globalThis.WebSocket;

const until = async (what: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!what()) {
    if (Date.now() > end) throw new Error('Timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('the helper behind the chat in the app', () => {
  const dir = mkdtempSync(join(tmpdir(), 'allegro-helper-'));
  const log = join(dir, 'claude.log');
  let helper: Awaited<ReturnType<typeof startHelper>>;
  const events = new Map<number, ChatEvent[]>();
  const asked: LinkRequest['op'][] = [];
  const app = new AssistantLink({
    appName: 'AllegroScore',
    WebSocketImpl: socketFrom(APP),
    onChange: () => undefined,
    onChat: (id, e) => events.set(id, [...(events.get(id) ?? []), e]),
    handler: async (r) => {
      asked.push(r.op);
      if (r.op === 'get_selection') return { title: 'Test', bars: 4, parts: [{ id: 'A1', name: 'Alto', staves: 1 }] };
      if (r.op === 'propose') return { optionId: 'A', errors: 0, warnings: 0, lines: [] };
      throw new Error(`not in this test: ${r.op}`);
    },
  });
  const said = (id: number) => (events.get(id) ?? []).flatMap((e) => (e.kind === 'text' ? [e.text] : [])).join('');
  const ended = (id: number) => (events.get(id) ?? []).find((e) => e.kind === 'done' || e.kind === 'error');
  const calls = () => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args: string[]; prompt: string; apiKey: string | null });

  beforeAll(async () => {
    process.env.FAKE_CLAUDE_LOG = log;
    process.env.ANTHROPIC_API_KEY = 'must-not-reach-claude';
    helper = await startHelper({ allow: [`${APP}/`], claude: process.execPath, claudeArgs: [fake], session: new Session(dir), ports: { first: 47501, last: 47520 } });
    app.connect(`${helper.port}-${helper.code}`);
    await until(() => app.state === 'linked');
  });
  afterAll(async () => {
    app.disconnect();
    await helper.close();
    delete process.env.FAKE_CLAUDE_LOG;
    delete process.env.ANTHROPIC_API_KEY;
    rmSync(dir, { recursive: true, force: true });
  });

  it('tells the app it can chat', () => expect(app.canChat).toBe(true));

  it('streams the answer, with no built-in tools, no settings and no API key for Claude', async () => {
    expect(app.sendChat(1, 'hello there')).toBe(true);
    expect(app.sendChat(2, 'too soon')).toBe(false);
    await until(() => !!ended(1));
    expect(said(1)).toBe('You said: hello there');
    expect(ended(1)).toEqual({ kind: 'done' });
    const { args, apiKey } = calls()[0]!;
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
    expect(args).toContain('--strict-mcp-config');
    expect(args).not.toContain('--resume');
    expect(apiKey).toBeNull();
  });

  it('carries the conversation on, until a new one is asked for', async () => {
    app.sendChat(3, 'again');
    await until(() => !!ended(3));
    expect(calls().at(-1)!.args).toContain('session-1');
    app.newChat();
    app.sendChat(4, 'fresh');
    await until(() => !!ended(4));
    expect(calls().at(-1)!.args).not.toContain('--resume');
  });

  it('carries on the conversation the app names, and takes nothing else for a name', async () => {
    app.sendChat(30, 'from before the reload', 'kept-session-7');
    await until(() => !!ended(30));
    expect(calls().at(-1)!.args).toContain('kept-session-7');
    expect(events.get(30)).toContainEqual({ kind: 'session', id: 'kept-session-7' });
    app.sendChat(31, 'a new one', '');
    await until(() => !!ended(31));
    expect(calls().at(-1)!.args).not.toContain('--resume');
    app.sendChat(32, 'sneaky', '--dangerously-skip-permissions');
    await until(() => !!ended(32));
    expect(calls().at(-1)!.args).not.toContain('--dangerously-skip-permissions');
  });

  it('lets that Claude use AllegroScore tools on the score in the app', async () => {
    app.sendChat(5, 'give me an idea');
    await until(() => !!ended(5));
    expect(asked).toEqual(['get_selection', 'propose']);
    expect(said(5)).toContain('one idea');
    expect(events.get(5)!.filter((e) => e.kind === 'activity').map((e) => (e as { text: string }).text)).toEqual(['Looking at your selection', 'Sending you an idea']);
  });

  it('reports a failure in Claude words, and can be stopped', async () => {
    app.sendChat(6, 'please fail');
    await until(() => !!ended(6));
    expect(ended(6)).toEqual({ kind: 'error', message: 'Claude could not answer: usage limit reached' });
    app.sendChat(7, 'be slow');
    await until(() => said(7).length > 0);
    app.stopChat();
    await until(() => !!ended(7));
    expect(ended(7)).toEqual({ kind: 'done' });
  });

  it('keeps its tools from anyone without the secret, and from web pages', async () => {
    const file = readdirSync(dir).find((f) => f.startsWith('.helper-mcp-'))!;
    expect(statSync(join(dir, file)).mode & 0o777).toBe(0o600);
    const { url, headers } = (JSON.parse(readFileSync(join(dir, file), 'utf8')) as { mcpServers: { allegroscore: { url: string; headers: Record<string, string> } } }).mcpServers.allegroscore;
    expect((await fetch(url, { method: 'POST', body: '{}' })).status).toBe(403);
    expect((await fetch(url, { method: 'POST', body: '{}', headers: { ...headers, Origin: APP } })).status).toBe(403);
  });

  it('refuses a page that is not the app it was told about', async () => {
    const other = new AssistantLink({ appName: 'x', WebSocketImpl: socketFrom('http://evil.example'), onChange: () => undefined, handler: async () => ({}) });
    other.connect(`${helper.port}-${helper.code}`);
    await until(() => other.state === 'failed');
    expect(other.message).toContain('not on the list');
    expect(app.state).toBe('linked');
  });
});

describe('the helper command', () => {
  it('needs to be told which app may connect', async () => {
    expect(() => parseAllow([])).toThrow(/--allow/);
    expect(() => parseAllow(['--other', 'x'])).toThrow(/--allow/);
    expect(parseAllow(['--allow', 'http://nas:4173/path'])).toEqual(['http://nas:4173']);
    await expect(startHelper({ allow: [], claude: 'claude' })).rejects.toThrow(/--allow/);
  });

  it('writes a login service that survives spaces in paths', () => {
    const unit = serviceUnit('/usr/bin/node', '/home/a b/allegroscore-mcp.mjs', '/home/a b/.local/bin/claude', ['http://nas:4173']);
    expect(unit).toContain('ExecStart="/usr/bin/node" "/home/a b/allegroscore-mcp.mjs" "helper" "--allow" "http://nas:4173"');
    expect(unit).toContain('Environment="ALLEGROSCORE_CLAUDE=/home/a b/.local/bin/claude"');
  });

  it('says so when Claude Code is not there', () => {
    expect(findClaude({ ALLEGROSCORE_CLAUDE: '/x/claude' })).toBe('/x/claude');
  });
});

describe('when some other Claude window has a tool server running', () => {
  it('the app moves to the helper as soon as the helper appears', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'allegro-both-'));
    const ports = { first: 47541, last: 47560 };
    const other = new Bridge({ ports, trustFile: join(dir, 'other.json') });
    const app = new AssistantLink({ appName: 'AllegroScore', ports, WebSocketImpl: socketFrom(APP), onChange: () => undefined, handler: async () => ({}) });
    let helper: Awaited<ReturnType<typeof startHelper>> | undefined;
    try {
      await other.start();
      app.watch({ intervalMs: 50 });
      await until(() => app.state === 'pending');
      helper = await startHelper({ allow: [APP], claude: process.execPath, claudeArgs: [fake], session: new Session(dir), ports });
      await until(() => app.canChat, 15_000);
      expect(app.state).toBe('linked');
    } finally {
      app.disconnect();
      other.close();
      await helper?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});
