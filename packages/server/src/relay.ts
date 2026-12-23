import type { ClientMessage, LinkRequest, ServerMessage } from '@allegroscore/ai';

/** The open app at the other end of a socket, asked things on Claude's behalf. Its answers are data from a browser: checked for shape, never run. */
export interface Socket {
  send(text: string): void;
}

const MAX_MESSAGE = 1024 * 1024 * 20;

export class AppRelay {
  #pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  // a restart must not reuse a number an earlier request is still waiting on
  #next = Math.floor(Math.random() * 1e9);

  constructor(private readonly app: () => Socket | undefined) {}

  request<T>(request: LinkRequest, timeoutMs = 30_000): Promise<T> {
    const socket = this.app();
    if (!socket) return Promise.reject(new Error('AllegroScore is not open. Ask the composer to open it in their web browser (and sign in), then try again.'));
    const id = this.#next++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error('AllegroScore did not answer. Ask the composer to check its browser tab is still open, then try again.'));
      }, timeoutMs);
      this.#pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      socket.send(JSON.stringify({ t: 'request', id, request } satisfies ServerMessage));
    });
  }

  /** Takes an answer from the app. Anything that is not an answer to something we asked is ignored. */
  receive(text: string): void {
    if (text.length > MAX_MESSAGE) return;
    let m: ClientMessage;
    try {
      m = JSON.parse(text) as ClientMessage;
    } catch {
      return;
    }
    if (m?.t !== 'reply' || typeof m.id !== 'number') return;
    const p = this.#pending.get(m.id);
    if (!p) return;
    clearTimeout(p.timer);
    this.#pending.delete(m.id);
    if (m.ok) p.resolve(m.data);
    else p.reject(new Error(typeof m.error === 'string' ? m.error.slice(0, 4000) : 'The app could not do that.'));
  }
}
