// The drawing of the score as one picture per line, so that a changed line can be replaced without touching the rest of the page.

const NS = 'http://www.w3.org/2000/svg';

/** One engraved line, measured in the engraver's own units (those of the inner `svg.definition-scale`). */
export interface EngravedLine {
  system: Element;
  /** How many bars are on it. */
  bars: number;
  /** Its highest and lowest staff line. */
  top: number;
  bottom: number;
}

export interface Engraving {
  root: Element;
  lines: EngravedLine[];
  width: number;
  height: number;
  /** Screen units of the outer picture per engraver's unit. */
  scale: number;
}

/** The space a line's picture leaves above its top staff line and below its bottom one. */
export interface Room {
  above: number;
  below: number;
}

export function readEngraving(svg: string): Engraving {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const inner = root.querySelector('svg.definition-scale');
  const margin = inner?.querySelector('g.page-margin');
  if (!inner || !margin) throw new Error('The engraving has no page to draw');
  const [, , width, height] = inner.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number];
  const shift = Number(/translate\([^,]+,\s*([-\d.]+)\)/.exec(margin.getAttribute('transform') ?? '')?.[1] ?? 0);
  const lines = [...margin.querySelectorAll(':scope > g.system')].map((system) => {
    const ys = [...system.querySelectorAll('g.measure > g.staff > path')].map((p) => Number(/^M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(p.getAttribute('d') ?? '')?.[1]) + shift).filter(Number.isFinite);
    if (ys.length === 0) throw new Error('The engraving has a line with no staves');
    return { system, bars: system.querySelectorAll(':scope > g.measure').length, top: Math.min(...ys), bottom: Math.max(...ys) };
  });
  return { root, lines, width, height, scale: Number(root.getAttribute('viewBox')!.split(' ')[2]) / width };
}

/** The room each line has in a whole engraving: the space between two lines is shared equally, so stacked pictures look like the one page. */
export function roomIn(e: Engraving, i: number): Room {
  const line = e.lines[i]!;
  const before = e.lines[i - 1];
  const after = e.lines[i + 1];
  return { above: before ? (line.top - before.bottom) / 2 : line.top, below: after ? (after.top - line.bottom) / 2 : e.height - line.bottom };
}

/** A picture of one line of an engraving. */
export function linePicture(e: Engraving, i: number, room: Room): HTMLDivElement {
  const line = e.lines[i]!;
  const height = line.bottom - line.top + room.above + room.below;
  const svg = document.importNode(e.root, false) as SVGSVGElement;
  svg.setAttribute('viewBox', `0 0 ${e.width * e.scale} ${height * e.scale}`);
  for (const child of e.root.children) if (child.localName === 'defs' || child.localName === 'style') svg.appendChild(document.importNode(child, true));
  const from = e.root.querySelector('svg.definition-scale')!;
  const inner = document.importNode(from, false) as SVGSVGElement;
  inner.setAttribute('viewBox', `0 ${line.top - room.above} ${e.width} ${height}`);
  inner.setAttribute('overflow', 'visible'); // high and low notes may reach into the next line's room
  const margin = document.createElementNS(NS, 'g');
  const fromMargin = from.querySelector('g.page-margin')!;
  for (const a of fromMargin.attributes) margin.setAttribute(a.name, a.value);
  margin.appendChild(document.importNode(line.system, true));
  inner.appendChild(margin);
  svg.appendChild(inner);
  const div = document.createElement('div');
  div.className = 'line';
  div.appendChild(svg);
  return div;
}
