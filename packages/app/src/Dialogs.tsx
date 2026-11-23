import { useEffect, useState } from 'react';
import { INTERVALS, KEY_TONICS, staffKey, textToKey } from '@allegroscore/core';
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

export function Dialogs({ model }: { model: AppModel }) {
  if (model.dialog === 'transpose') return <TransposeDialog model={model} />;
  if (model.dialog === 'bar') return <BarDialog model={model} />;
  if (model.dialog === 'text') return <TextDialog model={model} />;
  return null;
}
