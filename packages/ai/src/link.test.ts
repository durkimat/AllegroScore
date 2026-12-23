import { describe, expect, it } from 'vitest';
import { AssistantLink, CODE_LENGTH, LINK_PORTS, linkPortOrder, newLinkCode, parseLinkCode } from './link';
import type { LinkRequest, ServerMessage } from './link';

/** A stand-in for the browser's WebSocket that lets a test play the server. */
class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) { FakeSocket.last = this; }
  open(): void { this.readyState = 1; this.onopen?.(); }
  send(data: string): void { this.sent.push(JSON.parse(data)); }
  close(): void { this.readyState = 3; this.onclose?.(); }
  say(m: ServerMessage): void { this.onmessage?.({ data: JSON.stringify(m) }); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const make = (handler: (r: LinkRequest) => Promise<unknown> = async () => 'ok') => {
  let changes = 0;
  const link = new AssistantLink({ appName: 'AllegroScore', handler, onChange: () => { changes++; }, WebSocketImpl: FakeSocket as unknown as typeof WebSocket });
  return { link, changes: () => changes };
};

describe('link codes', () => {
  it('reads port-CODE, with an optional host, and says what is wrong otherwise', () => {
    expect(parseLinkCode('47321-abcd2345')).toEqual({ host: '127.0.0.1', port: 47321, code: 'ABCD2345' });
    expect(parseLinkCode('  studio.local@47330-K3Q8F2XN ')).toEqual({ host: 'studio.local', port: 47330, code: 'K3Q8F2XN' });
    for (const bad of ['', 'hello', '47321', '12-ABCD2345', '99999-ABCD2345', '47321-AB', 'a b@47321-ABCD2345']) expect('error' in parseLinkCode(bad), bad).toBe(true);
  });
  it('makes codes from letters and digits that cannot be misread', () => {
    const code = newLinkCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 37));
    expect(code).toHaveLength(CODE_LENGTH);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]+$/);
  });
});

describe('the app side of the link', () => {
  it('says hello with the code, becomes linked on welcome, answers requests and reports failures as replies', async () => {
    const { link } = make(async (r) => { if (r.op === 'get_score') throw new Error('no score'); return { got: r.op }; });
    link.connect('47321-ABCD2345');
    expect(link.state).toBe('connecting');
    const s = FakeSocket.last;
    expect(s.url).toBe('ws://127.0.0.1:47321');
    s.open();
    expect(s.sent[0]).toEqual({ t: 'hello', code: 'ABCD2345', app: 'AllegroScore' });
    s.say({ t: 'welcome', server: 'AllegroScore tool server' });
    expect(link.state).toBe('linked');
    s.say({ t: 'request', id: 7, request: { op: 'get_selection' } });
    s.say({ t: 'request', id: 8, request: { op: 'get_score' } });
    await tick();
    expect(s.sent.slice(1)).toEqual([{ t: 'reply', id: 7, ok: true, data: { got: 'get_selection' } }, { t: 'reply', id: 8, ok: false, error: 'no score' }]);
  });

  it('answers nothing before it is linked, and shows a refusal', async () => {
    const { link } = make();
    link.connect('47321-ABCD2345');
    const s = FakeSocket.last;
    s.open();
    s.say({ t: 'request', id: 1, request: { op: 'get_score' } });
    await tick();
    expect(s.sent).toHaveLength(1); // only the hello
    s.say({ t: 'denied', reason: 'wrong code' });
    expect(link.state).toBe('failed');
    expect(link.message).toContain('wrong code');
  });

  it('explains a bad code without connecting, notices the assistant leaving, and can disconnect', () => {
    const { link } = make();
    link.connect('nonsense');
    expect(link.state).toBe('failed');
    expect(link.message).toContain('not a link code');
    link.connect('47322-ABCD2345');
    const s = FakeSocket.last;
    s.open();
    s.say({ t: 'welcome', server: 'x' });
    s.close();
    expect(link.state).toBe('off');
    expect(link.message).toContain('disconnected');
    link.connect('47322-ABCD2345');
    FakeSocket.last.open();
    FakeSocket.last.say({ t: 'welcome', server: 'x' });
    link.disconnect();
    expect(link.state).toBe('off');
  });

  it('ignores garbage from the server', () => {
    const { link } = make();
    link.connect('47321-ABCD2345');
    const s = FakeSocket.last;
    s.open();
    s.onmessage?.({ data: 'not json' });
    s.say({ t: 'welcome', server: 'x' });
    s.onmessage?.({ data: '{"t":"request","id":1}' });
    expect(link.state).toBe('linked');
  });
});

describe('waiting for a server to pick up a code the app made', () => {
  /** Plays a set of tool servers: those in `waiting` answer a ping with ready/true; the rest are not listening. */
  class ProbeSocket extends FakeSocket {
    static answers = new Map<number, boolean>();
    static all: ProbeSocket[] = [];
    constructor(url: string) {
      super(url);
      ProbeSocket.all.push(this);
      const port = Number(/:(\d+)$/.exec(url)![1]);
      queueMicrotask(() => {
        if (!ProbeSocket.answers.has(port)) { this.onerror?.(); return; }
        this.open();
      });
    }
    override send(data: string): void {
      super.send(data);
      const m = JSON.parse(data) as { t: string };
      const port = Number(/:(\d+)$/.exec(this.url)![1]);
      if (m.t === 'ping') queueMicrotask(() => this.say({ t: 'ready', waiting: ProbeSocket.answers.get(port)! }));
      if (m.t === 'hello') queueMicrotask(() => this.say({ t: 'welcome', server: 'AllegroScore tool server' }));
    }
  }
  const makeWaiting = () => new AssistantLink({ appName: 'AllegroScore', handler: async () => 'ok', onChange: () => undefined, WebSocketImpl: ProbeSocket as unknown as typeof WebSocket });

  it('walks the ports in the order of the code, passes servers that are busy with something else, and sends the code only to the one that is waiting', async () => {
    const order = linkPortOrder('ABCD2345');
    expect(new Set(order).size).toBe(LINK_PORTS.last - LINK_PORTS.first + 1);
    expect(linkPortOrder('abcd2345')).toEqual(order);
    expect(linkPortOrder('ZZZZZZZZ')).not.toEqual(order);
    ProbeSocket.answers = new Map([[order[0]!, false], [order[1]!, false], [order[2]!, true]]); // two other servers, then ours
    ProbeSocket.all = [];
    const link = makeWaiting();
    link.waitFor('abcd2345', { intervalMs: 5 });
    expect(link.state).toBe('waiting');
    for (let i = 0; i < 100 && link.state !== 'linked'; i++) await tick();
    expect(link.state).toBe('linked');
    const hellos = ProbeSocket.all.flatMap((s) => s.sent.map((m) => ({ port: s.url, m }))).filter((x) => (x.m as { t: string }).t === 'hello');
    expect(hellos).toEqual([{ port: `ws://127.0.0.1:${order[2]}`, m: { t: 'hello', code: 'ABCD2345', app: 'AllegroScore' } }]);
    // it never tried a port past the first one that was closed, and none beyond ours
    expect(ProbeSocket.all.some((s) => order.slice(3).some((p) => s.url.endsWith(`:${p}`)))).toBe(false);
  });

  it('keeps trying the first closed port until a server appears there, and gives up with advice after the time limit', async () => {
    const order = linkPortOrder('ABCD2345');
    ProbeSocket.answers = new Map();
    ProbeSocket.all = [];
    const link = makeWaiting();
    link.waitFor('ABCD2345', { intervalMs: 5, timeoutMs: 400 });
    await new Promise((r) => setTimeout(r, 30));
    expect(link.state).toBe('waiting');
    expect(new Set(ProbeSocket.all.map((s) => s.url))).toEqual(new Set([`ws://127.0.0.1:${order[0]}`])); // only ever failed on one port
    ProbeSocket.answers.set(order[0]!, true);
    for (let i = 0; i < 200 && link.state === 'waiting'; i++) await tick();
    expect(link.state).toBe('linked');

    ProbeSocket.answers = new Map();
    const quiet = makeWaiting();
    quiet.waitFor('ABCD2345', { intervalMs: 5, timeoutMs: 40 });
    await new Promise((r) => setTimeout(r, 120));
    expect(quiet.state).toBe('failed');
    expect(quiet.message).toMatch(/Ask Claude again/);
  });

  it('stops looking when told to disconnect', async () => {
    ProbeSocket.answers = new Map();
    const link = makeWaiting();
    link.waitFor('ABCD2345', { intervalMs: 5 });
    link.disconnect();
    expect(link.state).toBe('off');
    ProbeSocket.answers.set(47325, true);
    await new Promise((r) => setTimeout(r, 40));
    expect(link.state).toBe('off');
  });
});

describe('looking for an assistant by itself', () => {
  class WatchSocket extends FakeSocket {
    /** port -> what a tool server there says to a ping; absent means nothing is listening. After a pair: `welcome` or `pending`. */
    static servers = new Map<number, { linked: boolean; onPair: 'welcome' | 'pending' }>();
    static all: WatchSocket[] = [];
    constructor(url: string) {
      super(url);
      WatchSocket.all.push(this);
      const port = Number(/:(\d+)$/.exec(url)![1]);
      queueMicrotask(() => { if (!WatchSocket.servers.has(port)) this.onerror?.(); else this.open(); });
    }
    override send(data: string): void {
      super.send(data);
      const m = JSON.parse(data) as { t: string };
      const server = WatchSocket.servers.get(Number(/:(\d+)$/.exec(this.url)![1]))!;
      if (m.t === 'ping') queueMicrotask(() => this.say({ t: 'ready', waiting: false, linked: server.linked }));
      if (m.t === 'pair') queueMicrotask(() => (server.onPair === 'welcome' ? this.say({ t: 'welcome', server: 'AllegroScore tool server' }) : this.say({ t: 'pending', origin: 'http://192.168.1.50:4173' })));
    }
  }
  const makeWatcher = () => new AssistantLink({ appName: 'AllegroScore', handler: async () => 'ok', onChange: () => undefined, WebSocketImpl: WatchSocket as unknown as typeof WebSocket });

  it('skips servers that already have an app, pairs with a free one, and is linked when it trusts this address', async () => {
    WatchSocket.servers = new Map([[47321, { linked: true, onPair: 'welcome' }], [47322, { linked: false, onPair: 'welcome' }]]);
    WatchSocket.all = [];
    const link = makeWatcher();
    link.watch({ intervalMs: 5 });
    expect(link.state).toBe('watching');
    for (let i = 0; i < 100 && link.state !== 'linked'; i++) await tick();
    expect(link.state).toBe('linked');
    const pairs = WatchSocket.all.flatMap((s) => s.sent.map((m) => ({ url: s.url, m }))).filter((x) => (x.m as { t: string }).t === 'pair');
    expect(pairs).toEqual([{ url: 'ws://127.0.0.1:47322', m: { t: 'pair', app: 'AllegroScore' } }]);
    // it looks one further, in case the helper is there, and stops at the first closed port
    expect(WatchSocket.all.some((s) => s.url.endsWith(':47323'))).toBe(true);
    expect(WatchSocket.all.some((s) => s.url.endsWith(':47324'))).toBe(false);
  });

  it('shows that it is waiting for the composer to confirm, and keeps quiet when nothing is running', async () => {
    WatchSocket.servers = new Map();
    WatchSocket.all = [];
    const link = makeWatcher();
    link.watch({ intervalMs: 5 });
    await new Promise((r) => setTimeout(r, 30));
    expect(link.state).toBe('watching');
    expect(new Set(WatchSocket.all.map((s) => s.url))).toEqual(new Set(['ws://127.0.0.1:47321'])); // only ever tried one port
    WatchSocket.servers.set(47321, { linked: false, onPair: 'pending' });
    for (let i = 0; i < 100 && link.state !== 'pending'; i++) await tick();
    expect(link.state).toBe('pending');
    expect(link.message).toContain('http://192.168.1.50:4173');
    link.disconnect();
    expect(link.state).toBe('off');
  });
});

describe('on the hosted site', () => {
  const site = () => new AssistantLink({ appName: 'AllegroScore', handler: async () => 'ok', onChange: () => {}, WebSocketImpl: FakeSocket as unknown as typeof WebSocket, site: 'wss://example.test/link', retryMs: 1 });

  it('connects to the site, not to this computer, and reconnects after a drop', async () => {
    const link = site();
    link.watch();
    const first = FakeSocket.last;
    expect(first.url).toBe('wss://example.test/link');
    first.open();
    expect(first.sent).toEqual([{ t: 'pair', app: 'AllegroScore' }]);
    first.say({ t: 'pending', origin: 'https://example.test' });
    expect(link.state).toBe('pending');
    expect(link.message).toMatch(/Settings/);
    first.say({ t: 'welcome', server: 'AllegroScore' });
    expect(link.state).toBe('linked');
    first.close = () => {};
    (first.onclose as (e: { code: number }) => void)({ code: 1006 });
    expect(link.state).toBe('watching');
    await new Promise((r) => setTimeout(r, 10));
    expect(FakeSocket.last).not.toBe(first);
    link.disconnect();
    expect(link.state).toBe('off');
  });

  it('gives way to a newer tab and does not fight it', async () => {
    const link = site();
    link.watch();
    const s = FakeSocket.last;
    s.open();
    (s.onclose as (e: { code: number }) => void)({ code: 4001 });
    expect(link.state).toBe('failed');
    await new Promise((r) => setTimeout(r, 10));
    expect(FakeSocket.last).toBe(s);
  });
});
