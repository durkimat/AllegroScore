/** A line of music on the sheet, measured down the scrolled page. */
export interface Line {
  top: number;
  height: number;
}

const MARGIN = 20;

/**
 * Where to scroll when playback reaches another line, or undefined to stay put. A line that does not fit the window is shown from the same place as the
 * one before, so someone reading the lower parts stays on the lower parts. `from` is the line they were looking at.
 */
export function followLine(o: { scrollTop: number; viewHeight: number; from?: Line | undefined; to: Line }): number | undefined {
  const { scrollTop, viewHeight, from, to } = o;
  if (to.top >= scrollTop && to.top + to.height <= scrollTop + viewHeight) return undefined;
  if (to.height <= viewHeight) return Math.max(0, to.top - Math.min(MARGIN, viewHeight - to.height));
  const place = Math.max(-MARGIN, Math.min(from ? scrollTop - from.top : 0, to.height - viewHeight + MARGIN));
  return Math.max(0, to.top + place);
}
