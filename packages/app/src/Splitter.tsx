import { useCallback, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';

export interface PaneWidths {
  palette: number;
  prof: number;
}

export const PANE_LIMITS = { palette: [52, 320], prof: [280, 720] } as const;
export const DEFAULT_PANES: PaneWidths = { palette: 148, prof: 380 };
const KEY = 'allegroscore.panes.v1';

const clamp = (v: number, [lo, hi]: readonly [number, number]): number => Math.max(lo, Math.min(hi, Math.round(v)));

function load(): PaneWidths {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<PaneWidths>;
      return { palette: clamp(v.palette ?? DEFAULT_PANES.palette, PANE_LIMITS.palette), prof: clamp(v.prof ?? DEFAULT_PANES.prof, PANE_LIMITS.prof) };
    }
  } catch {
    // unreadable saved sizes: start from the defaults
  }
  return DEFAULT_PANES;
}

/** Pane widths, remembered in this browser. */
export function usePaneWidths(): [PaneWidths, (p: Partial<PaneWidths>, save?: boolean) => void] {
  const [widths, setWidths] = useState<PaneWidths>(load);
  const update = useCallback((p: Partial<PaneWidths>, save = true) => {
    setWidths((w) => {
      const next = { palette: clamp(p.palette ?? w.palette, PANE_LIMITS.palette), prof: clamp(p.prof ?? w.prof, PANE_LIMITS.prof) };
      if (save) {
        try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the size just is not remembered */ }
      }
      return next;
    });
  }, []);
  return [widths, update];
}

/** A draggable divider between two panes. `side` says which pane it resizes: the one on its left (`palette`) or on its right (`prof`). */
export function Splitter({ pane, container, widths, onChange, onAuto }: { pane: 'palette' | 'prof'; container: RefObject<HTMLElement | null>; widths: PaneWidths; onChange: (p: Partial<PaneWidths>, save?: boolean) => void; onAuto?: () => void }) {
  const fromPointer = (e: PointerEvent) => {
    const r = container.current!.getBoundingClientRect();
    return pane === 'palette' ? e.clientX - r.left : r.right - e.clientX;
  };
  const label = pane === 'palette' ? 'Resize the tools panel' : 'Resize the Prof panel';
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 48 : 16;
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    onChange({ [pane]: widths[pane] + (pane === 'palette' ? dir : -dir) * step });
  };
  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={widths[pane]}
      aria-valuemin={PANE_LIMITS[pane][0]}
      aria-valuemax={PANE_LIMITS[pane][1]}
      tabIndex={0}
      title={pane === 'palette' ? 'Drag to resize. Double-click to fit all the tools without scrolling.' : 'Drag to resize. Double-click to reset.'}
      data-testid={`split-${pane}`}
      onKeyDown={onKey}
      onDoubleClick={() => (onAuto ? onAuto() : onChange({ [pane]: DEFAULT_PANES[pane] }))}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange({ [pane]: fromPointer(e) }, false);
      }}
      onPointerUp={(e) => {
        e.currentTarget.releasePointerCapture(e.pointerId);
        onChange({ [pane]: fromPointer(e) });
      }}
    />
  );
}
