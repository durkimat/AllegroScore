import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { writtenKeyAt } from '@allegroscore/core';
import { durationTicks, eventTicks, eventsBetween, keyAt, lyricToInput, locateEvent, measureLength, moveStep, parseVoiceKey, octaveLineAt, shiftSemitone, pitchAtStaffPosition, pitchToString, resolvePassage, soundingPitch, sliceScore, stepPitch, styleInfo } from '@allegroscore/core';
import type { DurationBase, Pitch, Score, Selection, StaffRef, Step } from '@allegroscore/core';
import { DEFAULT_RENDER_OPTIONS, FOCUS_RENDER_OPTIONS, lineKey, lineScore, replan, spans } from '@allegroscore/render';
import type { DrawnLine, PlannedLine, ScoreRenderer } from '@allegroscore/render';
import { TOOL_DRAG } from './model';
import type { AppModel, EntryTarget, Mark } from './model';
import { linePicture, readEngraving, roomIn } from './sheet';
import type { Room } from './sheet';
import { followLine } from './follow';
import type { Line } from './follow';

interface EventBox {
  id: string;
  voice: number;
  /** Start of the event within its bar, in ticks. */
  start: number;
  cx: number;
  /** Half the element's width: a click within cx +/- halfW counts as on this event. */
  halfW: number;
  /** Vertical extent of the graphic, in SVG units. */
  y0: number;
  y1: number;
}

/** Where the pointer is and which keys are held with it. */
interface PointerAt {
  clientX: number;
  clientY: number;
  shiftKey: boolean;
}

interface Cell {
  /** Which system (row of staves) of the page this bar is in. */
  system: number;
  measure: number;
  staffIndex: number;
  staff: StaffRef;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The staff lines alone (without the padding that makes bars easy to hit with a click). */
  sy: number;
  sh: number;
  /** y of the bottom and top staff lines, and the gap between lines, in SVG units. */
  bottomLine: number;
  spacing: number;
  events: EventBox[];
}

interface ViewFrame {
  fromMeasure: number;
  parts: string[];
  staves: StaffRef[];
}

/** The focus view shows the selected staves plus one neighbour part either side, and a bar of context either side. */
function frameFor(score: Score, sel: Selection, focus: boolean): ViewFrame {
  const allParts = score.parts.map((p) => p.id);
  let parts = allParts;
  let from = 0;
  if (focus) {
    const idx = sel.staves.map((s) => allParts.indexOf(s.part));
    const lo = Math.max(0, Math.min(...idx) - 1);
    const hi = Math.min(allParts.length - 1, Math.max(...idx) + 1);
    parts = allParts.slice(lo, hi + 1);
    from = Math.max(0, sel.fromMeasure - 1);
  }
  const staves = score.parts.filter((p) => parts.includes(p.id)).flatMap((p) => p.staves.map((_, i) => ({ part: p.id, staff: i })));
  return { fromMeasure: from, parts, staves };
}

/** One line of the drawing as it is on screen. */
interface Tile extends DrawnLine {
  el: HTMLDivElement;
  room: Room;
  /** Filled in when the picture first goes on the page. */
  cells?: Cell[];
  ids?: [string, Element][];
}

interface Drawing {
  score: Score;
  frame: ViewFrame;
  key: string;
  tiles: Tile[];
}

/** Below this many bars the whole score is laid out each time: it is quick enough, and the engraver can move the line breaks as you write. */
const KEEP_BREAKS_FROM = 32;

/** Lays out the whole of `score` and cuts it into lines. `firstBar` is the bar of the full score that it starts at. */
async function drawAll(renderer: ScoreRenderer, score: Score, firstBar: number, focus: boolean): Promise<Tile[]> {
  const result = await renderer.render(score, focus ? FOCUS_RENDER_OPTIONS : DEFAULT_RENDER_OPTIONS);
  const engraving = readEngraving(result.svg);
  const joined = spans(score);
  let from = 0;
  return engraving.lines.map((line, i) => {
    const at = { from, to: from + line.bars - 1 };
    from += line.bars;
    const room = roomIn(engraving, i);
    return { from: at.from + firstBar, to: at.to + firstBar, key: lineKey(score, at, joined), room, el: linePicture(engraving, i, room) };
  });
}

/**
 * Splits a line that has gained bars where the engraver would, if they no longer fit. Given a line with its end forced, the engraver squeezes
 * far more bars onto it than it would choose to, so it is asked about the same bars with no breaks at all.
 */
async function wrap(renderer: ScoreRenderer, score: Score, line: PlannedLine, joined: ReturnType<typeof spans>): Promise<PlannedLine[]> {
  const out: PlannedLine[] = [];
  let from = line.from;
  for (;;) {
    const probe = readEngraving((await renderer.renderLine(sliceScore(score, { fromMeasure: from, toMeasure: line.to }), from + 1)).svg);
    if (probe.lines.length === 1) break;
    const at = { from, to: from + probe.lines[0]!.bars - 1 };
    out.push({ ...at, key: lineKey(score, at, joined) });
    from = at.to + 1;
  }
  if (from === line.from) return [line];
  const rest = { from, to: line.to };
  return [...out, { ...rest, key: lineKey(score, rest, joined) }];
}

/** Puts a line that has lost bars together with the line after it, or before it, if the engraver can fit both on one. */
async function join(renderer: ScoreRenderer, score: Score, lines: PlannedLine[], joined: ReturnType<typeof spans>): Promise<PlannedLine[]> {
  const out = [...lines];
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.shrank) continue;
    for (const first of [i, i - 1]) {
      const a = out[first];
      const b = out[first + 1];
      if (!a || !b) continue;
      const probe = readEngraving((await renderer.renderLine(sliceScore(score, { fromMeasure: a.from, toMeasure: b.to }), a.from + 1)).svg);
      if (probe.lines.length > 1) continue;
      const both = { from: a.from, to: b.to };
      out.splice(first, 2, { ...both, key: lineKey(score, both, joined) });
      break;
    }
  }
  return out;
}

/**
 * Draws `score` by engraving only the lines that differ from the last drawing and keeping the others as they are. Returns undefined when only
 * a full layout will do.
 */
async function drawChanged(renderer: ScoreRenderer, last: Drawing, score: Score): Promise<Tile[] | undefined> {
  const plan = replan(last.score, last.tiles, score);
  if (!plan) return undefined;
  const joined = spans(score);
  const wrapped = (await Promise.all(plan.map((line) => (line.grew ? wrap(renderer, score, line, joined) : [line])))).flat();
  const lines = await join(renderer, score, wrapped, joined);
  const drawn = await Promise.all(
    lines.map(async (line, index): Promise<Tile[] | undefined> => {
      if (line.old !== undefined) return [{ ...last.tiles[line.old]!, from: line.from, to: line.to }];
      const chunk = lineScore(score, line, joined);
      const engraving = readEngraving((await renderer.renderLine(chunk.score, chunk.firstBarNumber)).svg);
      // The line is one line of this engraving, or two or more if it has grown too long to fit.
      const out: Tile[] = [];
      let bar = chunk.offset;
      for (const [i, found] of engraving.lines.entries()) {
        const at = { from: bar, to: bar + found.bars - 1 };
        bar += found.bars;
        if (at.to < line.from || at.from > line.to) continue;
        if (at.from < line.from || at.to > line.to) return undefined;
        const room = roomIn(engraving, i);
        // the lines that stay keep their room, so this one takes the rest of the space the engraver wants between them
        const before = lines[index - 1];
        const after = lines[index + 1];
        if (out.length === 0 && before?.old !== undefined) room.above = Math.max(room.above, 2 * room.above - last.tiles[before.old]!.room.below);
        if (at.to === line.to && after?.old !== undefined) room.below = Math.max(room.below, 2 * room.below - last.tiles[after.old]!.room.above);
        out.push({ ...at, key: lineKey(score, at, joined), room, el: linePicture(engraving, i, room) });
      }
      return out.length > 0 ? out : undefined;
    }),
  );
  return drawn.every((t) => t !== undefined) ? drawn.flat() : undefined;
}

/** y of each staff line, read from the SVG (Verovio draws the five lines as the first paths of the staff group). */
function staffLines(staffEl: Element): number[] {
  const ys: number[] = [];
  for (const p of staffEl.querySelectorAll(':scope > path')) {
    const m = /^M\s*[-\d.]+[ ,]+([-\d.]+)/.exec(p.getAttribute('d') ?? '');
    if (m) ys.push(Number(m[1]));
    if (ys.length === 5) break;
  }
  return ys;
}

const NS = 'http://www.w3.org/2000/svg';

// Measuring a graphic (getBBox) is slow enough that measuring every note of a few hundred bars takes seconds. So each event and each bar is
// measured when somebody first asks where it is, which is only ever the few under the pointer or in the selection.
function eventBox(el: SVGGraphicsElement, id: string, voice: number, start: number): EventBox {
  let b: DOMRect | undefined;
  const box = () => (b ??= el.getBBox());
  return {
    id, voice, start,
    get cx() { return box().x + box().width / 2; },
    get halfW() { return box().width / 2; },
    get y0() { return box().y; },
    get y1() { return box().y + box().height; },
  };
}

function makeCell(staffEl: SVGGraphicsElement, at: Pick<Cell, 'system' | 'measure' | 'staffIndex' | 'staff' | 'events'>): Cell {
  let b: DOMRect | undefined;
  const box = () => (b ??= staffEl.getBBox());
  const lines = staffLines(staffEl);
  const five = lines.length === 5;
  const top = Math.min(...lines);
  const bottom = Math.max(...lines);
  return {
    ...at,
    spacing: five ? (bottom - top) / 4 : 90,
    get x() { return box().x; },
    get y() { return box().y - 120; },
    get w() { return box().width; },
    get h() { return box().height + 240; },
    get sy() { return five ? top : box().y; },
    get sh() { return five ? bottom - top : box().height; },
    get bottomLine() { return five ? bottom : box().y + box().height; },
  };
}

const STATUS_LABEL = { open: 'Open', decided: 'Decided', revisit: 'To revisit' } as const;
const passageSpan = (model: AppModel, p: { range: { fromMeasureId: string; toMeasureId: string } }): number => {
  const r = resolvePassage(model.doc.score, p as never);
  return r ? r.toMeasure - r.fromMeasure : 0;
};

export function ScoreView({ model }: { model: AppModel }) {
  const { selection: sel, view } = model;
  const displayed = model.displayed;
  const sheetRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<Drawing | null>(null);
  const drawing = useRef<Drawing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cells = useRef<Cell[]>([]);
  /** Every element of the drawn score that has an ID, so that finding a note does not search the whole page. */
  const byId = useRef(new Map<string, Element>());
  /** The classes added to the drawing for the selection and proposals, to be taken off again. */
  const marked = useRef<[Element, string][]>([]);
  /** Things drawn on top of the score, by kind, to be taken off again. */
  const layers = useRef(new Map<string, Element[]>());
  const revealed = useRef(-1);

  const focus = view === 'focus';
  const frameSel = model.regionsBounds;
  const frame = frameFor(displayed, frameSel, focus);
  const renderKey = `${focus}|${frame.fromMeasure}|${frame.parts.join(',')}|${focus ? frameSel.toMeasure + 1 : ''}`;

  // Render (cached) whenever the displayed score or the view frame changes.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const toMeasure = focus ? Math.min(displayed.measures.length - 1, frameSel.toMeasure + 1) : displayed.measures.length - 1;
        const score = focus ? sliceScore(displayed, { fromMeasure: frame.fromMeasure, toMeasure, parts: frame.parts }) : displayed;
        const last = drawing.current;
        const tiles =
          (!focus && last?.key === renderKey && score.measures.length > KEEP_BREAKS_FROM ? await drawChanged(model.renderer, last, score) : undefined) ??
          (await drawAll(model.renderer, score, frame.fromMeasure, focus));
        if (!cancelled) {
          drawing.current = { score, tiles, frame, key: renderKey };
          setRendered(drawing.current);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [displayed, renderKey]);

  const marginOf = (system: number): SVGGraphicsElement | null => (sheetRef.current?.children[system]?.querySelector('g.page-margin') as SVGGraphicsElement | null | undefined) ?? null;

  function removeLayers(id: string) {
    for (const el of layers.current.get(id) ?? []) el.remove();
    layers.current.delete(id);
  }
  /** The group of this kind on a line, made the first time it is asked for. */
  function layer(id: string, system: number, inert = false): SVGGElement | undefined {
    const margin = marginOf(system);
    if (!margin) return undefined;
    const list = layers.current.get(id) ?? [];
    layers.current.set(id, list);
    let g = list.find((el) => el.parentNode === margin) as SVGGElement | undefined;
    if (!g) {
      g = document.createElementNS(NS, 'g');
      g.setAttribute('id', id);
      if (inert) g.setAttribute('pointer-events', 'none');
      margin.appendChild(g);
      list.push(g);
    }
    return g;
  }

  // Put new lines on the page, leaving the ones that have not changed where they are, and note where their bars and notes are.
  useLayoutEffect(() => {
    const host = sheetRef.current;
    if (!host || !rendered) return;
    // Old lines go first, so that putting a new one in does not mean moving all those below it.
    const wanted = new Set<Element>(rendered.tiles.map((t) => t.el));
    for (const el of [...host.children]) if (!wanted.has(el)) el.remove();
    rendered.tiles.forEach((tile, i) => {
      if (host.children[i] !== tile.el) host.insertBefore(tile.el, host.children[i] ?? null);
    });

    byId.current = new Map();
    cells.current = [];
    rendered.tiles.forEach((tile, system) => {
      if (!tile.cells) {
        const svg = tile.el.querySelector('svg')!;
        // Part names on the score open that part's popover; match each label to its part by name.
        for (const label of svg.querySelectorAll('g.label')) {
          const part = displayed.parts.find((x) => x.name === label.textContent?.trim());
          if (part) {
            label.setAttribute('data-part', part.id);
            label.classList.add('part-label');
          }
        }
        tile.ids = [...svg.querySelectorAll('[id]')].map((el) => [el.id, el]);
        const own = new Map(tile.ids);
        tile.cells = [];
        [...svg.querySelectorAll('g.measure')].forEach((m, mi) => {
          const measureIndex = tile.from + mi;
          [...m.querySelectorAll(':scope > g.staff')].forEach((st, si) => {
            const staff = rendered.frame.staves[si];
            if (!staff) return;
            const events: EventBox[] = [];
            for (const [key, list] of Object.entries(displayed.measures[measureIndex]?.voices ?? {})) {
              const ref = parseVoiceKey(key);
              if (ref.part !== staff.part || ref.staff !== staff.staff) continue;
              let start = 0;
              for (const e of list) {
                const el = own.get(e.id) as SVGGraphicsElement | undefined;
                if (el) events.push(eventBox(el, e.id, ref.voice, start));
                start += eventTicks(e);
              }
            }
            tile.cells!.push(makeCell(st as SVGGraphicsElement, { system, measure: measureIndex, staffIndex: si, staff, events }));
          });
        });
      }
      for (const [id, el] of tile.ids!) byId.current.set(id, el);
      for (const cell of tile.cells) cell.system = system;
      cells.current.push(...tile.cells);
    });
  }, [rendered]);

  // The ghost note belongs to one layout and one tool. Sounding it changes the player's state, which must not wipe it.
  useLayoutEffect(() => {
    removeLayers('ghost-layer');
  }, [rendered, model.tool]);

  // Colour proposal notes, mark the selected note, draw the selection and the other overlays.
  useLayoutEffect(() => {
    const host = sheetRef.current;
    if (!host || !rendered) return;
    for (const id of ['passage-layer', 'sel-layer', 'problem-layer']) removeLayers(id);
    for (const [el, cls] of marked.current) el.classList.remove(cls);
    marked.current = [];
    const mark = (id: string, cls: string) => {
      const el = byId.current.get(id);
      if (!el) return;
      el.classList.add(cls);
      marked.current.push([el, cls]);
    };

    for (const p of model.proposals.visible) {
      for (const id of [...p.diff.changed, ...p.diff.added]) mark(id, `prop-${p.slot}`);
    }
    if (model.selectedEventId) {
      let ids = [model.selectedEventId];
      if (model.rangeEndId) {
        try {
          ids = eventsBetween(displayed, model.selectedEventId, model.rangeEndId).map((e) => e.id);
        } catch {
          ids = [model.selectedEventId]; // the range no longer exists (the score changed): fall back to the single note
        }
      }
      for (const id of ids) mark(id, 'ev-selected');
    }

    if (model.passageOverlay && model.passages.length > 0) {
      const stop = (e: Event) => e.stopPropagation();
      // Larger passages first so the narrower ones are painted over them.
      const ordered = [...model.passages].sort((a, b) => passageSpan(model, b) - passageSpan(model, a));
      for (const p of ordered) {
        const r = resolvePassage(model.doc.score, p);
        if (!r) continue;
        const mine = cells.current.filter((c) => c.measure >= r.fromMeasure && c.measure <= r.toMeasure && (!p.range.staves || p.range.staves.some((x) => x.part === c.staff.part && x.staff === c.staff.staff)));
        let lastX = Number.NaN;
        for (let m = r.fromMeasure; m <= r.toMeasure; m++) {
          const col = mine.filter((c) => c.measure === m);
          if (col.length === 0) continue;
          const x0 = Math.min(...col.map((c) => c.x)), x1 = Math.max(...col.map((c) => c.x + c.w));
          const y0 = Math.min(...col.map((c) => c.y)), y1 = Math.max(...col.map((c) => c.y + c.h));
          const rect = document.createElementNS(NS, 'rect');
          rect.setAttribute('class', `passage-rect pass-${p.status}${p.style ? ' has-style' : ''}`);
          Object.entries({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }).forEach(([k, v]) => rect.setAttribute(k, String(v)));
          layer('passage-layer', col[0]!.system)?.appendChild(rect);
          // A tag at the start of the passage and at the start of each new system.
          if (m === r.fromMeasure || x0 < lastX) {
            const tag = document.createElementNS(NS, 'g');
            tag.setAttribute('class', `passage-tag pass-${p.status}`);
            tag.setAttribute('data-passage', p.id);
            const label = `${p.style ? styleInfo(p.style)?.name ?? p.style : ''}${p.style ? ' · ' : ''}${STATUS_LABEL[p.status]}`;
            const w = Math.max(700, label.length * 140 + 160);
            const bg = document.createElementNS(NS, 'rect');
            Object.entries({ x: x0 + 10, y: y0 - 130, width: w, height: 330, rx: 60 }).forEach(([k, v]) => bg.setAttribute(k, String(v)));
            const t = document.createElementNS(NS, 'text');
            t.setAttribute('x', String(x0 + 50)); t.setAttribute('y', String(y0 + 110));
            t.textContent = label;
            const title = document.createElementNS(NS, 'title');
            title.textContent = model.passageSummary(p.id);
            tag.append(bg, t, title);
            tag.addEventListener('pointerdown', stop);
            tag.addEventListener('click', (e) => { e.stopPropagation(); model.goToPassage(p.id); model.showSummary(p.id); });
            layer('passage-layer', col[0]!.system)?.appendChild(tag);
          }
          lastX = x0;
        }
      }
    }

    // One box per system and run of neighbouring staves, for every selected region.
    const noteMode = Boolean(model.selectedEventId) && model.tool === 'select';
    const boxes: SVGRectElement[] = [];
    model.regions.forEach((region, ri) => {
      for (const b of boxesFor(region)) {
        const r = document.createElementNS(NS, 'rect');
        r.setAttribute('class', `sel-rect${noteMode ? ' note-picked' : ''}${ri < model.regions.length - 1 ? ' earlier' : ''}`);
        Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h }).forEach(([k, v]) => r.setAttribute(k, String(v)));
        layer('sel-layer', b.system)?.appendChild(r);
        boxes.push(r);
      }
    });
    // Bars the rules object to, marked under the staff (red for an error, amber for a warning). Hover for the message.
    if (model.showProblemMarks) {
      for (const m of model.problemMarks) {
        const cell = cells.current.find((c) => c.measure === m.measure && c.staff.part === m.staff.part && c.staff.staff === m.staff.staff);
        if (!cell) continue;
        const r = document.createElementNS(NS, 'rect');
        r.setAttribute('class', `problem-mark ${m.severity}`);
        Object.entries({ x: cell.x + cell.w * 0.08, y: cell.sy + cell.sh + 110, width: cell.w * 0.84, height: 55, rx: 27 }).forEach(([k, v]) => r.setAttribute(k, String(v)));
        const t = document.createElementNS(NS, 'title');
        t.textContent = m.text;
        r.appendChild(t);
        layer('problem-layer', cell.system, true)?.appendChild(r);
      }
    }
    // Scroll to the selection only when the model asks (keyboard moves, going to a passage, changing view), never because the mouse selected something.
    const reveal = model.revealSeq !== revealed.current;
    revealed.current = model.revealSeq;
    if (reveal && boxes.length > 0) {
      const sc = scoreRef.current;
      if (sc) {
        const a = boxes.at(-1)!.getBoundingClientRect();
        const c = sc.getBoundingClientRect();
        // only move if it is not already on screen, so that opening a score shows its top
        const seenAcross = a.left >= c.left && Math.min(a.right, a.left + c.width - 60) <= c.right;
        const seenDown = a.top >= c.top && Math.min(a.bottom, a.top + c.height - 60) <= c.bottom - 80;
        if (!seenAcross || !seenDown) sc.scrollTo({ left: seenAcross ? sc.scrollLeft : Math.max(0, a.left - c.left + sc.scrollLeft - 60), top: seenDown ? sc.scrollTop : Math.max(0, a.top - c.top + sc.scrollTop - 60) });
      }
    }
  }, [rendered, sel, model.extraRegions, model.deselected, model.revealSeq, model.showProblemMarks, model.ruleSettings, model.passages, model.passageOverlay, model.proposals.visible, model.selectedEventId, model.rangeEndId, model]);

  // Light up the notes that are sounding while playback runs, and keep them in view.
  useEffect(() => {
    const host = sheetRef.current;
    if (!host || model.player.state !== 'playing') {
      host?.querySelectorAll('.ev-playing').forEach((el) => el.classList.remove('ev-playing'));
      return;
    }
    let raf = 0;
    let lastKey = '';
    let line = -1;
    const lines = () => [...host.children];
    const lineAt = (el: Element, sc: Element): Line => {
      const r = el.getBoundingClientRect();
      return { top: r.top - sc.getBoundingClientRect().top + sc.scrollTop, height: r.height };
    };
    /** The line taking up most of the window: what the composer is looking at when playback starts. */
    const viewed = (sc: Element): number => {
      const c = sc.getBoundingClientRect();
      const seen = lines().map((el) => { const r = el.getBoundingClientRect(); return Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top); });
      return seen.indexOf(Math.max(...seen));
    };
    const frame = () => {
      const ids = [...new Set(model.player.activeNotes().map((n) => n.eventId))];
      const key = ids.join(',');
      if (key !== lastKey) {
        lastKey = key;
        host.querySelectorAll('.ev-playing').forEach((el) => el.classList.remove('ev-playing'));
        const sounding: { el: Element; line: number }[] = [];
        for (const id of ids) {
          const el = host.querySelector(`[id="${CSS.escape(id)}"]`);
          if (el) {
            el.classList.add('ev-playing');
            sounding.push({ el, line: lines().findIndex((l) => l.contains(el)) });
          }
        }
        const sc = scoreRef.current;
        // the furthest line on: a note held over from the line before must not pull the view back
        const now = Math.max(-1, ...sounding.map((n) => n.line));
        const first = sounding.find((n) => n.line === now)?.el;
        if (first && sc) {
          const r = first.getBoundingClientRect();
          const c = sc.getBoundingClientRect();
          const across = r.right > c.right - 30 || r.left < c.left + 30;
          let top: number | undefined;
          // up and down only on reaching another line: within one, the parts sounding change all the time
          if (now !== line) {
            const from = lines()[line < 0 ? viewed(sc) : line];
            top = followLine({ scrollTop: sc.scrollTop, viewHeight: sc.clientHeight, from: from && lineAt(from, sc), to: lineAt(lines()[now]!, sc) });
            line = now;
          }
          if (across || top !== undefined) {
            sc.scrollTo({ left: across ? Math.max(0, r.left - c.left + sc.scrollLeft - c.width / 3) : sc.scrollLeft, top: top ?? sc.scrollTop, behavior: 'smooth' });
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      host.querySelectorAll('.ev-playing').forEach((el) => el.classList.remove('ev-playing'));
    };
  }, [model.player.state, rendered, model]);

  /** A position on screen in the coordinates of one line of the drawing. */
  function pointIn(system: number, e: { clientX: number; clientY: number }): DOMPoint | undefined {
    const margin = marginOf(system);
    const svg = margin?.ownerSVGElement;
    if (!margin || !svg) return undefined;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(margin.getScreenCTM()!.inverse());
  }

  /** The line of the drawing at this height on screen, or the nearest one. */
  function systemAt(clientY: number): number {
    const lines = sheetRef.current?.children ?? [];
    let lo = 0;
    let hi = lines.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (clientY >= lines[mid]!.getBoundingClientRect().bottom) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** The staff under a pointer event (nearest staff wins in the gaps between staves), and the pointer position on that line of the drawing. */
  function locate(e: { clientX: number; clientY: number }): { cell: Cell; p: DOMPoint } | undefined {
    const at = systemAt(e.clientY);
    let best: { cell: Cell; p: DOMPoint } | undefined;
    let bestDist = Infinity;
    for (const system of [at - 1, at, at + 1]) {
      const p = pointIn(system, e);
      if (!p) continue;
      for (const c of cells.current) {
        if (c.system !== system) continue;
        const d = Math.abs(p.y - (c.bottomLine - 2 * c.spacing));
        if (d < bestDist && d <= 5 * c.spacing && p.x >= c.x && p.x <= c.x + c.w) {
          best = { cell: c, p };
          bestDist = d;
        }
      }
    }
    return best;
  }

  /** The cell (staff in one bar) that a clicked SVG element belongs to, found from its ancestors. Works far from the staff, e.g. on ledger lines. */
  function cellOfElement(target: Element): Cell | undefined {
    const staffEl = target.closest('g.staff');
    const measureEl = target.closest('g.measure');
    const tile = rendered?.tiles.find((t) => t.el.contains(target));
    if (!staffEl || !measureEl || !tile) return undefined;
    const mi = [...tile.el.querySelectorAll('g.measure')].indexOf(measureEl);
    const si = [...measureEl.querySelectorAll(':scope > g.staff')].indexOf(staffEl);
    return cells.current.find((c) => c.measure === tile.from + mi && c.staffIndex === si);
  }

  function entryTarget(e: { clientX: number; clientY: number }): EntryTarget | undefined {
    const hit = locate(e);
    if (!hit) return undefined;
    const { cell, p } = hit;
    const halfSpaces = Math.max(-10, Math.min(18, Math.round((cell.bottomLine - p.y) / (cell.spacing / 2))));
    let target: EventBox | undefined;
    for (const ev of cell.events) if (ev.voice === model.voice && (!target || Math.abs(ev.cx - p.x) < Math.abs(target.cx - p.x))) target = ev;
    return { part: cell.staff.part, staff: cell.staff.staff, measure: cell.measure, startTicks: target?.start ?? 0, halfSpaces };
  }

  function clearGhost() {
    removeLayers('ghost-layer');
  }

  const lastPointer = useRef<PointerAt | null>(null);
  // Pressing or releasing Shift changes the note being slid by a pointer that is holding still.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = lastPointer.current;
      if (!at || e.key !== 'Shift' || !(placing.current || noteDrag.current?.active)) return;
      lastPointer.current = { ...at, shiftKey: e.shiftKey };
      slide(lastPointer.current);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  });
  function leaveScore() {
    lastPointer.current = null;
    model.forgetPreview();
    clearGhost();
  }

  /** A faint notehead where a click would write, snapped to the staff, with its pitch name. Silent until the button is pressed. */
  function onMove(e: React.MouseEvent) {
    lastPointer.current = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
    if (placing.current || noteDrag.current?.active || drag.current?.active) return; // a press draws its own
    if (model.tool !== 'select' || e.shiftKey || e.ctrlKey || e.metaKey || headUnder(e) || (e.target as Element).closest?.('g.part-label')) return clearGhost();
    const t = entryTarget(e);
    const hit = locate(e);
    if (!t || !hit) return clearGhost();
    const pitch = writtenAt(t.part, t.staff, t.measure, t.halfSpaces);
    const cx = columnX(hit.cell, t.startTicks);
    // Redrawing anything costs a fresh layout of the line, so the ghost is only redrawn when it would look different.
    const key = `${cx},${t.halfSpaces},${pitchToString(pitch)}`;
    const shown = layers.current.get('ghost-layer')?.[0];
    if (shown?.isConnected && shown.getAttribute('data-key') === key) return;
    drawGhost(hit.cell, cx, t.halfSpaces, pitchToString(pitch));
    layers.current.get('ghost-layer')?.[0]?.setAttribute('data-key', key);
  }
  /** The written pitch at a line or space of a staff. */
  function writtenAt(partId: string, staff: number, measure: number, halfSpaces: number): Pitch {
    const part = model.doc.score.parts.find((p) => p.id === partId)!;
    return pitchAtStaffPosition(part.staves[staff]!.clef, halfSpaces, writtenKeyAt(model.doc.score, part, measure));
  }
  function columnX(cell: Cell, ticks: number): number {
    return cell.events.find((x) => x.start === ticks)?.cx ?? cell.x + cell.w * 0.3;
  }
  /** Plays a written pitch as this instrument would sound it there. */
  function hear(partId: string, staff: number, measure: number, ticks: number, written: Pitch) {
    const heard = soundingPitch(written, model.doc.score.parts.find((p) => p.id === partId)!);
    void model.previewPitches(partId, [{ ...heard, octave: heard.octave + octaveLineAt(model.doc.score, partId, staff, measure, ticks) }]);
  }
  /** Shift turns each line or space moved into a semitone, sharps going up and flats going down. */
  function semitones(p: Pitch, n: number): Pitch {
    for (let i = 0; i < Math.abs(n); i++) p = shiftSemitone(p, n > 0 ? 1 : -1);
    return p;
  }

  /** Right-click or long-press: select what is under the pointer (unless it is already in the selection), then offer what can be done with it. */
  function onContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    cancelLongPress();
    openMenuAt(e);
  }

  // A touch held still opens the same menu: some tablets send no right-click for it.
  const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  function cancelLongPress() {
    if (longPress.current) window.clearTimeout(longPress.current.timer);
    longPress.current = null;
  }
  function openMenuAt(e: { target: EventTarget; clientX: number; clientY: number }) {
    clearGhost();
    const ids = new Set(cells.current.flatMap((c) => c.events.map((x) => x.id)));
    let el: Element | null = e.target as Element;
    while (el && el !== sheetRef.current && !(el.id && ids.has(el.id))) el = el.parentElement;
    if (el && el !== sheetRef.current && el.id) {
      if (model.selectedEventId !== el.id) model.selectEvent(el.id);
    } else {
      const hit = locate(e);
      // beside a note head or on its stem still means that note, as with a left click
      const near = hit?.cell.events.filter((x) => Math.abs(x.cx - hit.p.x) <= x.halfW && hit.p.y >= x.y0 - hit.cell.spacing && hit.p.y <= x.y1 + hit.cell.spacing).sort((a, b) => Math.abs(a.cx - hit.p.x) - Math.abs(b.cx - hit.p.x))[0];
      if (near) {
        if (model.selectedEventId !== near.id) model.selectEvent(near.id);
        model.openContextMenu(e.clientX, e.clientY);
        return;
      }
      const inside = hit && model.regions.some((r) => hit.cell.measure >= r.fromMeasure && hit.cell.measure <= r.toMeasure && r.staves.some((x) => x.part === hit.cell.staff.part && x.staff === hit.cell.staff.staff));
      if (hit && !inside) {
        model.selectEvent(null);
        model.select({ staves: [hit.cell.staff], fromMeasure: hit.cell.measure, toMeasure: hit.cell.measure });
      }
    }
    model.openContextMenu(e.clientX, e.clientY);
  }

  function onClick(e: React.MouseEvent) {
    clearGhost();
    if (longPressed.current) {
      longPressed.current = false; // lifting the finger after a long press is not a tap on the score
      return;
    }
    if (justDragged.current) return; // this click is the end of a drag-select
    if (model.overlayJustClosed) return; // this click only closed a popover; it is not a click on the score
    const label = (e.target as Element).closest?.('g.part-label');
    if (label) {
      model.openPartMenu(label.getAttribute('data-part')!, e.clientX + 8, e.clientY - 8);
      return;
    }
    if (model.tool === 'rest' || (model.tool === 'select' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !headUnder(e))) {
      const t = entryTarget(e);
      if (t) return write(t);
      if (model.tool === 'rest') return;
    }
    if (model.tool === 'mark') {
      const n = noteUnder(e);
      const p = n && pointIn(n.cell.system, e);
      const loc = n && locateEvent(model.doc.score, n.id);
      if (!n || !p || !loc) return;
      const part = model.doc.score.parts.find((x) => x.id === n.cell.staff.part)!;
      model.applyMark(n.id, pitchAtStaffPosition(part.staves[n.cell.staff.staff]!.clef, halfSpacesAt(n.cell, p), writtenKeyAt(model.doc.score, part, loc.measureIndex)));
      return;
    }
    if (model.tool === 'lyrics') {
      const hitL = locate(e);
      if (!hitL) return;
      const near = hitL.cell.events.filter((x) => Math.abs(x.cx - hitL.p.x) <= x.halfW).sort((a, b) => Math.abs(a.cx - hitL.p.x) - Math.abs(b.cx - hitL.p.x))[0];
      model.startLyric(near?.id ?? null);
      return;
    }
    // Anything else is about the selection: pick the event under the pointer (walk up from the click target to an element whose id is an event), and the bar.
    // A click directly on a note's own graphic always selects it, even if the note is far above or below its staff (many ledger lines).
    const owner = new Map<string, Cell>();
    for (const cell of cells.current) for (const ev of cell.events) owner.set(ev.id, cell);
    let el: Element | null = e.target as Element;
    let picked: string | null = null;
    while (el && el !== sheetRef.current) {
      if (el.id && owner.has(el.id)) {
        picked = el.id;
        break;
      }
      el = el.parentElement;
    }
    const viaElement = picked ? owner.get(picked) : cellOfElement(e.target as Element);
    const p0 = viaElement && pointIn(viaElement.system, e);
    const hit = locate(e) ?? (viaElement && p0 ? { cell: viaElement, p: p0 } : undefined);
    if (!hit) {
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey) model.clearSelection(); // clicking empty paper deselects, as everywhere else
      return;
    }
    if (!picked && hit.p) {
      // Not exactly on a glyph (e.g. on the stem or just beside the note): take the event whose extent contains the click.
      const p = hit.p;
      const near = hit.cell.events.filter((x) => Math.abs(x.cx - p.x) <= x.halfW).sort((a, b) => Math.abs(a.cx - p.x) - Math.abs(b.cx - p.x))[0];
      picked = near?.id ?? null;
    }
    if (e.ctrlKey || e.metaKey) {
      // Ctrl-click adds this bar and staff as another region to work on.
      model.addRegion({ staves: [hit.cell.staff], fromMeasure: hit.cell.measure, toMeasure: hit.cell.measure });
      return;
    }
    if (e.shiftKey && picked && model.selectedEventId) {
      model.extendEventRange(picked);
      return;
    }
    model.selectEvent(picked, true);
    const c = hit.cell;
    if (e.shiftKey) {
      const order = rendered!.frame.staves;
      const idx = (s: StaffRef) => order.findIndex((o) => o.part === s.part && o.staff === s.staff);
      const all = [...sel.staves.map(idx), c.staffIndex];
      const staves = order.slice(Math.min(...all), Math.max(...all) + 1);
      model.select({ staves, fromMeasure: Math.min(sel.fromMeasure, c.measure), toMeasure: Math.max(sel.toMeasure, c.measure) });
    } else {
      model.select({ staves: [c.staff], fromMeasure: c.measure, toMeasure: c.measure });
      if (picked) model.selectEvent(picked); // select() clears nothing about notes, but keep it explicit (the sound already played above)
    }
  }

  /** The boxes that show a region: one per system and run of neighbouring staves (a region over several systems must not be one big box). */
  function boxesFor(region: Selection): { system: number; x: number; y: number; w: number; h: number }[] {
    const inSel = cells.current.filter(
      (c) => c.measure >= region.fromMeasure && c.measure <= region.toMeasure && region.staves.some((x) => x.part === c.staff.part && x.staff === c.staff.staff),
    );
    const out: { system: number; x: number; y: number; w: number; h: number }[] = [];
    for (const system of [...new Set(inSel.map((c) => c.system))]) {
      const rows = inSel.filter((c) => c.system === system);
      const idx = [...new Set(rows.map((c) => c.staffIndex))].sort((x, y) => x - y);
      const runs: number[][] = [];
      for (const i of idx) (runs.at(-1)?.at(-1) === i - 1 ? runs.at(-1)! : runs[runs.push([]) - 1]!).push(i);
      for (const run of runs) {
        const cs = rows.filter((c) => run.includes(c.staffIndex));
        const x0 = Math.min(...cs.map((c) => c.x));
        const x1 = Math.max(...cs.map((c) => c.x + c.w));
        const y0 = Math.min(...cs.map((c) => c.y));
        const y1 = Math.max(...cs.map((c) => c.y + c.h));
        out.push({ system, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
    }
    return out;
  }

  /**
   * What a dragged box selects: the bars and staves it clearly covers. A staff counts when the box covers at least 40% of its height and 25% of the
   * bar's width, so a box that just grazes a staff, or sits in the white space above it, does not take it in.
   */
  function regionForBox(from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }): Selection | undefined {
    if (!rendered) return undefined;
    const hit: Cell[] = [];
    for (let system = systemAt(Math.min(from.clientY, to.clientY)) - 1; system <= systemAt(Math.max(from.clientY, to.clientY)) + 1; system++) {
      const p0 = pointIn(system, from);
      const p1 = pointIn(system, to);
      if (!p0 || !p1) continue;
      const [x0, x1, y0, y1] = [Math.min(p0.x, p1.x), Math.max(p0.x, p1.x), Math.min(p0.y, p1.y), Math.max(p0.y, p1.y)];
      const covered = (c: Cell) => c.system === system && Math.min(y1, c.sy + c.sh) - Math.max(y0, c.sy) >= 0.4 * c.sh && Math.min(x1, c.x + c.w) - Math.max(x0, c.x) >= 0.25 * c.w;
      hit.push(...cells.current.filter(covered));
    }
    if (hit.length === 0) return undefined;
    const staves = rendered.frame.staves.filter((o) => hit.some((c) => c.staff.part === o.part && c.staff.staff === o.staff));
    return { staves, fromMeasure: Math.min(...hit.map((c) => c.measure)), toMeasure: Math.max(...hit.map((c) => c.measure)) };
  }
  function regionForDrag(d: { x: number; y: number; from?: Cell }, to: { clientX: number; clientY: number }): Selection | undefined {
    const box = regionForBox({ clientX: d.x, clientY: d.y }, to);
    if (!d.from || !rendered) return box;
    // (a box that covers staves says which; one too flat to cover any goes by where the pointer is)
    const ends = [d.from, box ? undefined : locate(to)?.cell].filter((c): c is Cell => c !== undefined);
    const bars = [...ends.map((c) => c.measure), ...(box ? [box.fromMeasure, box.toMeasure] : [])];
    const staves = rendered.frame.staves.filter((o) => [...ends.map((c) => c.staff), ...(box?.staves ?? [])].some((x) => x.part === o.part && x.staff === o.staff));
    return { staves, fromMeasure: Math.min(...bars), toMeasure: Math.max(...bars) };
  }
  /** Shows what the dragged box would select while it is still being dragged. */
  function drawPreview(region: Selection | undefined) {
    removeLayers('preview-layer');
    if (!region) return;
    for (const b of boxesFor(region)) {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('class', 'sel-rect preview');
      Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h }).forEach(([k, v]) => r.setAttribute(k, String(v)));
      layer('preview-layer', b.system, true)?.appendChild(r);
    }
  }

  // Drag a box on empty paper to select what it touches; Ctrl-drag adds another region. (Starting on a note does not start a box.)
  /** `from`: set when the box began as a sweep along a staff, which takes in the bar it started in however flat the sweep is. */
  const drag = useRef<{ x: number; y: number; ctrl: boolean; active: boolean; from?: Cell } | null>(null);
  const justDragged = useRef(false);
  // The drag box is updated directly, not through React state: a re-render rebuilds the score and would wipe the live preview while dragging.
  const marqueeRef = useRef<HTMLDivElement>(null);
  const setBox = (box: { left: number; top: number; width: number; height: number } | null) => {
    const el = marqueeRef.current;
    if (!el) return;
    el.style.display = box ? 'block' : 'none';
    if (box) Object.assign(el.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  };

  function boxFrom(e: { clientX: number; clientY: number }, d: { x: number; y: number }) {
    const sc = scoreRef.current!;
    const r = sc.getBoundingClientRect();
    return {
      left: Math.min(d.x, e.clientX) - r.left + sc.scrollLeft,
      top: Math.min(d.y, e.clientY) - r.top + sc.scrollTop,
      width: Math.abs(e.clientX - d.x),
      height: Math.abs(e.clientY - d.y),
    };
  }
  // A press on empty staff: the note to be written, slid up or down before letting go.
  const placing = useRef<{ x: number; y: number; x0: number; target: EntryTarget; cell: Cell; active: boolean; to?: { halfSpaces: number; pitch: Pitch } } | null>(null);
  const pressed = useRef(false); // the press was heard
  // Drag a note: up and down changes its pitch, left and right moves it in time (one undo step, heard once when you let go).
  const noteDrag = useRef<{ id: string; x: number; y: number; p0: DOMPoint | undefined; active: boolean; cell: Cell; cx: number } | null>(null);
  /** The event under the pointer: the one whose graphic was hit, else (hollow noteheads let the pointer through to the staff) the one whose width holds the pointer. */
  function noteUnder(e: { target: EventTarget | null; clientX: number; clientY: number }): { id: string; cell: Cell } | undefined {
    const owner = new Map<string, Cell>();
    for (const cell of cells.current) for (const ev of cell.events) owner.set(ev.id, cell);
    for (let el = e.target as Element | null; el && el !== sheetRef.current; el = el.parentElement) if (el.id && owner.has(el.id)) return { id: el.id, cell: owner.get(el.id)! };
    const hit = locate(e);
    const near = hit?.cell.events.filter((x) => Math.abs(x.cx - hit.p.x) <= x.halfW && hit.p.y >= x.y0 - hit.cell.spacing * 0.5 && hit.p.y <= x.y1 + hit.cell.spacing * 0.5).sort((a, b) => Math.abs(a.cx - hit.p.x) - Math.abs(b.cx - hit.p.x))[0];
    return hit && near ? { id: near.id, cell: hit.cell } : undefined;
  }
  /**
   * The note the pointer is really on: its own graphic, or the box of one of its noteheads (hollow ones let the pointer through). Anywhere
   * else, such as just above a note, is a place to write.
   */
  function headUnder(e: { target: EventTarget | null; clientX: number; clientY: number }): { id: string; cell: Cell } | undefined {
    const owner = new Map<string, Cell>();
    for (const cell of cells.current) for (const ev of cell.events) owner.set(ev.id, cell);
    const pitched = (id: string) => (locateEvent(displayed, id)?.event.pitches.length ?? 0) > 0;
    for (let el = e.target as Element | null; el && el !== sheetRef.current; el = el.parentElement) if (el.id && owner.has(el.id) && pitched(el.id)) return { id: el.id, cell: owner.get(el.id)! };
    const hit = locate(e);
    if (!hit) return undefined;
    for (const ev of hit.cell.events) {
      if (Math.abs(ev.cx - hit.p.x) > ev.halfW + hit.cell.spacing || !pitched(ev.id)) continue;
      const heads = sheetRef.current?.querySelector(`[id="${CSS.escape(ev.id)}"]`)?.querySelectorAll('g.notehead') ?? [];
      for (const head of heads) {
        const r = head.getBoundingClientRect();
        if (e.clientX >= r.left - 2 && e.clientX <= r.right + 2 && e.clientY >= r.top - 1 && e.clientY <= r.bottom + 1) return { id: ev.id, cell: hit.cell };
      }
    }
    return undefined;
  }
  /** The staff position (in half spaces above the bottom line) under a point: one half space is one step in the key. */
  function halfSpacesAt(cell: Cell, p: DOMPoint): number {
    return Math.max(-10, Math.min(18, Math.round((cell.bottomLine - p.y) / (cell.spacing / 2))));
  }
  function drawGhost(cell: Cell, cx: number, halfSpaces: number, text: string) {
    clearGhost();
    const g = layer('ghost-layer', cell.system, true);
    if (!g) return;
    const cy = cell.bottomLine - (halfSpaces * cell.spacing) / 2;
    const head = document.createElementNS(NS, 'ellipse');
    Object.entries({ cx, cy, rx: cell.spacing * 0.7, ry: cell.spacing * 0.5, class: 'ghost-head' }).forEach(([k, v]) => head.setAttribute(k, String(v)));
    const label = document.createElementNS(NS, 'text');
    Object.entries({ x: cx + cell.spacing * 1.2, y: cy + cell.spacing * 0.4, class: 'ghost-label', 'font-size': cell.spacing * 1.3 }).forEach(([k, v]) => label.setAttribute(k, String(v)));
    label.textContent = text;
    g.append(head, label);
  }

  function onPointerDown(e: React.PointerEvent) {
    cancelLongPress();
    longPressed.current = false;
    if (model.overlayJustClosed) return;
    if (e.pointerType === 'touch' && e.isPrimary) {
      const at = { target: e.target, clientX: e.clientX, clientY: e.clientY };
      longPress.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => { longPress.current = null; longPressed.current = true; openMenuAt(at); }, 550) };
    }
    pressed.current = false;
    if (e.button !== 0 || !e.isPrimary || e.pointerType === 'touch' || (model.tool !== 'select' && model.tool !== 'rest') || (e.target as Element).closest?.('g.part-label')) return;
    const modified = e.shiftKey || e.ctrlKey || e.metaKey;
    const n = headUnder(e);
    if (n && model.tool === 'select') {
      if (modified) return; // Shift-click and Ctrl-click extend the selection
      const box = n.cell.events.find((x) => x.id === n.id)!;
      noteDrag.current = { id: n.id, x: e.clientX, y: e.clientY, p0: pointIn(n.cell.system, e), active: false, cell: n.cell, cx: box.cx };
      return;
    }
    const hit = locate(e);
    const t = entryTarget(e);
    if (!modified && hit && t) {
      placing.current = { x: e.clientX, y: e.clientY, target: t, cell: hit.cell, x0: hit.p.x, active: false };
      // heard straight away, and followed as it is slid
      if (model.tool === 'select') {
        const written = writtenAt(t.part, t.staff, t.measure, t.halfSpaces);
        drawGhost(hit.cell, columnX(hit.cell, t.startTicks), t.halfSpaces, pitchToString(written));
        model.forgetPreview();
        hear(t.part, t.staff, t.measure, t.startTicks, written);
        pressed.current = true;
      }
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, ctrl: e.ctrlKey || e.metaKey, active: false };
  }
  /** What the note being written or dragged would be with the pointer here; draws it and lets it be heard. */
  function slide(e: PointerAt) {
    const pl = placing.current;
    if (pl) {
      const p = pointIn(pl.cell.system, e);
      if (!p) return;
      const hs = halfSpacesAt(pl.cell, p);
      const t = pl.target;
      const written = e.shiftKey ? semitones(writtenAt(t.part, t.staff, t.measure, t.halfSpaces), hs - t.halfSpaces) : writtenAt(t.part, t.staff, t.measure, hs);
      pl.to = { halfSpaces: hs, pitch: written };
      if (model.tool !== 'select') return;
      drawGhost(pl.cell, columnX(pl.cell, t.startTicks), hs, pitchToString(written));
      hear(t.part, t.staff, t.measure, t.startTicks, written);
      return;
    }
    const nd = noteDrag.current;
    if (!nd?.active) return;
    const moved = dragged(nd, e);
    if (!moved) return;
    void model.previewPitches(moved.partId, moved.pitches);
    drawGhost(moved.cell, moved.x, moved.halfSpaces, pitchToString(moved.pitches[0]!));
  }
  /** Where a dragged note would land: its new pitches, and its new bar and position if it has been moved sideways. */
  function dragged(nd: NonNullable<typeof noteDrag.current>, e: PointerAt) {
    const loc = locateEvent(model.doc.score, nd.id);
    if (!loc || !nd.p0) return undefined;
    const ref = parseVoiceKey(loc.voice);
    // past the ends of its own bar the note goes where the pointer is, on whatever staff is there
    const own = pointIn(nd.cell.system, e);
    const elsewhere = own && own.x >= nd.cell.x && own.x <= nd.cell.x + nd.cell.w && systemAt(e.clientY) === nd.cell.system ? undefined : locate(e);
    const cell = elsewhere && elsewhere.cell.staff.part === ref.part ? elsewhere.cell : nd.cell;
    const p = pointIn(cell.system, e);
    if (!p) return undefined;
    const halfSpaces = halfSpacesAt(cell, p);
    const delta = halfSpaces - halfSpacesAt(nd.cell, nd.p0);
    const key = keyAt(model.doc.score, cell.measure);
    const pitches = loc.event.pitches.map((pitch) => (e.shiftKey ? semitones(pitch, delta) : delta === 0 ? pitch : stepPitch(pitch, delta, key)));

    let to: { part: string; staff: number; measure: number; startTicks: number } | undefined;
    let x = nd.cx + (p.x - nd.p0.x);
    if (cell === nd.cell) {
      const events = model.doc.score.measures[loc.measureIndex]!.voices[loc.voice]!;
      const start = events.slice(0, loc.index).reduce((sum, ev) => sum + eventTicks(ev), 0);
      const step = durationTicks(moveStep(loc.event));
      const length = measureLength(model.doc.score, loc.measureIndex);
      const steps = Math.trunc((p.x - nd.p0.x) / Math.max(cell.spacing * 1.5, (cell.w * step) / length));
      const at = Math.max(0, Math.min(length - eventTicks(loc.event), start + steps * step));
      if (steps !== 0 && at !== start) to = { part: ref.part, staff: ref.staff, measure: loc.measureIndex, startTicks: at };
    } else {
      const t = entryTarget(e);
      if (t) {
        to = { part: t.part, staff: t.staff, measure: t.measure, startTicks: t.startTicks };
        x = columnX(cell, t.startTicks);
      }
    }
    return { cell, x, halfSpaces, pitches, to, partId: ref.part };
  }
  function onPointerMove(e: React.PointerEvent) {
    if (longPress.current && Math.hypot(e.clientX - longPress.current.x, e.clientY - longPress.current.y) > 10) cancelLongPress(); // that is a scroll
    const at = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
    lastPointer.current = at;
    const pl = placing.current;
    if (pl) {
      if (!pl.active) {
        if (Math.hypot(e.clientX - pl.x, e.clientY - pl.y) < 2) return; // a line to the next space is only a few pixels
        pl.active = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      // a sweep sideways is selecting, not choosing a pitch
      const p = pointIn(pl.cell.system, e);
      if (p && Math.abs(p.x - pl.x0) > 4 * pl.cell.spacing && Math.abs(e.clientX - pl.x) > 1.5 * Math.abs(e.clientY - pl.y)) {
        placing.current = null;
        pressed.current = false;
        clearGhost();
        model.forgetPreview();
        drag.current = { x: pl.x, y: pl.y, ctrl: false, active: true, from: pl.cell };
      } else {
        slide(at);
        return;
      }
    }
    const nd = noteDrag.current;
    if (nd) {
      if (!nd.active) {
        if (Math.hypot(e.clientX - nd.x, e.clientY - nd.y) < 3) return;
        nd.active = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        model.selectEvent(nd.id, false);
        const found = locateEvent(model.doc.score, nd.id);
        if (found) model.forgetPreview(parseVoiceKey(found.voice).part, found.event.pitches); // silent until the pitch changes
      }
      slide(at);
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      d.active = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setBox(boxFrom(e, d));
    drawPreview(regionForDrag(d, e));
  }
  /** The click that follows the end of a drag is not a click on the score. */
  function swallowClick() {
    justDragged.current = true;
    setTimeout(() => { justDragged.current = false; }, 0);
  }
  function onPointerUp(e: React.PointerEvent) {
    cancelLongPress();
    const at = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
    const pl = placing.current;
    if (pl) {
      // a press that did not move is an ordinary click
      if (!pl.active) { placing.current = null; return; }
      slide(at);
      placing.current = null;
      clearGhost();
      swallowClick();
      if (pl.to) write({ ...pl.target, halfSpaces: pl.to.halfSpaces, pitch: pl.to.pitch });
      return;
    }
    const nd = noteDrag.current;
    noteDrag.current = null;
    if (nd?.active) {
      clearGhost();
      swallowClick();
      // back on the toolbar: taken off the score
      if (document.elementFromPoint(e.clientX, e.clientY)?.closest('.palette')) {
        model.deleteSelected();
        return;
      }
      const moved = dragged(nd, at);
      if (moved) model.moveNote(nd.id, { pitches: moved.pitches, ...(moved.to ? { to: moved.to } : {}) });
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (!d?.active || !rendered) return;
    setBox(null);
    swallowClick();
    removeLayers('preview-layer');
    const region = regionForDrag(d, e);
    if (!region) {
      if (!d.ctrl) model.clearSelection(); // a box that covers no staff selects nothing
      return;
    }
    if (d.ctrl) model.addRegion(region);
    else {
      model.selectEvent(null);
      model.select(region);
    }
  }
  function onPointerCancel() {
    cancelLongPress();
    placing.current = noteDrag.current = drag.current = null;
    clearGhost();
    setBox(null);
    removeLayers('preview-layer');
  }
  /** Writes at a place on the staff; what was heard while the button was held is not played again. */
  function write(t: EntryTarget) {
    model.placeAt(t, { quiet: pressed.current });
    // the pointer is resting on the new note, so it must not be heard again from there
    const placed = model.selectedEventId ? locateEvent(model.doc.score, model.selectedEventId) : undefined;
    if (placed) model.forgetPreview(t.part, placed.event.pitches);
    pressed.current = false;
  }

  // Things dragged from the toolbar: a note length or a rest onto the staff, a sign onto a note.
  function onDragOver(e: React.DragEvent) {
    if (!e.dataTransfer.types.includes(TOOL_DRAG)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const hit = locate(e);
    const t = entryTarget(e);
    if (!hit || !t || e.dataTransfer.types.includes(`${TOOL_DRAG}-mark`)) return clearGhost();
    drawGhost(hit.cell, columnX(hit.cell, t.startTicks), t.halfSpaces, pitchToString(writtenAt(t.part, t.staff, t.measure, t.halfSpaces)));
  }
  function onDrop(e: React.DragEvent) {
    const data = e.dataTransfer.getData(TOOL_DRAG);
    if (!data) return;
    e.preventDefault();
    clearGhost();
    const what = JSON.parse(data) as { length?: DurationBase; mark?: Mark; rest?: boolean };
    if (what.mark) {
      const n = headUnder(e) ?? noteUnder(e);
      if (n) model.dropMark(what.mark, n.id, clickedStep(n, e));
      return;
    }
    const t = entryTarget(e);
    if (!t) return;
    const was = model.tool;
    if (what.length) model.setNextDuration(what.length);
    model.setTool(what.rest ? 'rest' : 'select');
    model.placeAt(t);
    model.setTool(was === 'rest' && !what.rest ? 'select' : was);
  }
  /** The line or space clicked, as written: it picks one note of a chord. */
  function clickedStep(n: { id: string; cell: Cell }, e: { clientX: number; clientY: number }): { step: Step; octave: number } | undefined {
    const p = pointIn(n.cell.system, e);
    const loc = locateEvent(model.doc.score, n.id);
    return p && loc ? writtenAt(n.cell.staff.part, n.cell.staff.staff, loc.measureIndex, halfSpacesAt(n.cell, p)) : undefined;
  }

  // Lyric editor: an input placed just under the note being edited, inside the scrolling area so it moves with the score.
  const [lyricBox, setLyricBox] = useState<{ left: number; top: number; value: string } | null>(null);
  useLayoutEffect(() => {
    const id = model.lyricEditId;
    const host = sheetRef.current;
    const sc = scoreRef.current;
    if (!id || !host || !sc || !rendered) {
      setLyricBox(null);
      return;
    }
    const el = host.querySelector(`[id="${CSS.escape(id)}"]`);
    if (!el) {
      setLyricBox(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const c = sc.getBoundingClientRect();
    const loc = locateEvent(displayed, id);
    setLyricBox({
      left: r.left - c.left + sc.scrollLeft - 8,
      top: r.bottom - c.top + sc.scrollTop + 4,
      value: lyricToInput(loc?.event.lyrics[model.lyricVerse]),
    });
    // keep the note in view as editing moves along the line
    if (r.right > c.right - 40 || r.left < c.left + 40) sc.scrollTo({ left: Math.max(0, r.left - c.left + sc.scrollLeft - c.width / 3), behavior: 'smooth' });
  }, [model.lyricEditId, rendered, model.lyricVerse, displayed, model]);

  return (
    <div className="score" ref={scoreRef} data-testid="score" data-tool={model.tool}>
      {error && <div className="render-error">Could not render: {error}</div>}
      {!rendered && !error && <div className="loading">Laying out the score…</div>}
      <div className="paper" data-view={view} style={{ '--zoom': model.zoom } as React.CSSProperties}>
        <div className="paper-head" data-testid="paper-head">
          <div className="paper-title">{model.doc.score.title}</div>
          {model.doc.score.composer && <div className="paper-composer">{model.doc.score.composer}</div>}
        </div>
        <div className="sheet" ref={sheetRef} onDragStart={(e) => e.preventDefault()} onClick={onClick} onContextMenu={onContextMenu} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onDragOver={onDragOver} onDragLeave={clearGhost} onDrop={onDrop} onMouseMove={onMove} onMouseLeave={leaveScore} data-view={view} />
      </div>
      <div className="marquee" data-testid="marquee" ref={marqueeRef} style={{ display: 'none' }} />
      {lyricBox && (
        <div className="lyric-editor" style={{ left: lyricBox.left, top: lyricBox.top }}>
          <input
            key={model.lyricEditId}
            data-testid="lyric-input"
            autoFocus
            defaultValue={lyricBox.value}
            aria-label="Syllable (Space or - for the next note, Enter to finish, _ to extend)"
            onKeyDown={(e) => {
              const value = e.currentTarget.value;
              if (e.key === ' ') {
                e.preventDefault();
                model.commitLyric(value, true);
              } else if (e.key === '-' && value.length > 0 && !value.endsWith('-')) {
                e.preventDefault();
                model.commitLyric(`${value}-`, true);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                model.commitLyric(value, false);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                model.cancelLyric();
              }
            }}
          />
          <button className="btn small" aria-label="Next note" onClick={(e) => model.commitLyric((e.currentTarget.previousSibling as HTMLInputElement).value, true)}>▶</button>
        </div>
      )}
    </div>
  );
}
