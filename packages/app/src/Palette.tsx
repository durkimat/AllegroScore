import type { DurationBase } from '@allegroscore/core';
import type { AppModel } from './model';

const SV = (inner: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: inner }} />
);
const ICON = {
  select: SV('<path d="M5 3l12 8-5 1.5L9 18z" fill="currentColor"/>'),
  note: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M14 17V4"/>'),
  rest: SV('<rect x="6" y="10" width="12" height="4" fill="currentColor"/>'),
  whole: SV('<ellipse cx="12" cy="12" rx="6.5" ry="4.2"/>'),
  half: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3"/><path d="M14 17V4"/>'),
  quarter: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M14 17V4"/>'),
  eighth: SV('<ellipse cx="9" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M13.5 17V4c0 4 5 4 5 9"/>'),
  '16th': SV('<ellipse cx="8" cy="18" rx="4" ry="2.7" fill="currentColor"/><path d="M12 18V4c0 3.5 5 3.5 5 8M12 9c0 3.5 5 3.5 5 8"/>'),
  '32nd': SV('<ellipse cx="7.5" cy="19" rx="3.6" ry="2.4" fill="currentColor"/><path d="M11 19V3c0 3 5 3 5 7M11 8c0 3 5 3 5 7M11 13c0 3 5 3 5 7"/>'),
};

const DURATIONS: DurationBase[] = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd'];

/** Note-entry palette: a vertical rail on desktop, a scrolling bar at the bottom on phones (see styles.css). */
export function Palette({ model }: { model: AppModel }) {
  const sel = model.selectedEvent;
  const hasNote = Boolean(sel && sel.pitches.length > 0);
  const btn = (key: string, label: string, on: boolean, onClick: () => void, content: React.ReactNode, disabled = false) => (
    <button key={key} className={on ? 'on' : ''} title={label} aria-label={label} aria-pressed={on} disabled={disabled} data-testid={`pal-${key}`} onClick={onClick}>
      {content}
    </button>
  );
  return (
    <nav className="palette" aria-label="Note entry">
      {btn('select', 'Select', model.tool === 'select', () => model.setTool('select'), ICON.select)}
      {btn('note', 'Enter notes', model.tool === 'note', () => model.setTool('note'), ICON.note)}
      {btn('rest', 'Enter rests', model.tool === 'rest', () => model.setTool('rest'), ICON.rest)}
      <hr />
      {DURATIONS.map((d) => btn(d, `${d} note`, model.entryDuration === d, () => model.setEntryDuration(d), ICON[d]))}
      {btn('dot', 'Dotted', model.entryDots === 1, () => model.toggleDot(), <span className="glyph">.</span>)}
      <hr />
      {btn('sharp', 'Sharp', model.entryAccidental === '#', () => model.setAccidental('#'), <span className="glyph">♯</span>)}
      {btn('flat', 'Flat', model.entryAccidental === 'b', () => model.setAccidental('b'), <span className="glyph">♭</span>)}
      {btn('natural', 'Natural', model.entryAccidental === 'n', () => model.setAccidental('n'), <span className="glyph">♮</span>)}
      <hr />
      {btn('up', 'Move up a step', false, () => model.stepSelected(1), <span className="glyph">▲</span>, !hasNote)}
      {btn('down', 'Move down a step', false, () => model.stepSelected(-1), <span className="glyph">▼</span>, !hasNote)}
      {btn('delete', 'Delete (becomes a rest)', false, () => model.deleteSelected(), <span className="glyph">⌫</span>, !sel)}
    </nav>
  );
}
