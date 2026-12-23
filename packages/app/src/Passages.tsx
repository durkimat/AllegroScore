import { useEffect, useState } from 'react';
import { STYLES, resolvePassage, styleInfo } from '@allegroscore/core';
import type { Passage } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import type { AppModel } from './model';

const STATUS_TEXT = { open: 'Open', decided: 'Decided', revisit: 'To revisit' } as const;

function barsText(model: AppModel, p: Passage): string {
  const r = resolvePassage(model.doc.score, p);
  if (!r) return 'bars deleted';
  return r.fromMeasure === r.toMeasure ? `bar ${r.fromMeasure + 1}` : `bars ${r.fromMeasure + 1}–${r.toMeasure + 1}`;
}

/** Text boxes that save when you leave them, so typing is not an undo step per letter. */
function Field({ value, onSave, multiline, testId, placeholder }: { value: string; onSave: (v: string) => void; multiline?: boolean; testId: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v !== value) onSave(v); };
  return multiline
    ? <textarea data-testid={testId} value={v} rows={4} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} />
    : <input data-testid={testId} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

function PassageEditor({ model, p }: { model: AppModel; p: Passage }) {
  const [note, setNote] = useState('');
  const [tech, setTech] = useState('');
  const set = model.updatePassage.bind(model, p.id);
  if (model.summaryOpen) {
    return (
      <div className="passage" data-testid="passage-summary">
        <pre className="summary">{model.passageSummary(p.id)}</pre>
        <div className="row">
          <button className="btn small" data-testid="passage-edit" onClick={() => { model.summaryOpen = false; model.touch(); }}>Edit passage</button>
          <button className="btn small" onClick={() => void model.copyMarkdown(model.passageMarkdown(p.id))}>Copy as Markdown</button>
        </div>
      </div>
    );
  }
  return (
    <div className="passage" data-testid="passage-editor">
      <Field testId="passage-title" value={p.title} onSave={(title) => set({ title })} />
      <div className="row">
        <label>Style
          <select data-testid="passage-style" value={p.style ?? ''} onChange={(e) => set({ style: e.target.value || null })}>
            <option value="">Follow the score ({styleInfo(model.style)?.name ?? model.style})</option>
            {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Status
          <select data-testid="passage-status" value={p.status} onChange={(e) => set({ status: e.target.value as Passage['status'] })}>
            {Object.entries(STATUS_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      <div className="muted">Techniques for this passage (Prof always considers these)</div>
      <div className="chips">
        {p.techniques.map((t) => <button key={t} className="chip tech" title="Remove" onClick={() => set({ techniques: p.techniques.filter((x) => x !== t) })}>{t} ×</button>)}
        <select data-testid="passage-add-technique" value={tech} onChange={(e) => { if (e.target.value) set({ techniques: [...p.techniques, e.target.value] }); setTech(''); }}>
          <option value="">+ pin a technique…</option>
          {LIBRARY.filter((t) => !p.techniques.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <div className="muted">Notes (Markdown)</div>
      <Field multiline testId="passage-notes" value={p.notes} onSave={(notes) => set({ notes })} placeholder="What you want here, and why…" />
      <div className="muted">Decisions</div>
      <ol className="decisions" data-testid="passage-decisions">
        {p.decisions.map((d) => <li key={d.id} className={d.kind}><span className="muted">{d.at.slice(0, 16).replace('T', ' ')}</span> {d.summary}{d.reason ? <div className="muted">Why: {d.reason}</div> : null}
          {d.before || d.after ? <div><button className="btn small" data-testid="passage-compare" onClick={() => model.compareVersions(p.id, d.id)}>Compare versions</button></div> : null}</li>)}
        {p.decisions.length === 0 && <li className="muted">Nothing recorded yet. Accepting or rejecting one of Prof's options is recorded here.</li>}
      </ol>
      <div className="row">
        <input data-testid="passage-note-input" value={note} placeholder="Add a note to the log…" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { model.addNoteDecision(p.id, note); setNote(''); } }} />
        <button className="btn small" data-testid="passage-note-add" onClick={() => { model.addNoteDecision(p.id, note); setNote(''); }}>Add</button>
      </div>
      <div className="row">
        <button className="btn small" data-testid="passage-copy" onClick={() => void model.copyMarkdown(model.passageMarkdown(p.id))}>Copy as Markdown</button>
        <span className="spacer" />
        <button className="btn small" data-testid="passage-remove" title="Removes the marking and its log; the music is not touched" onClick={() => model.removePassage(p.id)}>Remove</button>
      </div>
    </div>
  );
}

export function PassageSection({ model }: { model: AppModel }) {
  const here = model.passageHere;
  const open = model.passages.find((p) => p.id === model.openPassageId) ?? here;
  return (
    <section className="passages" data-testid="passages">
      <div className="row">
        <b>Passages</b>
        <span className="spacer" />
        {here ? <span className="muted">This selection is a passage</span> : <button className="btn small" data-testid="passage-mark" onClick={() => model.markPassage()}>Mark selection as passage</button>}
        {model.passages.length > 0 && <button className={`btn small ${model.passageOverlay ? 'primary' : ''}`} data-testid="passage-overlay-toggle" aria-pressed={model.passageOverlay} title="Tint the passages on the score" onClick={() => model.setPassageOverlay(!model.passageOverlay)}>Show on score</button>}
        {model.passages.length > 0 && <button className="btn small" data-testid="journal-export" onClick={() => model.exportJournal()}>Export journal</button>}
      </div>
      {model.passages.length === 0 && <p className="muted">A passage is a stretch of bars you want to come back to. Mark one to keep notes on it, give it its own style, and see what you tried there.</p>}
      {model.passages.length > 0 && (
        <ul className="passage-list" data-testid="passage-list">
          {model.passages.map((p) => (
            <li key={p.id}>
              <button className={`btn-link ${open?.id === p.id ? 'on' : ''}`} onClick={() => { model.summaryOpen = false; model.goToPassage(p.id); }}>{p.title}</button>
              <span className="muted"> {barsText(model, p)} · {p.style ? styleInfo(p.style)?.name : 'score style'} · {STATUS_TEXT[p.status]}</span>
            </li>
          ))}
        </ul>
      )}
      {open && <PassageEditor key={open.id} model={model} p={open} />}
    </section>
  );
}
