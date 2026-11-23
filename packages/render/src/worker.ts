/// <reference lib="webworker" />
// Web Worker entry: `new Worker(new URL('@allegroscore/render/worker', import.meta.url), { type: 'module' })`.
import { VerovioEngine, handleRenderRequest } from './engine';
import type { RenderRequest } from './types';

const enginePromise = VerovioEngine.create();
self.onmessage = async (event: MessageEvent<RenderRequest>) => {
  const engine = await enginePromise;
  self.postMessage(handleRenderRequest(engine, event.data));
};
