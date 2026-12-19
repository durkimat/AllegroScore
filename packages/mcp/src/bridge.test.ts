import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket as Ws, WebSocketServer } from 'ws';
import { AssistantLink } from '@allegroscore/ai';
import type { LinkRequest } from '@allegroscore/ai';
import { Bridge } from './bridge';

const PORTS = { first: 47600, last: 47605 };
const bridges: Bridge[] = [];
const links: AssistantLink[] = [];
afterEach(() => { for (const l of links.splice(0)) l.disconnect(); for (const b of bridges.splice(0)) b.close(); });
const wait = async (ok: () => boolean, ms = 3000) => { const t0 = Date.now(); while (!ok()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const newBridge = (origins?: string[]) => { const b = new Bridge({ ports: PORTS, ...(origins ? { origins } : {}) }); bridges.push(b); return b; };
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
});
