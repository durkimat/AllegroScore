import { randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import type { RawData, WebSocket } from 'ws';
import { LINK_PORTS, linkPortOrder, newLinkCode } from '@allegroscore/ai';
import type { ClientMessage, LinkRequest, ServerMessage } from '@allegroscore/ai';

const HELLO_WITHIN_MS = 5000;
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;
const MAX_MESSAGE = 25 * 1024 * 1024;

/**
 * The tool server's end of the live link to AllegroScore. It listens only on this computer (127.0.0.1) once asked, hands out a one-time code, and talks to at most one
 * app at a time. Without the right code in the first message a connection is closed; after several wrong codes it refuses everyone for a minute. The app's answers are
 * data from a browser: they are checked for shape and never run.
 */
export class Bridge {
  #wss: WebSocketServer | undefined;
  #port = 0;
  #code = '';
  #peer: WebSocket | undefined;
  #pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  #nextId = 1;
  #failures: number[] = [];
  #lockedUntil = 0;
  /** True from the moment the app gave us its own code until an app links with it. */
  #waiting = false;
  #linkWaiters: (() => void)[] = [];
  #origins: Set<string> | undefined;
  /** Name the app gave when it linked. */
  appName = '';

  constructor(private readonly options: { origins?: string[]; ports?: { first: number; last: number } } = {}) {
    const list = options.origins ?? (process.env.ALLEGROSCORE_APP_ORIGINS ? process.env.ALLEGROSCORE_APP_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : []);
    this.#origins = list.length > 0 ? new Set(list) : undefined;
  }

  get linked(): boolean {
    return this.#peer !== undefined && this.#peer.readyState === 1;
  }

  /**
   * Starts listening (once) and returns the code to give the composer: `port-CODE`. With `appCode` (made by the app and passed on by the composer's assistant) that
   * code is the one the app must show, and the app is expected to find this server by itself.
   */
  async start(appCode?: string): Promise<string> {
    if (appCode !== undefined) {
      const code = appCode.trim().toUpperCase();
      if (!/^[A-HJKMNP-Z2-9]{8,16}$/.test(code)) throw new Error('That is not a code the AllegroScore app made. Use exactly the code from the message the app gave the composer.');
      this.#code = code;
      this.#waiting = true;
      // a server that already listens somewhere else is moved to where the app will look (unless an app is linked to it already)
      if (this.#wss && !this.linked) { this.#wss.close(); this.#wss = undefined; }
    }
    if (this.#wss) return `${this.#port}-${this.#code}`;
    const { first, last } = this.options.ports ?? LINK_PORTS;
    if (appCode === undefined) this.#code = newLinkCode((n) => randomBytes(n));
    // a code the app made fixes where to start looking for a free port, so the app can find this server without trying them all
    const order = appCode !== undefined ? linkPortOrder(this.#code, { first, last }) : Array.from({ length: last - first + 1 }, (_, i) => first + i);
    for (const port of order) {
      try {
        this.#wss = await listen(port, (socket, origin) => this.#accept(socket, origin));
        this.#port = port;
        return `${port}-${this.#code}`;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
      }
    }
    throw new Error(`No free port for the link between ${first} and ${last}. Close other AllegroScore tool servers and try again.`);
  }

  #accept(socket: WebSocket, origin: string | undefined): void {
    const deny = (reason: string) => {
      send(socket, { t: 'denied', reason });
      socket.close(1008, reason.slice(0, 100));
    };
    if (Date.now() < this.#lockedUntil) return deny('too many wrong codes; wait a minute and ask for a fresh code');
    if (this.#origins && !(origin && this.#origins.has(origin))) return deny('this page is not on the list of allowed app addresses');
    const timer = setTimeout(() => deny('no code received'), HELLO_WITHIN_MS);
    socket.once('message', (raw) => {
      clearTimeout(timer);
      const hello = parse(raw);
      if (hello?.t === 'ping') {
        // lets the app ask "are you the one I am waiting for?" without sending a code, so a wrong server is never shown (or locked by) a wrong one
        send(socket, { t: 'ready', waiting: this.#waiting });
        socket.close(1000, 'ready');
        return;
      }
      if (!hello || hello.t !== 'hello' || typeof hello.code !== 'string' || !sameCode(hello.code, this.#code)) {
        const now = Date.now();
        this.#failures = [...this.#failures.filter((t) => now - t < LOCK_MS), now];
        if (this.#failures.length >= MAX_FAILURES) this.#lockedUntil = now + LOCK_MS;
        return deny('wrong code');
      }
      this.#peer?.close(1000, 'replaced by a newer link');
      this.#peer = socket;
      this.#waiting = false;
      for (const w of this.#linkWaiters.splice(0)) w();
      this.appName = String(hello.app ?? 'AllegroScore').slice(0, 60);
      send(socket, { t: 'welcome', server: 'AllegroScore tool server' });
      socket.on('message', (data) => this.#answer(data));
      socket.on('close', () => {
        if (this.#peer !== socket) return;
        this.#peer = undefined;
        this.#failAll(new Error('AllegroScore disconnected from the link.'));
      });
    });
  }

  #answer(raw: RawData): void {
    const m = parse(raw);
    if (!m || m.t !== 'reply' || typeof m.id !== 'number') return;
    const p = this.#pending.get(m.id);
    if (!p) return;
    clearTimeout(p.timer);
    this.#pending.delete(m.id);
    if (m.ok) p.resolve(m.data);
    else p.reject(new Error(typeof m.error === 'string' ? m.error.slice(0, 4000) : 'The app could not do that.'));
  }

  #failAll(e: Error): void {
    for (const [id, p] of this.#pending) { clearTimeout(p.timer); p.reject(e); this.#pending.delete(id); }
  }

  /** Resolves true as soon as an app is linked, or false after `ms`. */
  waitForLink(ms: number): Promise<boolean> {
    if (this.linked) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.#linkWaiters = this.#linkWaiters.filter((w) => w !== done); resolve(false); }, ms);
      const done = () => { clearTimeout(timer); resolve(true); };
      this.#linkWaiters.push(done);
    });
  }

  /** Asks the linked app something and waits for its answer. */
  request<T>(request: LinkRequest, timeoutMs = 30_000): Promise<T> {
    const peer = this.#peer;
    if (!peer || peer.readyState !== 1) return Promise.reject(new Error('AllegroScore is not linked. Call link_to_app, then paste the code into the app (Prof panel > Assistant link).'));
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.#pending.delete(id); reject(new Error('AllegroScore did not answer in time.')); }, timeoutMs);
      this.#pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      send(peer, { t: 'request', id, request });
    });
  }

  close(): void {
    this.#failAll(new Error('The link was closed.'));
    this.#peer?.close();
    this.#wss?.close();
    this.#wss = undefined;
    this.#peer = undefined;
  }
}

function listen(port: number, onConnection: (socket: WebSocket, origin: string | undefined) => void): Promise<WebSocketServer> {
  return new Promise((resolve, reject) => {
    const wss = new WebSocketServer({ host: '127.0.0.1', port, maxPayload: MAX_MESSAGE });
    wss.once('error', reject);
    wss.once('listening', () => {
      wss.off('error', reject);
      wss.on('error', () => undefined);
      wss.on('connection', (socket, req) => onConnection(socket, req.headers.origin));
      resolve(wss);
    });
  });
}

const send = (socket: WebSocket, m: ServerMessage): void => { if (socket.readyState === 1) socket.send(JSON.stringify(m)); };

function parse(raw: RawData): (ClientMessage & Record<string, unknown>) | undefined {
  try {
    const m = JSON.parse(raw.toString()) as unknown;
    return m && typeof m === 'object' ? (m as ClientMessage & Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function sameCode(given: string, expected: string): boolean {
  const a = Buffer.from(given.toUpperCase());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
