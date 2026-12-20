/**
 * The live link between AllegroScore (in a browser) and an assistant's tool server (a program on the same computer): a small request/reply protocol over a WebSocket.
 * The tool server listens on 127.0.0.1 and gives out a one-time link code; the composer pastes it into the app, which connects out to the server. Nothing else may
 * connect: the first message must carry the code.
 */

export const LINK_PORTS = { first: 47321, last: 47340 } as const;

/** A request the tool server sends to the app. */
export type LinkRequest =
  | { op: 'get_selection' }
  | { op: 'get_score' }
  | { op: 'get_decisions' }
  /** Music from another open score (a source): the bars and parts the composer chose there, or the ones asked for. */
  | { op: 'get_source'; tab?: number; fromBar?: number; toBar?: number; parts?: string[] }
  | { op: 'propose'; notation: string; title: string; explanation?: string; techniques?: string[]; fromBar?: number; toBar?: number; parts?: string[] };

export type ClientMessage =
  | { t: 'ping' }
  | { t: 'hello'; code: string; app: string }
  /** Ask to be linked by the page's own address (no code): accepted at once if the server already trusts that address, otherwise held until the composer confirms in their assistant's chat. */
  | { t: 'pair'; app: string }
  | { t: 'reply'; id: number; ok: true; data: unknown }
  | { t: 'reply'; id: number; ok: false; error: string };

/** `ready` answers a ping: whether this server is waiting for an app to pick up a code the composer's assistant was given. */
export type ServerMessage = { t: 'welcome'; server: string } | { t: 'ready'; waiting: boolean; linked?: boolean; trusted?: boolean } | { t: 'pending'; origin: string } | { t: 'denied'; reason: string } | { t: 'request'; id: number; request: LinkRequest };

export interface SelectionInfo {
  title: string;
  bars: number;
  style?: string;
  parts: { id: string; name: string; staves: number }[];
  /** 1-based bars and the part ids selected, or undefined when nothing is selected. */
  selection?: { fromBar: number; toBar: number; parts: string[] };
  /** What the parts being worked on can play, one line per part with a known instrument. */
  instruments?: string[];
  /** The other scores open in the app (sources to work from). `tab` is the number to pass to get_source. */
  sources?: { tab: number; title: string; locked: boolean; bars: number; parts: { id: string; name: string; staves: number }[]; selection?: { fromBar: number; toBar: number; parts: string[] }; chosen: boolean }[];
}

export interface SourceInfo {
  title: string;
  fromBar: number;
  toBar: number;
  /** Notation of the bars, in sounding pitch, in the same notation apply_notation reads. */
  notation: string;
  /** Set when the bars asked for were cut short. */
  truncated?: string;
  instruments?: string[];
}

export interface DecisionInfo {
  id: string;
  title: string;
  sentAt: string;
  status: 'pending' | 'accepted' | 'rejected' | 'superseded';
}

export interface ProposeReply {
  optionId: string;
  errors: number;
  warnings: number;
  lines: string[];
  note?: string;
}

/**
 * The ports to try for a code made by the app, in order. The tool server takes the first free one in this order, so the app can walk the same order: servers it meets
 * on the way answer (they are busy with something else), and the first closed port is where its own server will appear. That keeps failed connections to one port,
 * which matters because browsers slow down repeated failed connections to the same address.
 */
export function linkPortOrder(code: string, range: { first: number; last: number } = LINK_PORTS): number[] {
  const count = range.last - range.first + 1;
  let h = 2166136261;
  for (const ch of code.toUpperCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const start = h % count;
  return Array.from({ length: count }, (_, i) => range.first + ((start + i) % count));
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 8;

/** `port-CODE`, or `host@port-CODE` for a server on another computer (the code is the only secret: shown to the composer by the assistant, never stored). */
export function parseLinkCode(text: string): { host: string; port: number; code: string } | { error: string } {
  const m = /^\s*(?:([A-Za-z0-9.-]+)@)?(\d{4,5})-([A-Za-z0-9]{6,16})\s*$/.exec(text);
  if (!m) return { error: 'That is not a link code. It looks like 47321-ABCD2345: ask your assistant for one.' };
  const port = Number(m[2]);
  if (port < 1024 || port > 65535) return { error: 'That port number is not usable.' };
  return { host: m[1] ?? '127.0.0.1', port, code: m[3]!.toUpperCase() };
}

/** A random code the composer can read out or paste: letters and digits without the confusable ones. */
export function newLinkCode(random: (n: number) => Uint8Array): string {
  const bytes = random(CODE_LENGTH);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** off: nothing; watching: looking for a running assistant; pending: found one, waiting for the composer to confirm in its chat; waiting: waiting for a code made here to be picked up; connecting; linked; failed. */
export type LinkState = 'off' | 'watching' | 'pending' | 'waiting' | 'connecting' | 'linked' | 'failed';

export interface AssistantLinkOptions {
  appName: string;
  /** Answers one request from the assistant; throw an Error to send its message back as the failure. */
  handler: (request: LinkRequest) => Promise<unknown>;
  onChange: () => void;
  /** Replaceable for tests; default is the platform's WebSocket. */
  WebSocketImpl?: typeof WebSocket;
  connectTimeoutMs?: number;
}

/** The app's side of the link. */
export class AssistantLink {
  state: LinkState = 'off';
  /** What to tell the composer about the state. */
  message = 'Not linked.';
  /** Which server answered (for display). */
  server = '';
  #socket: WebSocket | undefined;
  /** Set while looking for a waiting server; replaced or cleared to stop the search. */
  #waiting: object | undefined;
  #waitTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #o: AssistantLinkOptions;

  constructor(options: AssistantLinkOptions) {
    this.#o = options;
  }

  connect(linkCode: string): void {
    this.disconnect();
    const parsed = parseLinkCode(linkCode);
    if ('error' in parsed) return this.#set('failed', parsed.error);
    this.#open(parsed.host, parsed.port, { code: parsed.code });
  }

  /**
   * The composer's assistant was given `code` (made here, passed through the clipboard): look for the tool server on this computer that is waiting for it, and link
   * as soon as it appears. Servers answer a harmless ping with whether they are waiting, so a server that is not ours never sees a wrong code.
   */
  waitFor(code: string, options: { timeoutMs?: number; intervalMs?: number } = {}): void {
    this.disconnect();
    if (!(this.#o.WebSocketImpl ?? globalThis.WebSocket)) return this.#set('failed', 'This browser cannot open the link.');
    const norm = code.trim().toUpperCase();
    const give = Date.now() + (options.timeoutMs ?? 15 * 60_000);
    const token = {};
    this.#waiting = token;
    this.#set('waiting', 'Waiting for Claude to pick up the message…');
    const order = linkPortOrder(norm);
    const scan = async (): Promise<void> => {
      if (this.#waiting !== token) return;
      if (Date.now() > give) {
        this.#waiting = undefined;
        return this.#set('failed', "Claude did not connect. Check that you pasted the message into Claude and that Claude can use the AllegroScore connector (step 1), then press Ask Claude again.");
      }
      let port = 0;
      for (const p of order) {
        if (this.#waiting !== token) return;
        const r = await this.#probe(p);
        if (r.open && r.waiting) { port = p; break; }
        if (!r.open) break; // our server takes the first free port in this order, so it is not past here
      }
      if (this.#waiting !== token) return;
      if (port) {
        this.#waiting = undefined;
        return this.#open('127.0.0.1', port, { code: norm });
      }
      this.#waitTimer = setTimeout(() => void scan(), options.intervalMs ?? 1500);
    };
    void scan();
  }

  /**
   * Looks (quietly, until it finds one) for a running assistant tool server on this computer that has no app linked yet, and asks it to link by this page's address.
   * A server that already trusts this address links at once; otherwise the assistant asks the composer to confirm, once, in its chat.
   */
  watch(options: { intervalMs?: number } = {}): void {
    this.disconnect();
    if (!(this.#o.WebSocketImpl ?? globalThis.WebSocket)) return this.#set('failed', 'This browser cannot open the link.');
    const token = {};
    this.#waiting = token;
    this.#set('watching', 'Looking for a running Claude with the AllegroScore connector…');
    const scan = async (): Promise<void> => {
      if (this.#waiting !== token) return;
      let port = 0;
      // not while the tab is in the background: no need to knock on local ports for a page nobody is looking at
      if (typeof document === 'undefined' || !document.hidden) {
        // servers take the first free port, so they sit side by side from the first: stop at the first closed one (failed connections to one address are slowed by browsers)
        for (let p: number = LINK_PORTS.first; p <= LINK_PORTS.last; p++) {
          if (this.#waiting !== token) return;
          const r = await this.#probe(p);
          if (!r.open) break;
          if (!r.linked) { port = p; break; }
        }
      }
      if (this.#waiting !== token) return;
      if (port) {
        this.#waiting = undefined;
        return this.#open('127.0.0.1', port, { pair: true });
      }
      this.#waitTimer = setTimeout(() => void scan(), options.intervalMs ?? 2500);
    };
    void scan();
  }

  /** Asks whatever listens on this port, with a ping that never counts as a wrong code, whether it is a tool server and what state it is in. */
  #probe(port: number): Promise<{ open: false } | { open: true; waiting: boolean; linked: boolean }> {
    const Impl = this.#o.WebSocketImpl ?? globalThis.WebSocket;
    return new Promise((resolve) => {
      let socket: WebSocket;
      try { socket = new Impl(`ws://127.0.0.1:${port}`); } catch { return resolve({ open: false }); }
      const done = (r: { open: false } | { open: true; waiting: boolean; linked: boolean }) => { clearTimeout(timer); socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null; try { socket.close(); } catch { /* already closed */ } resolve(r); };
      const timer = setTimeout(() => done({ open: false }), 1500);
      socket.onopen = () => socket.send(JSON.stringify({ t: 'ping' } satisfies ClientMessage));
      socket.onmessage = (ev) => {
        try {
          const m = JSON.parse(String(ev.data)) as { t?: string; waiting?: boolean; linked?: boolean };
          done({ open: true, waiting: m.t === 'ready' && m.waiting === true, linked: m.t !== 'ready' || m.linked === true });
        } catch { done({ open: true, waiting: false, linked: true }); }
      };
      socket.onerror = () => done({ open: false });
      socket.onclose = () => done({ open: false });
    });
  }

  #open(host: string, port: number, auth: { code: string } | { pair: true }): void {
    const Impl = this.#o.WebSocketImpl ?? globalThis.WebSocket;
    if (!Impl) return this.#set('failed', 'This browser cannot open the link.');
    this.#set('connecting', `Connecting to ${host}:${port}…`);
    let socket: WebSocket;
    try {
      socket = new Impl(`ws://${host}:${port}`);
    } catch (e) {
      return this.#set('failed', `Could not start the link: ${(e as Error).message}`);
    }
    this.#socket = socket;
    const where = `${host}:${port}`;
    const timer = setTimeout(() => { if (this.#socket === socket && this.state === 'connecting') { this.#set('failed', `No answer from ${where}. Is the assistant's tool server running, and is the code from this session? (If this page is on another computer, the server must be reachable from it.)`); socket.close(); } }, this.#o.connectTimeoutMs ?? 6000);
    socket.onopen = () => socket.send(JSON.stringify(('code' in auth ? { t: 'hello', code: auth.code, app: this.#o.appName } : { t: 'pair', app: this.#o.appName }) satisfies ClientMessage));
    socket.onmessage = (ev) => void this.#receive(socket, String(ev.data));
    socket.onerror = () => { if (this.#socket === socket && this.state === 'connecting') this.#set('failed', `Could not reach ${where}. Is the assistant's tool server running, and does the browser allow this page to connect to the local computer?`); };
    socket.onclose = () => {
      clearTimeout(timer);
      if (this.#socket !== socket) return;
      this.#socket = undefined;
      if (this.state === 'linked') this.#set('off', 'The assistant disconnected.');
      else if (this.state === 'pending') this.#set('off', 'The assistant went away before it confirmed.');
      else if (this.state === 'connecting') this.#set('failed', 'The link closed before it was ready.');
    };
  }

  disconnect(): void {
    this.#waiting = undefined;
    clearTimeout(this.#waitTimer);
    const s = this.#socket;
    this.#socket = undefined;
    if (s) { try { s.close(); } catch { /* it was already closed */ } }
    if (this.state !== 'off') this.#set('off', 'Not linked.');
  }

  #set(state: LinkState, message: string): void {
    this.state = state;
    this.message = message;
    this.#o.onChange();
  }

  async #receive(socket: WebSocket, raw: string): Promise<void> {
    let m: ServerMessage;
    try {
      m = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }
    if (m.t === 'pending') {
      this.#set('pending', `Found Claude. Tell it what you want to do with your score: it will ask you, once, to confirm that this app (${m.origin}) is yours.`);
    } else if (m.t === 'welcome') {
      this.server = m.server;
      this.#set('linked', `Linked to ${m.server}.`);
    } else if (m.t === 'denied') {
      this.#set('failed', `The assistant refused the link: ${m.reason}`);
      socket.close();
    } else if (m.t === 'request' && this.state === 'linked') {
      let reply: ClientMessage;
      try {
        reply = { t: 'reply', id: m.id, ok: true, data: await this.#o.handler(m.request) };
      } catch (e) {
        reply = { t: 'reply', id: m.id, ok: false, error: (e as Error).message };
      }
      if (this.#socket === socket && socket.readyState === 1) socket.send(JSON.stringify(reply));
    }
  }
}
