import { useEffect, useState } from 'react';
import { INTERVALS, KEY_TONICS, PART_PRESETS, SCORE_TEMPLATES, SOUNDS, soundOf, staffKey, textToKey } from '@allegroscore/core';
import type { ClefSign, IntervalName, MeasurePatch } from '@allegroscore/core';
import type { AppModel } from './model';

function Modal({ title, onClose, children, onOk, okLabel = 'Apply' }: { title: string; onClose: () => void; children: React.ReactNode; onOk: () => void; okLabel?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" data-testid="dialog-ok" onClick={onOk}>{okLabel}</button>
        </div>
      </div>
    </div>
  );
}

function TransposeDialog({ model }: { model: AppModel }) {
  const [name, setName] = useState<IntervalName>('major 2nd');
  const [dir, setDir] = useState<1 | -1>(1);
  const [scope, setScope] = useState<'selection' | 'score'>('selection');
  const [keys, setKeys] = useState(true);
  const close = () => model.openDialog(null);
  return (
    <Modal title="Transpose" onClose={close} onOk={() => { close(); model.transpose(name, dir, scope, keys); }}>
      <label>Interval
        <select data-testid="tr-interval" value={name} onChange={(e) => setName(e.target.value as IntervalName)}>
          {(Object.keys(INTERVALS) as IntervalName[]).map((n) => <option key={n}>{n}</option>)}
        </select>
      </label>
      <div className="row">
        <label><input type="radio" name="dir" checked={dir === 1} onChange={() => setDir(1)} /> Up</label>
        <label><input type="radio" name="dir" checked={dir === -1} onChange={() => setDir(-1)} data-testid="tr-down" /> Down</label>
      </div>
      <div className="row">
        <label><input type="radio" name="scope" checked={scope === 'selection'} onChange={() => setScope('selection')} /> Selected bars</label>
        <label><input type="radio" name="scope" checked={scope === 'score'} onChange={() => setScope('score')} data-testid="tr-score" /> Whole score</label>
      </div>
      {scope === 'score' && <label><input type="checkbox" checked={keys} onChange={(e) => setKeys(e.target.checked)} /> Change key signatures too</label>}
    </Modal>
  );
}

const CLEFS: ClefSign[] = ['treble', 'bass', 'alto', 'tenor', 'treble8vb', 'treble8va'];

function BarDialog({ model }: { model: AppModel }) {
  const info = model.barInfo();
  const m = model.doc.score.measures[info.measureIndex]!;
  const [beats, setBeats] = useState(info.time.beats);
  const [beatType, setBeatType] = useState(info.time.beatType);
  const [mode, setMode] = useState<'major' | 'minor'>(info.key.mode);
  const [tonic, setTonic] = useState(KEY_TONICS[info.key.mode][info.key.fifths + 7]!);
  const [clef, setClef] = useState<ClefSign>(info.clef);
  const [lengthBeats, setLengthBeats] = useState(m.length !== undefined ? String(m.length / 960) : '');
  const [rehearsal, setRehearsal] = useState(m.rehearsal ?? '');
  const [bpm, setBpm] = useState(m.tempo ? String(m.tempo.bpm) : '');
  const [tempoText, setTempoText] = useState(m.tempo?.text ?? '');
  const [repeatStart, setRepeatStart] = useState(Boolean(m.repeatStart));
  const [repeatEnd, setRepeatEnd] = useState(Boolean(m.repeatEnd));
  const [barline, setBarline] = useState<'' | 'double' | 'final'>(m.barline ?? '');
  const [endNum, setEndNum] = useState(m.ending?.numbers ?? '');
  const [endRole, setEndRole] = useState<'start' | 'stop' | 'both'>(m.ending?.role ?? 'both');
  const close = () => model.openDialog(null);

  const apply = () => {
    const key = textToKey(tonic, mode);
    const patch: MeasurePatch = {};
    const first = info.measureIndex === 0;
    patch.time = first || beats !== info.prevTime!.beats || beatType !== info.prevTime!.beatType ? { beats, beatType } : null;
    patch.key = key && (first || key.fifths !== info.prevKey!.fifths || key.mode !== info.prevKey!.mode) ? key : null;
    patch.clefs = { [staffKey(info.staff.part, info.staff.staff)]: first || clef !== info.prevClef ? clef : null };
    patch.rehearsal = rehearsal.trim() || null;
    const lb = Number(lengthBeats);
    patch.length = lengthBeats.trim() && lb > 0 && Math.round(lb * 960) % 120 === 0 ? Math.round(lb * 960) : null;
    const n = Number(bpm);
    patch.tempo = bpm.trim() && n > 0 ? { bpm: n, beatUnit: 'quarter', ...(tempoText.trim() ? { text: tempoText.trim() } : {}) } : null;
    patch.repeatStart = repeatStart;
    patch.repeatEnd = repeatEnd;
    patch.barline = barline || null;
    patch.ending = endNum.trim() ? { numbers: endNum.trim(), role: endRole } : null;
    close();
    model.setBarProps(patch);
  };

  return (
    <Modal title={`Bar ${info.measureIndex + 1}`} onClose={close} onOk={apply}>
      <div className="row">
        <label>Time <input data-testid="bar-beats" type="number" min={1} max={32} value={beats} onChange={(e) => setBeats(Number(e.target.value))} />
          / <select value={beatType} onChange={(e) => setBeatType(Number(e.target.value))}>{[2, 4, 8, 16].map((b) => <option key={b}>{b}</option>)}</select></label>
      </div>
      <div className="row">
        <label>Key <select data-testid="bar-tonic" value={tonic} onChange={(e) => setTonic(e.target.value)}>{KEY_TONICS[mode].map((t) => <option key={t}>{t}</option>)}</select></label>
        <select data-testid="bar-mode" value={mode} onChange={(e) => { const mm = e.target.value as 'major' | 'minor'; setMode(mm); setTonic(KEY_TONICS[mm][info.key.fifths + 7]!); }}><option>major</option><option>minor</option></select>
      </div>
      <label>Bar length <input data-testid="bar-length" className="narrow" inputMode="decimal" placeholder="full" value={lengthBeats} onChange={(e) => setLengthBeats(e.target.value)} /> quarter-note beats (for a pick-up bar)</label>
      <label>Clef (selected staff) <select data-testid="bar-clef" value={clef} onChange={(e) => setClef(e.target.value as ClefSign)}>{CLEFS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <div className="row">
        <label>Tempo <input data-testid="bar-bpm" className="narrow" inputMode="numeric" placeholder="bpm" value={bpm} onChange={(e) => setBpm(e.target.value)} /></label>
        <input className="wide" placeholder="word, e.g. Allegro" value={tempoText} onChange={(e) => setTempoText(e.target.value)} />
      </div>
      <label>Rehearsal mark <input data-testid="bar-rehearsal" className="narrow" value={rehearsal} onChange={(e) => setRehearsal(e.target.value)} /></label>
      <div className="row">
        <label><input data-testid="bar-repeat-start" type="checkbox" checked={repeatStart} onChange={(e) => setRepeatStart(e.target.checked)} /> Repeat starts here</label>
        <label><input data-testid="bar-repeat-end" type="checkbox" checked={repeatEnd} onChange={(e) => setRepeatEnd(e.target.checked)} /> Repeat ends here</label>
      </div>
      <label>Barline after <select value={barline} onChange={(e) => setBarline(e.target.value as '' | 'double' | 'final')}><option value="">normal</option><option value="double">double</option><option value="final">final</option></select></label>
      <div className="row">
        <label>Ending <input data-testid="bar-ending" className="narrow" placeholder="1 or 1,2" value={endNum} onChange={(e) => setEndNum(e.target.value)} /></label>
        <select value={endRole} onChange={(e) => setEndRole(e.target.value as 'start' | 'stop' | 'both')}><option value="both">this bar only</option><option value="start">starts here</option><option value="stop">ends here</option></select>
      </div>
      <p className="muted">Applies to the first selected bar. Values the same as the previous bar are not repeated.</p>
    </Modal>
  );
}

function TextDialog({ model }: { model: AppModel }) {
  const [text, setText] = useState(model.selectedEvent?.text ?? '');
  const close = () => model.openDialog(null);
  const ok = () => { close(); model.setNoteText(text); };
  return (
    <Modal title="Text above the note" onClose={close} onOk={ok}>
      <input data-testid="text-input" autoFocus className="wide" value={text} placeholder="dolce, rit., a tempo…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} />
      <p className="muted">Leave empty to remove the text.</p>
    </Modal>
  );
}

function NewDialog({ model }: { model: AppModel }) {
  const [template, setTemplate] = useState('satb');
  const [title, setTitle] = useState('Untitled');
  const [bars, setBars] = useState(16);
  const [beats, setBeats] = useState(4);
  const [beatType, setBeatType] = useState(4);
  const [mode, setMode] = useState<'major' | 'minor'>('major');
  const [tonic, setTonic] = useState('C');
  const [bpm, setBpm] = useState('');
  const close = () => model.openDialog(null);
  const ok = () => {
    const key = textToKey(tonic, mode) ?? { fifths: 0, mode };
    const n = Number(bpm);
    close();
    model.newScore(template, { title: title.trim() || 'Untitled', bars: Math.max(1, Math.min(400, bars)), time: { beats, beatType }, key, ...(n > 0 ? { tempoBpm: n } : {}) });
  };
  return (
    <Modal title="New score" onClose={close} onOk={ok} okLabel="Create">
      <label>Title <input data-testid="new-title" className="wide" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Instruments
        <select data-testid="new-template" value={template} onChange={(e) => setTemplate(e.target.value)}>{SCORE_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</select>
      </label>
      <div className="row">
        <label>Bars <input data-testid="new-bars" type="number" min={1} max={400} value={bars} onChange={(e) => setBars(Number(e.target.value))} /></label>
        <label>Time <input type="number" min={1} max={32} value={beats} onChange={(e) => setBeats(Number(e.target.value))} /> / <select value={beatType} onChange={(e) => setBeatType(Number(e.target.value))}>{[2, 4, 8, 16].map((b) => <option key={b}>{b}</option>)}</select></label>
      </div>
      <div className="row">
        <label>Key <select data-testid="new-tonic" value={tonic} onChange={(e) => setTonic(e.target.value)}>{KEY_TONICS[mode].map((t) => <option key={t}>{t}</option>)}</select></label>
        <select value={mode} onChange={(e) => { setMode(e.target.value as 'major' | 'minor'); setTonic(e.target.value === 'major' ? 'C' : 'A'); }}><option>major</option><option>minor</option></select>
        <label>Tempo <input className="narrow" inputMode="numeric" placeholder="bpm" value={bpm} onChange={(e) => setBpm(e.target.value)} /></label>
      </div>
      <p className="muted">Your current score is kept as a backup for this browser until you create or open another.</p>
    </Modal>
  );
}

function SetupDialog({ model }: { model: AppModel }) {
  const score = model.doc.score;
  const [title, setTitle] = useState(score.title);
  const [add, setAdd] = useState('soprano');
  const close = () => model.openDialog(null);
  return (
    <Modal title="Score setup" onClose={close} onOk={() => { if (title !== score.title) model.setTitle(title); close(); }} okLabel="Done">
      <label>Title <input data-testid="setup-title" className="wide" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="parts-list">
        {score.parts.map((p) => (
          <div className="row" key={p.id}>
            <input data-testid={`part-name-${p.id}`} className="wide" defaultValue={p.name} aria-label={`Name of ${p.name}`} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && model.renameInstrument(p.id, e.target.value)} />
            <select data-testid={`part-sound-${p.id}`} aria-label={`Sound of ${p.name}`} value={soundOf(p)} onChange={(e) => model.setSound(p.id, e.target.value)}>
              {SOUNDS.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </select>
            <button className={`btn small ${model.muted.has(p.id) ? 'primary' : ''}`} data-testid={`part-mute-${p.id}`} aria-pressed={model.muted.has(p.id)} title="Mute" onClick={() => model.toggleMute(p.id)}>M</button>
            <button className={`btn small ${model.soloed.has(p.id) ? 'primary' : ''}`} data-testid={`part-solo-${p.id}`} aria-pressed={model.soloed.has(p.id)} title="Solo" onClick={() => model.toggleSolo(p.id)}>S</button>
            <button className="btn small" data-testid={`part-remove-${p.id}`} disabled={score.parts.length === 1} onClick={() => model.removeInstrument(p.id)}>Remove</button>
          </div>
        ))}
      </div>
      <div className="row">
        <select data-testid="setup-add-select" value={add} onChange={(e) => setAdd(e.target.value)}>{PART_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
        <button className="btn" data-testid="setup-add" onClick={() => model.addInstrument(add)}>Add instrument</button>
      </div>
    </Modal>
  );
}

function ImportDialog({ model }: { model: AppModel }) {
  const r = model.importReport;
  const close = () => model.openDialog(null);
  return (
    <Modal title={`Opened ${r?.file ?? 'file'}`} onClose={close} onOk={close} okLabel="OK">
      <p>Some things in this file are not supported yet and were left out:</p>
      <ul className="warnings" data-testid="import-warnings">
        {(r?.warnings ?? []).map((w, i) => <li key={i}>{w.message}{w.part ? ` (${w.part}${w.measure ? `, bar ${w.measure}` : ''})` : ''}</li>)}
      </ul>
    </Modal>
  );
}

export function Dialogs({ model }: { model: AppModel }) {
  if (model.dialog === 'new') return <NewDialog model={model} />;
  if (model.dialog === 'setup') return <SetupDialog model={model} />;
  if (model.dialog === 'import') return <ImportDialog model={model} />;
  if (model.dialog === 'transpose') return <TransposeDialog model={model} />;
  if (model.dialog === 'bar') return <BarDialog model={model} />;
  if (model.dialog === 'text') return <TextDialog model={model} />;
  return null;
}
