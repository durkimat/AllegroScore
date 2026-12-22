import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { hashString } from './hash';
import type { RenderOptions, RenderRequest, RenderResponse, RenderedScore } from './types';

/** Extracts the IDs of note/rest/chord groups from Verovio's SVG. */
export function extractEventIds(svg: string): string[] {
  const ids: string[] = [];
  for (const m of svg.matchAll(/<g id="([^"]+)" class="(?:note|rest|chord)"/g)) ids.push(m[1]!);
  return ids;
}

/**
 * Thin wrapper over the Verovio WASM toolkit. Synchronous once created: run it inside a Web Worker (see worker.ts)
 * so layout never blocks the UI thread. Verovio is LGPL-3.0: keep this module (and its dependency) replaceable.
 */
export class VerovioEngine {
  private constructor(private readonly toolkit: VerovioToolkit) {}

  static async create(): Promise<VerovioEngine> {
    const module = await createVerovioModule();
    return new VerovioEngine(new VerovioToolkit(module));
  }

  render(xml: string, options: RenderOptions): Omit<RenderedScore, 'fromCache'> {
    const key = hashString(`${JSON.stringify(options)}\n${xml}`);
    const t0 = performance.now();
    const print = options.pageHeight !== undefined;
    this.toolkit.setOptions({
      pageWidth: options.pageWidth,
      pageHeight: print ? options.pageHeight! : 60000,
      scale: options.scale,
      adjustPageHeight: !print,
      svgViewBox: true,
      breaks: 'smart',
      breaksSmartSb: 0, // always honour a system break the composer asked for
      mnumInterval: print ? (options.barNumbers ?? 0) : 0,
      header: print ? 'auto' : 'none',
      footer: 'none',
      // on paper, a last line that is at least half full is stretched to the margin (the engraver's own default is 80%)
      minLastJustification: print ? 0.5 : 0.8,
    });
    if (!this.toolkit.loadData(xml)) throw new Error('Verovio could not load the score');
    const pageCount = this.toolkit.getPageCount();
    const pages = print ? Array.from({ length: pageCount }, (_, i) => this.toolkit.renderToSVG(i + 1)) : undefined;
    const svg = pages ? pages[0]! : this.toolkit.renderToSVG(1);
    return { svg, pageCount, ...(pages ? { pages } : {}), eventIds: extractEventIds(svg), key, ms: Math.round(performance.now() - t0) };
  }
}

/** The worker's request handler, separate from the Worker plumbing so it can be tested directly. */
export function handleRenderRequest(engine: VerovioEngine, req: RenderRequest): RenderResponse {
  try {
    return { id: req.id, ok: true, result: engine.render(req.xml, req.options) };
  } catch (e) {
    return { id: req.id, ok: false, error: (e as Error).message };
  }
}
