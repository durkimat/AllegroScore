import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Dialogs } from './Dialogs';
import { Palette } from './Palette';
import { CommandSearch, ContextMenu } from './CommandMenus';
import { PageView } from './PageView';
import { Settings, Welcome } from './Settings';
import { PartMenu } from './PartMenu';
import { Tabs } from './Tabs';
import { ProfPanel } from './ProfPanel';
import { ScoreView } from './ScoreView';
import { TopBar, Transport } from './TopBar';
import { Splitter, usePaneWidths } from './Splitter';
import { PAPER_MM } from './model';
import { byKeyboard } from './useKeys';
import type { AppModel } from './model';

const ARROWS: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

/** Number keys for note lengths, as in other notation programs: 5 is a quarter. */
const LENGTH_KEYS: Record<string, 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd'> = { '2': '32nd', '3': '16th', '4': 'eighth', '5': 'quarter', '6': 'half', '7': 'whole' };

/** Whether a CSS media query matches, kept up to date. */
function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setMatches(m.matches);
    change();
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return matches;
}

export function App({ model }: { model: AppModel }) {
  useSyncExternalStore(model.subscribe, model.getVersion);
  const [sheetOpen, setSheetOpen] = useState(false);
  // A small screen puts Prof on a pull-up sheet; a tablet (touch, not too wide) puts the tools along the bottom.
  const compact = useMedia('(max-width: 900px)');
  const tablet = useMedia('(min-width: 901px) and (max-width: 1366px) and (pointer: coarse)');
  const systemDark = useMedia('(prefers-color-scheme: dark)');
  const dark = model.theme === 'dark' || (model.theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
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
      if (document.querySelector('[aria-modal="true"]')) return; // the dialog has the keyboard
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !model.dialog) {
        model.setCommandSearch(!model.commandSearchOpen);
        e.preventDefault();
        return;
      }
      if (model.dialog || model.commandSearchOpen || model.pageView || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      // Space and Tab press and leave a button that was reached with the keyboard.
      if (!mod && (e.key === ' ' || e.key === 'Tab') && byKeyboard(t) && t?.matches('button, a[href], summary')) return;
      if (mod && k === 'c') model.copy();
      else if (mod && k === 'x') model.cut();
      else if (mod && k === 'a') model.selectAll();
      else if (model.tool === 'select' && ARROWS[e.key]) {
        const dir = ARROWS[e.key]!;
        const vertical = dir === 'up' || dir === 'down';
        const sign = dir === 'up' || dir === 'right' ? 1 : -1;
        if (mod && e.shiftKey) { if (vertical) model.semitoneSelected(sign); else model.resizeSelected(sign > 0); } // Ctrl+Shift: chromatic pitch, length
        else if (mod) { if (vertical) model.stepSelected(sign, 1); else model.moveSelected(sign); } // Ctrl: pitch step, position
        else if (e.altKey) { if (vertical) model.stepSelected(sign, 7); else return; } // Alt: octave
        else if (e.shiftKey) model.extendSelection(dir); // Shift: grow the selection
        else model.moveFocus(dir); // plain arrows: move through notes and parts
      }
      else if (!mod && model.selectedEventId && e.key === 'Enter' && t?.tagName !== 'BUTTON') void model.audition(e.shiftKey ? 'all' : 'single');
      else if (!mod && model.selectedEventId && e.key === 'Tab') model.jumpBar(e.shiftKey ? -1 : 1);
      else if (!mod && e.key === 'Escape' && model.tool !== 'select') model.setTool('select');
      else if (!mod && model.selectedEventId && e.key === 'Escape') model.selectEvent(null);
      else if (!mod && e.key === 'Escape' && !model.deselected) model.clearSelection();
      else if (!mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n' && model.tool !== 'lyrics') model.setTool(model.tool === 'select' ? 'note' : 'select');
      else if (mod && k === 'v') model.paste();
      else if (mod && k === 'z' && !e.shiftKey) model.undo();
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) model.redo();
      // Typing notes: A to G (R or 0 for a rest), 2 to 7 for the length (5 is a quarter), "." for a dot.
      else if (!mod && !e.altKey && /^[a-g]$/.test(k) && (model.tool === 'note' || model.tool === 'rest' || model.selectedEventId)) model.typeNote(k.toUpperCase() as 'C', e.shiftKey ? 1 : 0);
      else if (!mod && !e.altKey && (k === 'r' || k === '0') && (model.tool === 'note' || model.tool === 'rest' || model.selectedEventId)) model.typeNote(null);
      else if (!mod && !e.altKey && LENGTH_KEYS[k] && model.tool !== 'lyrics') model.setEntryDuration(LENGTH_KEYS[k]!);
      else if (!mod && !e.altKey && k === '.' && model.tool !== 'lyrics') model.toggleDot();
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
    <div className={`app${tablet ? ' tablet' : ''}${model.profOpen ? '' : ' noprof'}`} data-sheet={sheetOpen ? 'open' : 'closed'}>
      <TopBar model={model} onProf={() => (compact ? setSheetOpen(!sheetOpen) : model.setProfOpen(!model.profOpen))} />
      <Tabs model={model} />
      <main ref={mainRef} style={{ '--palette-w': `${panes.palette}px`, '--prof-w': `${panes.prof}px` } as React.CSSProperties}>
        <Palette model={model} />
        <Splitter pane="palette" container={mainRef} widths={panes} onChange={setPanes} onAuto={fitPalette} />
        <Dialogs model={model} />
        <PartMenu model={model} />
        <ContextMenu model={model} />
        <CommandSearch model={model} />
        <PageView model={model} />
        {model.dialog === 'settings' && <Settings model={model} />}
        <Welcome model={model} />
        <div className="stage">
          <ScoreView model={model} />
          <Transport model={model} />
        </div>
        <Splitter pane="prof" container={mainRef} widths={panes} onChange={setPanes} />
        <div className={`prof-wrap ${sheetOpen ? 'open' : ''}`}>
          <ProfPanel model={model} onClose={() => setSheetOpen(false)} />
        </div>
        <button className="btn primary fab" onClick={() => setSheetOpen(true)}>Ask Prof</button>
        {model.markHint && !model.notice && <div className="toast tool-hint" role="status" data-testid="mark-hint">{model.markHint}</div>}
        {model.notice && <div key={model.noticeSeq} className="toast" role="status" data-testid="notice" style={{ animationDuration: `${Math.max(6, Math.round(model.notice.length / 12))}s` }}>{model.notice}</div>}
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
