import { useEffect, useState } from 'react';
import { sliceScore } from '@allegroscore/core';
import { Modal } from './Dialogs';
import type { AppModel, Version } from './model';

function barList(bars: number[]): string {
  return `${bars.length === 1 ? 'bar' : 'bars'} ${bars.join(', ')}`;
}

/** One version, engraved on its own with the bar numbers it has in the score. */
function VersionView({ model, v }: { model: AppModel; v: Version }) {
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (v.reason !== undefined) return;
    let stale = false;
    const bars = sliceScore(v.score, { fromMeasure: v.fromMeasure, toMeasure: v.toMeasure, parts: v.parts });
    model.renderer.renderLine(bars, v.fromMeasure + 1).then(
      (r) => { if (!stale) setSvg(r.svg); },
      (e: unknown) => { if (!stale) setFailed((e as Error).message); },
    );
    return () => { stale = true; };
    // the versions are rebuilt on every change to the app; only a change of music needs engraving again
  }, [model, v.reason === undefined ? JSON.stringify([v.fromMeasure, v.toMeasure, v.parts, v.differs, model.doc.revision]) : v.reason]);
  return (
    <section className="version" data-testid={`version-${v.key}`}>
      <div className="row">
        <b>{v.label}</b>
        {v.reason === undefined && v.key !== 'now' && <span className="muted" data-testid="version-differs">{v.differs.length === 0 ? 'Same as now' : `Differs from now in ${barList(v.differs)}`}</span>}
        <span className="spacer" />
        {v.reason === undefined && <button className="btn small" data-testid="version-play" onClick={() => void model.hearBars(v.score, v.fromMeasure, v.toMeasure)}>▶ Play</button>}
      </div>
      {v.reason !== undefined ? <p className="muted">This version cannot be shown. {v.reason}</p>
        : failed ? <p className="muted">This version could not be drawn: {failed}</p>
        : <div className="version-sheet" dangerouslySetInnerHTML={{ __html: svg }} />}
    </section>
  );
}

export function CompareDialog({ model }: { model: AppModel }) {
  const close = () => { model.player.stop(); model.openDialog(null); };
  const versions = model.versions();
  return (
    <Modal title="Compare versions" onClose={close} onOk={close} okLabel="Close">
      <div className="versions">
        {versions.map((v) => <VersionView key={v.key} model={model} v={v} />)}
        <p className="muted">Looking and listening here does not change your score.</p>
      </div>
    </Modal>
  );
}
