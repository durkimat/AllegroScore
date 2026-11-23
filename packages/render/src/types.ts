export interface RenderOptions {
  /** Page width in Verovio units (1 unit = 0.1 mm at scale 100). Wider = more bars per system. */
  pageWidth: number;
  /** Percentage scale, e.g. 36. */
  scale: number;
  /** Draw runs of silent bars as one multi-bar rest (for printed parts; the bars are not editable while collapsed). */
  multiRests?: boolean;
  /** Set for print layout: real pages of this height (same units as pageWidth) instead of one tall page. Page breaks and a title are then included. */
  pageHeight?: number;
  /** Print layout: show a bar number every this many bars (1 = every bar, 0 = none). */
  barNumbers?: number;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = { pageWidth: 2300, scale: 36 };
/** A narrower, larger layout for focus views on phones. */
export const FOCUS_RENDER_OPTIONS: RenderOptions = { pageWidth: 1500, scale: 46 };

export interface RenderedScore {
  /** One tall SVG page (page height is unbounded, so the score is a single scrollable page). */
  svg: string;
  pageCount: number;
  /** Print layout only: one SVG per page. */
  pages?: string[];
  /** IDs of every note/rest/chord element in the SVG (these are the score's event IDs). */
  eventIds: string[];
  /** Cache key: hash of the MusicXML and options. */
  key: string;
  /** Layout time in ms (0 when served from cache). */
  ms: number;
  fromCache: boolean;
}

export interface RenderRequest {
  id: number;
  xml: string;
  options: RenderOptions;
}
export type RenderResponse = { id: number; ok: true; result: Omit<RenderedScore, 'fromCache'> } | { id: number; ok: false; error: string };
