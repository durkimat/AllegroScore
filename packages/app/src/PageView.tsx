import { useEffect } from 'react';
import { PAPER_MM } from './model';
import type { AppModel, PrintSettings } from './model';

/** The score as pages, exactly as printing would lay it out. To edit, close it and work on the score. */
export function PageView({ model }: { model: AppModel }) {
  const view = model.pageView;
  useEffect(() => {
    if (!view) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); model.closePageView(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [view, model]);
  if (!view) return null;
  const s = view.settings;
  const [w, h] = PAPER_MM[s.paper];
  const [pw, ph] = s.landscape ? [h, w] : [w, h];
  const change = (patch: Partial<PrintSettings>) => void model.openPageView({ ...s, ...patch });
  return (
    <div className="page-view" role="dialog" aria-label="Page view" data-testid="page-view">
      <div className="page-bar">
        <b>Page view</b>
        <span className="muted" data-testid="page-count">{view.pages ? `${view.pages.length} page${view.pages.length === 1 ? '' : 's'}` : 'Laying out…'}</span>
        <label>Paper <select data-testid="page-paper" value={s.paper} onChange={(e) => change({ paper: e.target.value as PrintSettings['paper'] })}>{Object.keys(PAPER_MM).map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="check"><input type="checkbox" data-testid="page-landscape" checked={s.landscape} onChange={(e) => change({ landscape: e.target.checked })} /> Landscape</label>
        <label>Staff size <select data-testid="page-size" value={s.staffSize} onChange={(e) => change({ staffSize: Number(e.target.value) })}>{[...new Set([30, 40, 50, 60, 70, s.staffSize])].sort((a, b) => a - b).map((v) => <option key={v} value={v}>{v}%</option>)}</select></label>
        <span className="spacer" />
        <button className="btn small" onClick={() => { model.closePageView(); model.openDialog('print'); }}>Print…</button>
        <button className="btn small primary" data-testid="page-close" onClick={() => model.closePageView()}>Back to editing</button>
      </div>
      <div className="page-stack">
        {(view.pages ?? []).map((svg, i) => (
          <figure key={i} className="page-sheet" data-testid="page-sheet" style={{ aspectRatio: `${pw} / ${ph}` }}>
            <div className="page-body" style={{ inset: `${(s.margin / ph) * 100}% ${(s.margin / pw) * 100}%` }} dangerouslySetInnerHTML={{ __html: svg }} />
            <figcaption>{i + 1}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
