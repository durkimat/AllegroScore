import type { RenderBackend } from './renderer';
import type { RenderRequest, RenderResponse } from './types';

/** The small part of the Worker API we use, so tests can supply a fake. */
export interface WorkerLike {
  postMessage(message: RenderRequest): void;
  onmessage: ((event: { data: RenderResponse }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  terminate(): void;
}

/** Main-thread proxy for the render worker: one promise per request, matched by ID. */
export class WorkerBackend implements RenderBackend {
  readonly #pending = new Map<number, { resolve: (r: RenderResponse) => void; reject: (e: Error) => void }>();

  constructor(private readonly worker: WorkerLike) {
    worker.onmessage = (event) => {
      const p = this.#pending.get(event.data.id);
      if (!p) return;
      this.#pending.delete(event.data.id);
      p.resolve(event.data);
    };
    worker.onerror = (event) => {
      const error = new Error(`Render worker crashed: ${event.message ?? 'unknown error'}`);
      for (const p of this.#pending.values()) p.reject(error);
      this.#pending.clear();
    };
  }

  render(request: RenderRequest): Promise<RenderResponse> {
    return new Promise((resolve, reject) => {
      this.#pending.set(request.id, { resolve, reject });
      this.worker.postMessage(request);
    });
  }

  dispose(): void {
    this.worker.terminate();
    for (const p of this.#pending.values()) p.reject(new Error('Render worker disposed'));
    this.#pending.clear();
  }
}

/** Adapts a real browser `Worker` to `WorkerLike` (the real Worker's event types differ from the minimal interface). */
export function wrapWorker(worker: Worker): WorkerLike {
  const like: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (message) => worker.postMessage(message),
    terminate: () => worker.terminate(),
  };
  worker.addEventListener('message', (e) => like.onmessage?.({ data: (e as MessageEvent<RenderResponse>).data }));
  worker.addEventListener('error', (e) => like.onerror?.({ message: (e as ErrorEvent).message }));
  return like;
}
