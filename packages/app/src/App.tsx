import { useEffect, useState, useSyncExternalStore } from 'react';
import { Dialogs } from './Dialogs';
import { Palette } from './Palette';
import { ProfPanel } from './ProfPanel';
import { ScoreView } from './ScoreView';
import type { AppModel } from './model';

export function App({ model }: { model: AppModel }) {
  useSyncExternalStore(model.subscribe, model.getVersion);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { doc } = model;

  // Keyboard shortcuts (not while typing in a field or with a dialog open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (model.dialog || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'c') model.copy();
      else if (mod && k === 'x') model.cut();
      else if (mod && k === 'v') model.paste();
      else if (mod && k === 'z' && !e.shiftKey) model.undo();
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) model.redo();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && model.selectedEventId) model.deleteSelected();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [model]);

  return (
    <div className="app" data-sheet={sheetOpen ? 'open' : 'closed'}>
      <header>
        <span className="logo">AllegroScore</span>
        <span className="title">{doc.score.title}</span>
        <span className="spacer" />
        <button className="btn small" disabled={!doc.canUndo} title={doc.undoLabel} onClick={() => model.undo()} data-testid="undo"><span aria-hidden>↶</span><span className="label"> Undo</span></button>
        <button className="btn small" disabled={!doc.canRedo} title={doc.redoLabel} onClick={() => model.redo()} data-testid="redo"><span aria-hidden>↷</span><span className="label"> Redo</span></button>
        <span className="seg">
          <button className={model.view === 'full' ? 'on' : ''} onClick={() => model.setView('full')}>Full score</button>
          <button className={model.view === 'focus' ? 'on' : ''} onClick={() => model.setView('focus')}>Focus</button>
        </span>
      </header>
      <main>
        <Palette model={model} />
        <Dialogs model={model} />
        <ScoreView model={model} />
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
  );
}
