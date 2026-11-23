import { sliceScore, writeMusicXml } from '@allegroscore/core';
import type { Score, SliceOptions } from '@allegroscore/core';
import { LruCache } from './cache';
import { hashString } from './hash';
import { DEFAULT_RENDER_OPTIONS } from './types';
import type { RenderOptions, RenderRequest, RenderResponse, RenderedScore } from './types';

/** Where layout actually runs: a Web Worker in the app, or the engine directly in tests/Node. */
export interface RenderBackend {
  render(request: RenderRequest): Promise<RenderResponse>;
}

export interface ScoreRendererOptions {
  /** Number of rendered scores to remember (each is a few hundred KB of SVG). */
  cacheSize?: number;
}

/**
 * Renders scores (or slices of them) to SVG, with a content-addressed cache and in-flight de-duplication.
 * A proposal's preview score is just another score, so switching between options that were rendered before is instant.
 * Page-level cache for now; per-system caching with frozen line breaks is planned (PLAN.md, rule 8).
 */
export class ScoreRenderer {
  readonly #cache: LruCache<Omit<RenderedScore, 'fromCache'>>;
  readonly #inflight = new Map<string, Promise<RenderedScore>>();
  #nextId = 1;

  constructor(
    private readonly backend: RenderBackend,
    options: ScoreRendererOptions = {},
  ) {
    this.#cache = new LruCache(options.cacheSize ?? 24);
  }

  async render(score: Score, options: RenderOptions = DEFAULT_RENDER_OPTIONS): Promise<RenderedScore> {
    return this.renderXml(writeMusicXml(score, { fillEmptyBars: true }), options);
  }

  /** Renders a range of bars and/or a subset of parts (focus view). */
  async renderSlice(score: Score, slice: SliceOptions, options: RenderOptions = DEFAULT_RENDER_OPTIONS): Promise<RenderedScore> {
    return this.render(sliceScore(score, slice), options);
  }

  async renderXml(xml: string, options: RenderOptions): Promise<RenderedScore> {
    const key = hashString(`${JSON.stringify(options)}\n${xml}`);
    const hit = this.#cache.get(key);
    if (hit) return { ...hit, ms: 0, fromCache: true };
    const pending = this.#inflight.get(key);
    if (pending) return pending;
    const job = (async () => {
      const response = await this.backend.render({ id: this.#nextId++, xml, options });
      if (!response.ok) throw new Error(`Render failed: ${response.error}`);
      this.#cache.set(key, response.result);
      return { ...response.result, fromCache: false };
    })().finally(() => this.#inflight.delete(key));
    this.#inflight.set(key, job);
    return job;
  }

  clearCache(): void {
    this.#cache.clear();
  }
}
