import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { WebSocketServer } from 'ws';
import type { RawData, WebSocket } from 'ws';
import { LINK_PORTS, linkPortOrder, newLinkCode } from '@allegroscore/ai';
import type { ChatEvent, ClientMessage, LinkRequest, ServerMessage } from '@allegroscore/ai';

/** Talks to Claude for the linked app (the helper provides one; a tool server started by Claude itself has none). */
export interface Chat {
  /** `session`: the conversation to carry on, empty for a new one, or left out to stay with the last. */
  send(text: string, emit: (event: ChatEvent) => void, session?: string): void;
  stop(): void;
  reset(): void;
}

const HELLO_WITHIN_MS = 5000;
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;
const MAX_MESSAGE = 25 * 1024 * 1024;
const MAX_CHAT = 8000;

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
  readonly #trustFile: string;
  /** App addresses the composer has confirmed (kept in a small file, so each is asked only once). */
  #trusted: Set<string>;
  /** An app that asked to link by its address and is waiting for the composer to confirm it in their assistant's chat. */
  #pendingApp: { socket: WebSocket; origin: string; app: string; timer: NodeJS.Timeout } | undefined;
  #changeWaiters: (() => void)[] = [];
  /** Name the app gave when it linked. */
  appName = '';

  constructor(private readonly options: { origins?: string[]; ports?: { first: number; last: number }; trustFile?: string; /** How long link_to_app waits for an app to turn up before it answers (milliseconds). */ patienceMs?: number; chat?: Chat } = {}) {
    this.#trustFile = options.trustFile ?? join(process.env.ALLEGROSCORE_CONFIG_DIR ?? join(homedir(), '.config', 'allegroscore'), 'trusted-apps.json');
    this.#trusted = new Set(readTrusted(this.#trustFile));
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
        send(socket, { t: 'ready', waiting: this.#waiting, linked: this.linked, trusted: this.#isTrusted(origin), ...(this.options.chat ? { chat: true } : {}) });
        socket.close(1000, 'ready');
        return;
      }
      if (hello?.t === 'pair') {
        const app = String(hello.app ?? 'AllegroScore').slice(0, 60);
        if (this.#isTrusted(origin)) return this.#link(socket, app);
        if (!origin || !isLocalOrigin(origin)) return deny('pairing by address is only offered to an app on this computer or your home network (set ALLEGROSCORE_APP_ORIGINS to allow another address)');
        this.#holdPending(socket, origin, app);
        return;
      }
      if (!hello || hello.t !== 'hello' || typeof hello.code !== 'string' || !sameCode(hello.code, this.#code)) {
        const now = Date.now();
        this.#failures = [...this.#failures.filter((t) => now - t < LOCK_MS), now];
        if (this.#failures.length >= MAX_FAILURES) this.#lockedUntil = now + LOCK_MS;
        return deny('wrong code');
      }
      this.#link(socket, String(hello.app ?? 'AllegroScore').slice(0, 60));
      this.#waiting = false;
    });
  }

  /** Makes `socket` the linked app: tells it so, and starts answering its replies. */
  #link(socket: WebSocket, app: string): void {
    this.#peer?.close(1000, 'replaced by a newer link');
    this.#peer = socket;
    this.appName = app;
    send(socket, { t: 'welcome', server: this.options.chat ? 'AllegroScore helper' : 'AllegroScore tool server', ...(this.options.chat ? { chat: true } : {}) });
    socket.on('message', (data) => this.#answer(socket, data));
    socket.on('close', () => {
      if (this.#peer !== socket) return;
      this.#peer = undefined;
      this.options.chat?.stop();
      this.#failAll(new Error('AllegroScore disconnected from the link.'));
    });
    this.#changed();
  }

  #holdPending(socket: WebSocket, origin: string, app: string): void {
    if (this.#pendingApp) { clearTimeout(this.#pendingApp.timer); this.#pendingApp.socket.close(1000, 'replaced by a newer request'); }
    const timer = setTimeout(() => { if (this.#pendingApp?.socket === socket) { this.#pendingApp = undefined; socket.close(1000, 'not confirmed in time'); } }, 15 * 60_000);
    this.#pendingApp = { socket, origin, app, timer };
    socket.on('close', () => { if (this.#pendingApp?.socket === socket) { clearTimeout(timer); this.#pendingApp = undefined; } });
    send(socket, { t: 'pending', origin });
    this.#changed();
  }

  #isTrusted(origin: string | undefined): boolean {
    return origin !== undefined && (this.#trusted.has(origin) || (this.#origins?.has(origin) ?? false));
  }

  /** The address of an app that is waiting for the composer's confirmation, if any. */
  get pendingOrigin(): string | undefined {
    return this.#pendingApp?.origin;
  }

  /** The composer has confirmed (in their assistant's chat) that the waiting app is theirs: remember its address and link it. Returns the address. */
  confirmPending(): string | undefined {
    const p = this.#pendingApp;
    if (!p) return undefined;
    clearTimeout(p.timer);
    this.#pendingApp = undefined;
    this.#trusted.add(p.origin);
    writeTrusted(this.#trustFile, [...this.#trusted]);
    this.#waiting = false;
    this.#link(p.socket, p.app);
    return p.origin;
  }

  #changed(): void {
    for (const w of this.#changeWaiters.splice(0)) w();
    if (this.linked) for (const w of this.#linkWaiters.splice(0)) w();
  }

  get patienceMs(): number {
    return this.options.patienceMs ?? 6000;
  }

  /** Resolves when an app links or asks to link (true), or after `ms` (false). */
  waitForActivity(ms: number): Promise<boolean> {
    if (this.linked || this.#pendingApp) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.#changeWaiters = this.#changeWaiters.filter((w) => w !== done); resolve(false); }, ms);
      const done = () => { clearTimeout(timer); resolve(true); };
      this.#changeWaiters.push(done);
    });
  }

  #chat(socket: WebSocket, m: Record<string, unknown>): void {
    const chat = this.options.chat;
    if (!chat) return;
    if (m.t === 'chat_stop') chat.stop();
    else if (m.t === 'chat_new') chat.reset();
    else if (m.t === 'chat' && typeof m.id === 'number' && typeof m.text === 'string' && m.text.trim()) {
      const id = m.id;
      // it goes on Claude's command line, so nothing that could be read as an option gets through
      const session = typeof m.session === 'string' && /^([A-Za-z0-9][\w-]{0,99})?$/.test(m.session) ? m.session : undefined;
      chat.send(m.text.slice(0, MAX_CHAT), (event) => send(socket, { t: 'chat_event', id, event }), session);
    }
  }

  #answer(socket: WebSocket, raw: RawData): void {
    // only the app that is linked now may ask for anything
    if (socket !== this.#peer) return;
    const m = parse(raw);
    if (!m) return;
    if (m.t === 'chat' || m.t === 'chat_stop' || m.t === 'chat_new') return this.#chat(socket, m);
    if (m.t !== 'reply' || typeof m.id !== 'number') return;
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
    if (!peer || peer.readyState !== 1) return Promise.reject(new Error(this.#pendingApp ? `AllegroScore (the app at ${this.#pendingApp.origin}) is asking to connect. Ask the composer: "Is ${this.#pendingApp.origin} your AllegroScore app?" If they say yes, call link_to_app with confirm true, then try again.` : 'AllegroScore is not linked. Ask the composer to open AllegroScore in their browser: it connects by itself. Call link_to_app to check, or to get a code they can paste (Settings > Assistant > "Prefer a ready-made message, or a code?").'));
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.#pending.delete(id); reject(new Error('AllegroScore did not answer in time.')); }, timeoutMs);
      this.#pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      send(peer, { t: 'request', id, request });
    });
  }

  close(): void {
    this.options.chat?.stop();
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

function readTrusted(file: string): string[] {
  try {
    if (!existsSync(file)) return [];
    const list = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeTrusted(file: string, origins: string[]): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(origins, null, 2)}\n`, { mode: 0o600 });
}

/** An address on this computer or a home or office network (not the public internet): the only kind a composer can confirm by saying "yes, that is my app". */
export function isLocalOrigin(origin: string): boolean {
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  if (host === 'localhost' || host === '::1' || host.endsWith('.localhost')) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (/^(fe80|fc|fd)/.test(host) && host.includes(':')) return true;
  return !host.includes('.') || /\.(local|lan|home\.arpa|internal|ts\.net)$/.test(host);
}
