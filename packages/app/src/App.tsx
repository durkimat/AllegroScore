import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Dialogs } from './Dialogs';
import { Palette } from './Palette';
import { ProfPanel } from './ProfPanel';
import { ScoreView } from './ScoreView';
import { Splitter, usePaneWidths } from './Splitter';
import { PAPER_MM } from './model';
import type { AppModel } from './model';

export function App({ model }: { model: AppModel }) {
  useSyncExternalStore(model.subscribe, model.getVersion);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const [panes, setPanes] = usePaneWidths();
  /** Widens the tools panel until all its tools fit without a vertical scroll. */
  const fitPalette = () => {
    const main = mainRef.current;
    const pal = main?.querySelector<HTMLElement>('.palette');
    if (!main || !pal) return;
    let w = 148;
    for (; w < 320; w += 8) {
      main.style.setProperty('--palette-w', `${w}px`);
      if (pal.scrollHeight <= pal.clientHeight + 1) break;
    }
    setPanes({ palette: w });
  };
  const { doc } = model;

  // Keep work safe if the tab is closed or the phone switches apps.
  useEffect(() => {
    const flush = () => model.flushAutosave();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    return () => window.removeEventListener('pagehide', flush);
  }, [model]);

  // Keyboard shortcuts (not while typing in a field or with a dialog open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (model.dialog || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'c') model.copy();
      else if (mod && k === 'x') model.cut();
      else if (mod && k === 'a') model.selectAll();
      else if (mod && k === 'v') model.paste();
      else if (mod && k === 'z' && !e.shiftKey) model.undo();
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) model.redo();
      else if (e.key === ' ' && !mod) model.togglePlay();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && model.selectedEventId) model.deleteSelected();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [model]);

  return (
    <>
    <div className="app" data-sheet={sheetOpen ? 'open' : 'closed'}>
      <header>
        <span className="logo">AllegroScore</span>
        <div className="file-menu">
          <button className="btn small" data-testid="file-menu" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>File ▾</button>
          {menu && (
            <div className="menu" role="menu" onClick={() => setMenu(false)}>
              <button role="menuitem" data-testid="file-new" onClick={() => model.openDialog('new')}>New…</button>
              <button role="menuitem" data-testid="file-open" onClick={() => fileInput.current?.click()}>Open…</button>
              <div className="menu-label">Full (keeps passages, style, decision log)</div>
              <button role="menuitem" data-testid="file-save" disabled={!model.exportPolicy.full} title="Reopens exactly as it was" onClick={() => model.saveProject()}>Save project / export full MusicXML</button>
              <button role="menuitem" data-testid="file-save-full-mxl" disabled={!model.exportPolicy.full} onClick={() => model.exportFullMxl()}>Export full, compressed (.mxl)</button>
              <div className="menu-label">Standard (plain music only, for sharing)</div>
              <button role="menuitem" data-testid="file-export" title="No passages, style or AllegroScore IDs" onClick={() => model.exportMusicXml()}>Export standard MusicXML</button>
              <button role="menuitem" data-testid="file-save-mxl" onClick={() => model.exportMxl()}>Export standard, compressed (.mxl)</button>
              <button role="menuitem" data-testid="file-midi" onClick={() => model.exportMidiFile()}>Export MIDI</button>
              <button role="menuitem" data-testid="file-setup" onClick={() => model.openDialog('setup')}>Score setup…</button>
              <button role="menuitem" data-testid="file-listening" onClick={() => model.openDialog('listening')}>Listening test…</button>
              <button role="menuitem" data-testid="file-print" onClick={() => model.openDialog('print')}>Print and parts…</button>
            </div>
          )}
          <input ref={fileInput} type="file" accept=".musicxml,.xml,.mxl" hidden data-testid="file-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void model.openFile(f); e.target.value = ''; }} />
        </div>
        <button className="title btn-link" title="Score setup" onClick={() => model.openDialog('setup')} data-testid="score-title">{doc.score.title}</button>
        <span className="spacer" />
        <span className="zoom">
          <button className="btn small" aria-label="Zoom out" data-testid="zoom-out" onClick={() => model.setZoom(model.zoom - 0.1)}>−</button>
          <span className="muted" data-testid="zoom-level">{Math.round(model.zoom * 100)}%</span>
          <button className="btn small" aria-label="Zoom in" data-testid="zoom-in" onClick={() => model.setZoom(model.zoom + 0.1)}>+</button>
        </span>
        <span className="transport" role="group" aria-label="Playback">
          <button className="btn small primary" data-testid="play" title="Play from the selected bar (Space)" onClick={() => model.togglePlay()}>{model.player.state === 'playing' ? '⏸' : '▶'}</button>
          <button className="btn small" data-testid="stop" title="Stop" disabled={model.player.state === 'stopped'} onClick={() => model.stopPlayback()}>■</button>
          <button className="btn small hide-phone" data-testid="play-selection" title="Play just the selected bars" onClick={() => void model.play('selection')}>▶ Sel</button>
          <button className={`btn small ${model.player.loop ? 'primary' : ''}`} data-testid="loop" aria-pressed={model.player.loop} title="Loop the selected bars" onClick={() => model.setLoop(!model.player.loop)}>↻</button>
          <select className="hide-phone" data-testid="tempo" aria-label="Playback speed" value={model.tempoScale} onChange={(e) => model.setTempoScale(Number(e.target.value))}>
            {[0.5, 0.75, 1, 1.25, 1.5].map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}
          </select>
        </span>
        <button className="btn small" disabled={!doc.canUndo} title={doc.undoLabel} onClick={() => model.undo()} data-testid="undo"><span aria-hidden>↶</span><span className="label"> Undo</span></button>
        <button className="btn small" disabled={!doc.canRedo} title={doc.redoLabel} onClick={() => model.redo()} data-testid="redo"><span aria-hidden>↷</span><span className="label"> Redo</span></button>
        <span className="seg">
          <button className={model.view === 'full' ? 'on' : ''} onClick={() => model.setView('full')}>Full score</button>
          <button className={model.view === 'focus' ? 'on' : ''} onClick={() => model.setView('focus')}>Focus</button>
        </span>
      </header>
      <main ref={mainRef} style={{ '--palette-w': `${panes.palette}px`, '--prof-w': `${panes.prof}px` } as React.CSSProperties}>
        <Palette model={model} />
        <Splitter pane="palette" container={mainRef} widths={panes} onChange={setPanes} onAuto={fitPalette} />
        <Dialogs model={model} />
        <ScoreView model={model} />
        <Splitter pane="prof" container={mainRef} widths={panes} onChange={setPanes} />
        <div className={`prof-wrap ${sheetOpen ? 'open' : ''}`}>
          <ProfPanel model={model} onClose={() => setSheetOpen(false)} />
        </div>
        <button className="btn primary fab" onClick={() => setSheetOpen(true)}>Ask Prof</button>
        {model.notice && <div key={model.noticeSeq} className="toast" role="status" data-testid="notice">{model.notice}</div>}
      </main>
      <div className="status">
        <span>{doc.undoLabel ? `Last: ${doc.undoLabel}` : 'No changes yet'}</span>
        <span>{model.displayed === doc.score ? '' : 'Previewing a proposal'}</span>

      </div>
    </div>
    {model.printPages && <PrintRoot model={model} />}
    </>
  );
}

/** The pages to print: shown only by the browser's print layout (see the print rules in styles.css). */
function PrintRoot({ model }: { model: AppModel }) {
  const s = model.printSettings;
  const [w, h] = PAPER_MM[s.paper];
  const [pw, ph] = s.landscape ? [h, w] : [w, h];
  useEffect(() => {
    document.body.classList.add('printing');
    return () => document.body.classList.remove('printing');
  }, []);
  return (
    <div id="print-root" data-testid="print-root">
      <style>{`@page { size: ${s.paper} ${s.landscape ? 'landscape' : 'portrait'}; margin: ${s.margin}mm; }`}</style>
      {(model.printPages ?? []).map((svg, i, all) => (
        <div key={i} className="print-page" data-testid="print-page" style={{ width: `${pw - 2 * s.margin}mm`, height: `${ph - 2 * s.margin - 1}mm` }}>
          <div className="print-body" dangerouslySetInnerHTML={{ __html: svg }} />
          {s.pageNumbers && (
            <div className="print-foot" data-testid="print-foot">
              <span>{i > 0 ? model.printTitle : ''}</span>
              <span>{i + 1} / {all.length}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
