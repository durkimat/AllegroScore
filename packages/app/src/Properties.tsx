import { ARTICULATIONS, DYNAMICS, pitchToString, writtenPitch, locateEvent, parseVoiceKey } from '@allegroscore/core';
import type { Articulation, DurationBase } from '@allegroscore/core';
import type { AppModel } from './model';

const LENGTHS: [DurationBase, string][] = [['whole', 'Whole'], ['half', 'Half'], ['quarter', 'Quarter'], ['eighth', 'Eighth'], ['16th', '16th'], ['32nd', '32nd']];
const ART_NAMES: Record<Articulation, string> = { staccato: 'Staccato', accent: 'Accent', tenuto: 'Tenuto', marcato: 'Marcato', fermata: 'Fermata', breath: 'Breath after', caesura: 'Caesura after' };

/** What the selected note or bar is, and the settings that can be changed on it. */
export function Properties({ model }: { model: AppModel }) {
  const e = model.selectedEvent;
  const at = e && model.selectedEventId ? locateEvent(model.doc.score, model.selectedEventId) : undefined;
  if (!e || !at) {
    const sel = model.selection;
    return (
      <div className="properties" data-testid="properties">
        <h3>{sel.fromMeasure === sel.toMeasure ? `Bar ${sel.fromMeasure + 1}` : `Bars ${sel.fromMeasure + 1}–${sel.toMeasure + 1}`}</h3>
        <p className="muted">Click a note to see its settings here.</p>
        <button className="btn small" data-testid="prop-bar" onClick={() => model.openDialog('bar')}>Time, key, tempo, repeats…</button>
        <button className="btn small" onClick={() => model.openDialog('transpose')}>Transpose…</button>
      </div>
    );
  }
  const part = model.doc.score.parts.find((p) => p.id === parseVoiceKey(at.voice).part)!;
  const isNote = e.pitches.length > 0;
  return (
    <div className="properties" data-testid="properties">
      <h3>{isNote ? e.pitches.map((p) => pitchToString(writtenPitch(p, part))).join(' + ') : 'Rest'} <span className="muted">{part.name}, bar {at.measureIndex + 1}</span></h3>
      <label>Length
        <select data-testid="prop-length" value={e.duration.base} onChange={(ev) => model.setEntryDuration(ev.target.value as DurationBase)}>
          {LENGTHS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" data-testid="prop-dot" checked={e.duration.dots > 0} onChange={() => model.toggleDot()} /> Dotted</label>
      {isNote && <>
        <label>Dynamic from here
          <select data-testid="prop-dynamic" value={e.dynamic ?? ''} onChange={(ev) => { const v = ev.target.value; if (v) model.dynamic(v as (typeof DYNAMICS)[number]); else if (e.dynamic) model.dynamic(e.dynamic); }}>
            <option value="">none</option>
            {DYNAMICS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>Marks</legend>
          {ARTICULATIONS.map((a) => (
            <label key={a} className="check"><input type="checkbox" data-testid={`prop-${a}`} checked={e.articulations?.includes(a) ?? false} onChange={() => model.articulate(a)} /> {ART_NAMES[a]}</label>
          ))}
          <label className="check"><input type="checkbox" data-testid="prop-tie" checked={Boolean(e.tieToNext)} onChange={() => model.tie()} /> Tied to the next note</label>
          <label className="check"><input type="checkbox" data-testid="prop-gliss" checked={Boolean(e.gliss)} onChange={() => model.glissando()} /> Glissando to the next</label>
          <label className="check"><input type="checkbox" data-testid="prop-cue" checked={Boolean(e.cue)} onChange={() => model.cueNote()} /> Cue note</label>
        </fieldset>
        <label>Stem
          <select data-testid="prop-stem" value={e.stem ?? ''} onChange={(ev) => model.stem((ev.target.value || null) as 'up' | 'down' | null)}>
            <option value="">automatic</option><option value="up">up</option><option value="down">down</option>
          </select>
        </label>
        <label>Beam
          <select data-testid="prop-beam" value={e.beam ?? ''} onChange={(ev) => model.beam((ev.target.value || null) as 'break' | 'none' | null)}>
            <option value="">automatic</option><option value="break">start a new beam here</option><option value="none">no beam</option>
          </select>
        </label>
      </>}
      <button className="btn small" onClick={() => model.openDialog('text')} disabled={!isNote}>{e.text ? `Text: “${e.text}” (change)` : 'Add text above…'}</button>
      <button className="btn small" data-testid="prop-bar" onClick={() => model.openDialog('bar')}>This bar: time, key, tempo, repeats…</button>
    </div>
  );
}
