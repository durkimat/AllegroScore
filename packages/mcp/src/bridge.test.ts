import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { WebSocket as Ws, WebSocketServer } from 'ws';
import { AssistantLink } from '@allegroscore/ai';
import type { LinkRequest } from '@allegroscore/ai';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Bridge, isLocalOrigin } from './bridge';

const PORTS = { first: 47600, last: 47605 };
const bridges: Bridge[] = [];
const links: AssistantLink[] = [];
afterEach(() => { for (const l of links.splice(0)) l.disconnect(); for (const b of bridges.splice(0)) b.close(); });
const wait = async (ok: () => boolean, ms = 3000) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const trustDir = mkdtempSync(join(tmpdir(), 'allegro-trust-'));
let trustN = 0;
const newBridge = (origins?: string[], trustFile = join(trustDir, `trusted-${trustN++}.json`)) => { const b = new Bridge({ ports: PORTS, trustFile, ...(origins ? { origins } : {}) }); bridges.push(b); return b; };
const newLink = (handler: (r: LinkRequest) => Promise<unknown> = async () => 'pong') => { const l = new AssistantLink({ appName: 'Test app', handler, onChange: () => undefined }); links.push(l); return l; };

describe('the live link bridge', () => {
  it('links with the right code and answers requests both ways', async () => {
    const b = newBridge();
    const code = await b.start();
    expect(code).toMatch(/^476\d\d-[A-Z2-9]{8}$/);
    expect(await b.start()).toBe(code); // asking again does not start a second server
    const link = newLink(async (r) => ({ echoed: r.op }));
    link.connect(code);
    await wait(() => link.state === 'linked');
    expect(b.linked).toBe(true);
    expect(b.appName).toBe('Test app');
    await expect(b.request({ op: 'get_selection' })).resolves.toEqual({ echoed: 'get_selection' });
  });

  it('passes the app\'s error text back to whoever asked', async () => {
    const b = newBridge();
    const link = newLink(async () => { throw new Error('bars 9-12 are not valid'); });
    link.connect(await b.start());
    await wait(() => link.state === 'linked');
    await expect(b.request({ op: 'get_score' })).rejects.toThrow('bars 9-12 are not valid');
  });

  it('refuses a wrong code, and everyone for a minute after five wrong ones', async () => {
    const b = newBridge();
    const code = await b.start();
    const port = code.split('-')[0];
    for (let i = 0; i < 5; i++) {
      const bad = newLink();
      bad.connect(`${port}-WRONG${i}XX`);
      await wait(() => bad.state === 'failed');
      expect(bad.message).toMatch(/wrong code|too many/);
    }
    const good = newLink();
    good.connect(code);
    await wait(() => good.state === 'failed');
    expect(good.message).toContain('too many wrong codes');
    expect(b.linked).toBe(false);
  });

  it('closes a connection that never sends the code, and asks of an unlinked app fail with what to do', async () => {
    const b = newBridge();
    const port = Number((await b.start()).split('-')[0]);
    const raw = new Ws(`ws://127.0.0.1:${port}`);
    await new Promise((r) => raw.once('open', r));
    raw.send('{"t":"request","id":1}'); // not a hello
    await new Promise((r) => raw.once('close', r));
    expect(b.linked).toBe(false);
    await expect(b.request({ op: 'get_score' })).rejects.toThrow('link_to_app');
  });

  it('only accepts pages from the addresses it was told about, when it was told', async () => {
    const b = newBridge(['http://allowed.example']);
    const code = await b.start();
    const port = code.split('-')[0];
    const wrongOrigin = new Ws(`ws://127.0.0.1:${port}`, { origin: 'http://evil.example' });
    const closed = await new Promise<number>((r) => wrongOrigin.once('close', (c) => r(c)));
    expect(closed).toBe(1008);
    const right = new Ws(`ws://127.0.0.1:${port}`, { origin: 'http://allowed.example' });
    await new Promise((r) => right.once('open', r));
    right.send(JSON.stringify({ t: 'hello', code: code.split('-')[1], app: 'x' }));
    const welcome = await new Promise<string>((r) => right.once('message', (m) => r(m.toString())));
    expect(JSON.parse(welcome).t).toBe('welcome');
    right.close();
  });

  it('fails waiting requests when the app goes away, and lets a newer link replace an older one', async () => {
    const b = newBridge();
    const code = await b.start();
    const first = newLink(() => new Promise(() => undefined)); // never answers
    first.connect(code);
    await wait(() => first.state === 'linked');
    const waiting = b.request({ op: 'get_score' }, 5000);
    first.disconnect();
    await expect(waiting).rejects.toThrow('disconnected');
    await wait(() => !b.linked);
    const second = newLink(async () => 'second');
    second.connect(code);
    await wait(() => second.state === 'linked');
    const third = newLink(async () => 'third');
    third.connect(code);
    await wait(() => third.state === 'linked' && second.state !== 'linked');
    await expect(b.request({ op: 'get_score' })).resolves.toBe('third');
  });

  it('takes the next port when one is busy, and says so when none is free', async () => {
    const busy = new WebSocketServer({ host: '127.0.0.1', port: PORTS.first });
    await new Promise((r) => busy.once('listening', r));
    try {
      const b = newBridge();
      expect((await b.start()).startsWith(`${PORTS.first + 1}-`)).toBe(true);
      const all = Array.from({ length: PORTS.last - PORTS.first - 1 }, (_, i) => new WebSocketServer({ host: '127.0.0.1', port: PORTS.first + 2 + i }));
      await Promise.all(all.map((s) => new Promise((r) => s.once('listening', r))));
      try {
        await expect(newBridge().start()).rejects.toThrow('No free port');
      } finally {
        for (const s of all) s.close();
      }
    } finally {
      busy.close();
    }
  });

  it('listens only on this computer', async () => {
    const b = newBridge();
    const port = Number((await b.start()).split('-')[0]);
    const { createConnection } = await import('node:net');
    const reachable = (host: string) => new Promise<boolean>((resolve) => { const s = createConnection({ host, port }); s.once('connect', () => { s.destroy(); resolve(true); }); s.once('error', () => resolve(false)); });
    expect(await reachable('127.0.0.1')).toBe(true);
    const { networkInterfaces } = await import('node:os');
    const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
    if (lan) expect(await reachable(lan)).toBe(false);
  });

  it('uses a code the app made, answers a ping with whether it is waiting (never counting it as a wrong code), and links the app that has the code', async () => {
    const b = newBridge();
    const mine = 'KQ7M2XWD';
    const where = await b.start(mine);
    expect(where.endsWith(`-${mine}`)).toBe(true);
    const port = Number(where.split('-')[0]);
    const ping = () => new Promise<unknown>((resolve) => {
      const ws = new Ws(`ws://127.0.0.1:${port}`);
      ws.on('open', () => ws.send(JSON.stringify({ t: 'ping' })));
      ws.on('message', (d) => resolve(JSON.parse(d.toString())));
    });
    for (let i = 0; i < 8; i++) expect(await ping()).toMatchObject({ t: 'ready', waiting: true }); // more than the wrong-code limit
    const link = newLink();
    link.waitFor(mine, { intervalMs: 20 });
    // the app scans the default range; this bridge is on the test range, so link it directly as the app would once it found the port
    link.disconnect();
    link.connect(where);
    await wait(() => link.state === 'linked');
    expect(await ping()).toMatchObject({ t: 'ready', waiting: false });
  });

  it('refuses a code that the app could not have made', async () => {
    const b = newBridge();
    for (const bad of ['short', 'lowercase-not-ok!!', 'AAAAAAAA0', 'IIIIIIII']) await expect(b.start(bad), bad).rejects.toThrow(/not a code the AllegroScore app made/);
  });

  it('waits for a link, and says when nobody linked', async () => {
    const b = newBridge();
    const where = await b.start('KQ7M2XWD');
    expect(await b.waitForLink(50)).toBe(false);
    const link = newLink();
    const pending = b.waitForLink(2000);
    link.connect(where);
    expect(await pending).toBe(true);
  });

  /** What an app does when it links by its own address (no code), from a page whose origin is `origin`. */
  const pairFrom = (port: number, origin: string) => new Promise<{ ws: Ws; messages: { t: string; [k: string]: unknown }[] }>((resolve) => {
    const ws = new Ws(`ws://127.0.0.1:${port}`, { origin });
    const messages: { t: string; [k: string]: unknown }[] = [];
    ws.on('message', (d) => messages.push(JSON.parse(d.toString()) as { t: string }));
    ws.on('open', () => { ws.send(JSON.stringify({ t: 'pair', app: 'Test app' })); resolve({ ws, messages }); });
  });

  it('holds an app that links by its address until the composer confirms it, then remembers it', async () => {
    const trustFile = join(trustDir, 'remembered.json');
    const b = newBridge(undefined, trustFile);
    const port = Number((await b.start()).split('-')[0]);
    const { ws, messages } = await pairFrom(port, 'http://192.168.1.50:4173');
    await wait(() => messages.length > 0);
    expect(messages[0]).toEqual({ t: 'pending', origin: 'http://192.168.1.50:4173' });
    expect(b.linked).toBe(false);
    expect(b.pendingOrigin).toBe('http://192.168.1.50:4173');
    await expect(b.request({ op: 'get_selection' })).rejects.toThrow(/Is http:\/\/192\.168\.1\.50:4173 your AllegroScore app\?.*confirm true/s);
    expect(b.confirmPending()).toBe('http://192.168.1.50:4173');
    await wait(() => messages.some((m) => m.t === 'welcome'));
    expect(b.linked).toBe(true);
    expect(JSON.parse(readFileSync(trustFile, 'utf8'))).toEqual(['http://192.168.1.50:4173']);
    ws.close();
    await wait(() => !b.linked);
    // a later server (a new chat) with the same file links that address at once, with nothing to confirm
    b.close();
    const again = newBridge(undefined, trustFile);
    const port2 = Number((await again.start()).split('-')[0]);
    const second = await pairFrom(port2, 'http://192.168.1.50:4173');
    await wait(() => second.messages.some((m) => m.t === 'welcome'));
    expect(again.linked).toBe(true);
    expect(again.pendingOrigin).toBeUndefined();
    second.ws.close();
  });

  it('never pairs, or asks the composer about, a page on the public internet or one that is not asked about', async () => {
    const b = newBridge();
    const port = Number((await b.start()).split('-')[0]);
    const evil = await pairFrom(port, 'https://evil.example.com');
    await wait(() => evil.messages.some((m) => m.t === 'denied'));
    expect(String(evil.messages.find((m) => m.t === 'denied')!.reason)).toMatch(/home network/);
    expect(b.pendingOrigin).toBeUndefined();
    expect(b.confirmPending()).toBeUndefined();
    expect(existsSync(join(trustDir, 'never'))).toBe(false);
  });

  it('answers a ping with what the app needs to choose a server: linked or not, and trusted or not', async () => {
    const b = newBridge(['http://localhost:4173']);
    const port = Number((await b.start()).split('-')[0]);
    const ping = (origin: string) => new Promise<{ t: string; linked?: boolean; trusted?: boolean }>((resolve) => {
      const ws = new Ws(`ws://127.0.0.1:${port}`, { origin });
      ws.on('open', () => ws.send(JSON.stringify({ t: 'ping' })));
      ws.on('message', (d) => resolve(JSON.parse(d.toString()) as { t: string }));
    });
    expect(await ping('http://localhost:4173')).toMatchObject({ t: 'ready', linked: false, trusted: true });
  });

  it('keeps only the latest waiting app, and tells whoever waits when something happens', async () => {
    const b = newBridge();
    const port = Number((await b.start()).split('-')[0]);
    expect(await b.waitForActivity(30)).toBe(false);
    const wake = b.waitForActivity(2000);
    const first = await pairFrom(port, 'http://localhost:4173');
    expect(await wake).toBe(true);
    const second = await pairFrom(port, 'http://localhost:4174');
    await wait(() => b.pendingOrigin === 'http://localhost:4174');
    await wait(() => first.ws.readyState === 3);
    second.ws.close();
  });
});

describe('addresses a composer can confirm', () => {
  it('accepts this computer and private networks, and refuses the public internet', () => {
    for (const ok of ['http://localhost:4173', 'http://127.0.0.1:4173', 'http://192.168.1.159:4173', 'http://10.0.0.5', 'http://172.20.1.1:3000', 'http://nas:4173', 'http://studio.local:4173', 'http://[::1]:4173', 'http://box.tail1234.ts.net']) expect(isLocalOrigin(ok), ok).toBe(true);
    for (const bad of ['https://evil.example.com', 'http://8.8.8.8', 'http://172.32.0.1', 'http://192.169.1.1', 'not a url', 'https://allegroscore.app']) expect(isLocalOrigin(bad), bad).toBe(false);
  });
});

afterAll(() => rmSync(trustDir, { recursive: true, force: true }));
