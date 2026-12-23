import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ACTIONS, findActions } from './actions';
import type { Action } from './actions';
import type { AppModel } from './model';
import { useDialog } from './useDialog';
import { usePopup } from './useKeys';

/** Ctrl+K: type what you want to do. */
export function CommandSearch({ model }: { model: AppModel }) {
  return model.commandSearchOpen ? <Search model={model} /> : null;
}

function Search({ model }: { model: AppModel }) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const ref = useDialog(() => model.setCommandSearch(false));
  const found = findActions(query, Boolean(model.selectedEventId));
  const run = (a: Action | undefined) => {
    model.setCommandSearch(false);
    a?.run(model);
  };
  return (
    <div className="modal-backdrop" onClick={() => model.setCommandSearch(false)}>
      <div className="modal command-search" role="dialog" aria-modal="true" tabIndex={-1} ref={ref} aria-label="Find a command" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          data-testid="command-input"
          placeholder="What do you want to do?"
          aria-label="Find a command"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') model.setCommandSearch(false);
            else if (e.key === 'ArrowDown') setAt(Math.min(found.length - 1, at + 1));
            else if (e.key === 'ArrowUp') setAt(Math.max(0, at - 1));
            else if (e.key === 'Enter') run(found[at]);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        />
        <ul role="listbox" data-testid="command-list">
          {found.map((a, i) => (
            <li key={a.id} role="option" aria-selected={i === at}>
              <button className={i === at ? 'on' : ''} data-testid={`command-${a.id}`} onMouseEnter={() => setAt(i)} onClick={() => run(a)}>
                <span>{a.label}</span>{a.keys && <kbd>{a.keys}</kbd>}
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="muted">Nothing by that name.</li>}
        </ul>
        <p className="muted">Commands for a note appear when one is selected.</p>
      </div>
    </div>
  );
}

/** The right-click (or long-press) menu on the score. */
export function ContextMenu({ model }: { model: AppModel }) {
  const open = model.contextMenu;
  const ref = useRef<HTMLDivElement>(null);
  usePopup(open, ref);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) model.closeContextMenu(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); model.closeContextMenu(); } };
    // pointerdown, not mousedown: after a long press the browser sends a late mousedown that would close the menu as the finger lifts
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true); };
  }, [open, model]);
  // keep it on the screen
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !open) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(4, Math.min(open.x, window.innerWidth - r.width - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(open.y, window.innerHeight - r.height - 4))}px`;
  }, [open]);
  if (!open) return null;
  const items = ACTIONS.filter((a) => a.menu && (!a.note || model.selectedEventId));
  return (
    <div className="menu context-menu" ref={ref} role="menu" data-testid="context-menu" style={{ left: open.x, top: open.y }}>
      {items.map((a, i) => (
        <span key={a.id}>
          {i > 0 && items[i - 1]!.menu !== a.menu && <hr />}
          <button role="menuitem" data-testid={`menu-${a.id}`} onClick={() => { model.closeContextMenu(); a.run(model); }}>
            <span>{a.label}</span>{a.keys && <kbd>{a.keys}</kbd>}
          </button>
        </span>
      ))}
      <hr />
      <button role="menuitem" data-testid="menu-more" onClick={() => { model.closeContextMenu(); model.setCommandSearch(true); }}><span>Find a command…</span><kbd>Ctrl+K</kbd></button>
    </div>
  );
}
