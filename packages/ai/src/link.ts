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
  | { op: 'propose'; notation: string; title: string; explanation?: string; techniques?: string[]; fromBar?: number; toBar?: number; parts?: string[] };

export type ClientMessage =
  | { t: 'hello'; code: string; app: string }
  | { t: 'reply'; id: number; ok: true; data: unknown }
  | { t: 'reply'; id: number; ok: false; error: string };

export type ServerMessage = { t: 'welcome'; server: string } | { t: 'denied'; reason: string } | { t: 'request'; id: number; request: LinkRequest };

export interface SelectionInfo {
  title: string;
  bars: number;
  style?: string;
  parts: { id: string; name: string; staves: number }[];
  /** 1-based bars and the part ids selected, or undefined when nothing is selected. */
  selection?: { fromBar: number; toBar: number; parts: string[] };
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

export type LinkState = 'off' | 'connecting' | 'linked' | 'failed';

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
  readonly #o: AssistantLinkOptions;

  constructor(options: AssistantLinkOptions) {
    this.#o = options;
  }

  connect(linkCode: string): void {
    this.disconnect();
    const parsed = parseLinkCode(linkCode);
    if ('error' in parsed) return this.#set('failed', parsed.error);
    const Impl = this.#o.WebSocketImpl ?? globalThis.WebSocket;
    if (!Impl) return this.#set('failed', 'This browser cannot open the link.');
    this.#set('connecting', `Connecting to ${parsed.host}:${parsed.port}…`);
    let socket: WebSocket;
    try {
      socket = new Impl(`ws://${parsed.host}:${parsed.port}`);
    } catch (e) {
      return this.#set('failed', `Could not start the link: ${(e as Error).message}`);
    }
    this.#socket = socket;
    const timer = setTimeout(() => { if (this.#socket === socket && this.state === 'connecting') { this.#set('failed', `No answer from ${parsed.host}:${parsed.port}. Is the assistant's tool server running, and is the code from this session? (If this page is on another computer, the server must be reachable from it.)`); socket.close(); } }, this.#o.connectTimeoutMs ?? 6000);
    socket.onopen = () => socket.send(JSON.stringify({ t: 'hello', code: parsed.code, app: this.#o.appName } satisfies ClientMessage));
    socket.onmessage = (ev) => void this.#receive(socket, String(ev.data));
    socket.onerror = () => { if (this.#socket === socket && this.state === 'connecting') this.#set('failed', `Could not reach ${parsed.host}:${parsed.port}. Is the assistant's tool server running, and does the browser allow this page to connect to the local computer?`); };
    socket.onclose = () => {
      clearTimeout(timer);
      if (this.#socket !== socket) return;
      this.#socket = undefined;
      if (this.state === 'linked') this.#set('off', 'The assistant disconnected.');
      else if (this.state === 'connecting') this.#set('failed', 'The link closed before it was ready.');
    };
  }

  disconnect(): void {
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
    if (m.t === 'welcome') {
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
