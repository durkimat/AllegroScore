import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sliceScore } from '@allegroscore/core';
import type { Score, Selection, StaffRef } from '@allegroscore/core';
import { DEFAULT_RENDER_OPTIONS, FOCUS_RENDER_OPTIONS } from '@allegroscore/render';
import type { RenderedScore } from '@allegroscore/render';
import type { AppModel } from './model';

interface Cell {
  measure: number;
  staffIndex: number;
  staff: StaffRef;
  x: number;
  y: number;
  w: number;
  h: number;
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

export function ScoreView({ model }: { model: AppModel }) {
  const { selection: sel, view } = model;
  const displayed = model.displayed;
  const sheetRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<{ result: RenderedScore; frame: ViewFrame; key: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cells = useRef<Cell[]>([]);
  const wantScroll = useRef(true);

  const focus = view === 'focus';
  const frame = frameFor(displayed, sel, focus);
  const renderKey = `${focus}|${frame.fromMeasure}|${frame.parts.join(',')}|${focus ? sel.toMeasure + 1 : ''}`;

  // Render (cached) whenever the displayed score or the view frame changes.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const toMeasure = focus ? Math.min(displayed.measures.length - 1, sel.toMeasure + 1) : displayed.measures.length - 1;
        const result = focus
          ? await model.renderer.render(sliceScore(displayed, { fromMeasure: frame.fromMeasure, toMeasure, parts: frame.parts }), FOCUS_RENDER_OPTIONS)
          : await model.renderer.render(displayed, DEFAULT_RENDER_OPTIONS);
        if (!cancelled) {
          setRendered({ result, frame, key: renderKey });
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

  // After the SVG is in the DOM: measure cells, colour proposal notes, draw the selection.
  useLayoutEffect(() => {
    const host = sheetRef.current;
    if (!host || !rendered) return;
    host.innerHTML = rendered.result.svg;
    const svg = host.querySelector('svg');
    const margin = svg?.querySelector('g.page-margin');
    if (!svg || !margin) return;

    const measureEls = [...svg.querySelectorAll('g.measure')];
    cells.current = [];
    measureEls.forEach((m, mi) => {
      [...m.querySelectorAll(':scope > g.staff')].forEach((st, si) => {
        const bb = (st as SVGGraphicsElement).getBBox();
        const staff = rendered.frame.staves[si];
        if (staff) cells.current.push({ measure: rendered.frame.fromMeasure + mi, staffIndex: si, staff, x: bb.x, y: bb.y - 120, w: bb.width, h: bb.height + 240 });
      });
    });

    for (const p of model.proposals.visible) {
      for (const id of [...p.diff.changed, ...p.diff.added]) host.querySelector(`[id="${CSS.escape(id)}"]`)?.classList.add(`prop-${p.slot}`);
    }

    const inSel = cells.current.filter(
      (c) => c.measure >= sel.fromMeasure && c.measure <= sel.toMeasure && sel.staves.some((s) => s.part === c.staff.part && s.staff === c.staff.staff),
    );
    if (inSel.length > 0) {
      const x0 = Math.min(...inSel.map((c) => c.x));
      const x1 = Math.max(...inSel.map((c) => c.x + c.w));
      const y0 = Math.min(...inSel.map((c) => c.y));
      const y1 = Math.max(...inSel.map((c) => c.y + c.h));
      const ns = 'http://www.w3.org/2000/svg';
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('id', 'sel-layer');
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('class', 'sel-rect');
      Object.entries({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }).forEach(([k, v]) => r.setAttribute(k, String(v)));
      g.appendChild(r);
      margin.appendChild(g);
      if (wantScroll.current) {
        wantScroll.current = false;
        const sc = scoreRef.current;
        if (sc) {
          const a = r.getBoundingClientRect();
          const c = sc.getBoundingClientRect();
          sc.scrollTo({ left: Math.max(0, a.left - c.left + sc.scrollLeft - 60), top: Math.max(0, a.top - c.top + sc.scrollTop - 60) });
        }
      }
    }
  }, [rendered, sel, model.proposals.visible, model]);

  useEffect(() => {
    wantScroll.current = true;
  }, [sel, view]);

  function onClick(e: React.MouseEvent) {
    const svg = sheetRef.current?.querySelector('svg');
    const margin = svg?.querySelector('g.page-margin') as SVGGraphicsElement | null | undefined;
    if (!svg || !margin) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(margin.getScreenCTM()!.inverse());
    const hit = cells.current.find((c) => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h);
    if (!hit) return;
    if (e.shiftKey) {
      const order = rendered!.frame.staves;
      const idx = (s: StaffRef) => order.findIndex((o) => o.part === s.part && o.staff === s.staff);
      const all = [...sel.staves.map(idx), hit.staffIndex];
      const staves = order.slice(Math.min(...all), Math.max(...all) + 1);
      model.select({ staves, fromMeasure: Math.min(sel.fromMeasure, hit.measure), toMeasure: Math.max(sel.toMeasure, hit.measure) });
    } else {
      model.select({ staves: [hit.staff], fromMeasure: hit.measure, toMeasure: hit.measure });
    }
  }

  return (
    <div className="score" ref={scoreRef} data-testid="score">
      {error && <div className="render-error">Could not render: {error}</div>}
      {!rendered && !error && <div className="loading">Laying out the score…</div>}
      <div className="sheet" ref={sheetRef} onClick={onClick} data-view={view} />
    </div>
  );
}
