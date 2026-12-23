import { useEffect, useRef } from 'react';
import { PART_PRESETS, SOUNDS, SOUND_GROUPS, soundOf } from '@allegroscore/core';
import type { AppModel } from './model';
import { usePopup } from './useKeys';

/** The small panel that opens from a part's name on the score: instrument, volume, mute and solo for that part. */
export function PartMenu({ model }: { model: AppModel }) {
  const open = model.partMenu;
  const ref = useRef<HTMLDivElement>(null);
  usePopup(open, ref);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) model.closePartMenu(); };
    // Esc closes the popover and nothing else (capture phase, so the score's own Esc handling never sees it).
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); model.closePartMenu(); } };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc, true); };
  }, [open, model]);
  const part = open ? model.doc.score.parts.find((p) => p.id === open.partId) : undefined;
  if (!open || !part) return null;
  const volume = model.partVolume[part.id] ?? 1;
  const left = Math.max(8, Math.min(open.x, window.innerWidth - 300));
  const top = Math.max(8, Math.min(open.y, window.innerHeight - 260));
  return (
    <div className="popover part-menu" ref={ref} role="dialog" aria-label={`${part.name} sound`} data-testid="part-menu" style={{ left, top, right: 'auto' }}>
      <h3>{part.name}</h3>
      <label className="field">Instrument
        <select data-testid="part-menu-instrument" value={part.instrument ?? ''} disabled={model.doc.locked} onChange={(e) => e.target.value && model.setInstrument(part.id, e.target.value)}>
          {!part.instrument && <option value="">(not chosen)</option>}
          {PART_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
      </label>
      <label className="field">Sound
        <select data-testid="part-menu-sound" value={soundOf(part)} onChange={(e) => model.setSound(part.id, e.target.value)}>
          {SOUND_GROUPS.map((g) => <optgroup key={g} label={g}>{SOUNDS.filter((s) => s.group === g).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</optgroup>)}
        </select>
      </label>
      <label className="field" title="How hard this part may be. Anything harder is listed under Problems. 1 is the easiest.">Grade
        <select data-testid="part-menu-grade" value={part.grade ?? ''} disabled={model.doc.locked} onChange={(e) => model.setPartGrade(part.id, e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Not graded</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((g) => <option key={g} value={g}>Grade {g}</option>)}
        </select>
      </label>
      <label className="slider" title="How loud this part is when you play or hear edits">
        <span>Volume</span>
        <input type="range" min={0} max={150} step={5} data-testid="part-menu-volume" value={Math.round(volume * 100)} onChange={(e) => model.setPartVolume(part.id, Number(e.target.value) / 100)} />
        <span className="muted">{Math.round(volume * 100)}%</span>
      </label>
      <div className="row">
        <button className={`btn small${model.muted.has(part.id) ? ' primary' : ''}`} data-testid="part-menu-mute" aria-pressed={model.muted.has(part.id)} onClick={() => model.toggleMute(part.id)}>Mute</button>
        <button className={`btn small${model.soloed.has(part.id) ? ' primary' : ''}`} data-testid="part-menu-solo" aria-pressed={model.soloed.has(part.id)} onClick={() => model.toggleSolo(part.id)}>Solo</button>
      </div>
      <p className="muted">Click a part name on the score to open this. Tone (brightness) is not available yet.</p>
    </div>
  );
}
