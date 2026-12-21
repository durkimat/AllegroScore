import { useEffect, useRef, useState } from 'react';
import type { AppModel } from './model';

const I = (d: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden dangerouslySetInnerHTML={{ __html: d }} />;
const ICONS = {
  new: I('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>'),
  open: I('<path d="M3 7h6l2 2h10v10H3z"/>'),
  source: I('<path d="M3 7h6l2 2h10v10H3z"/><path d="M10 14h5M13 12l2 2-2 2"/>'),
  arrange: I('<path d="M4 6h9M4 12h16M4 18h12"/><path d="M16 4l4 2-4 2"/>'),
  save: I('<path d="M5 3h12l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>'),
  export: I('<path d="M12 3v12M7 8l5-5 5 5M4 15v6h16v-6"/>'),
  print: I('<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/>'),
  setup: I('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  hear: I('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>'),
  chevronUp: I('<path d="M6 15l6-6 6 6"/>'),
  chevronDown: I('<path d="M6 9l6 6 6-6"/>'),
  listen: I('<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="7" rx="1"/><rect x="17" y="14" width="4" height="7" rx="1"/>'),
  undo: I('<path d="M9 7L4 12l5 5M4 12h10a6 6 0 010 12"/>'),
  redo: I('<path d="M15 7l5 5-5 5M20 12H10a6 6 0 000 12"/>'),
};

function Tb({ id, icon, label, title, onClick, disabled, on }: { id: string; icon: keyof typeof ICONS; label: string; title?: string; onClick: () => void; disabled?: boolean; on?: boolean }) {
  return (
    <button className={`tb${on ? ' on' : ''}`} data-testid={id} title={title ?? label} aria-label={label} disabled={disabled} onClick={onClick}>
      {ICONS[icon]}
      <span className="lb">{label}</span>
    </button>
  );
}

const SCOPES: { id: 'single' | 'selected' | 'all'; label: string; hint: string }[] = [
  { id: 'single', label: 'Single part', hint: 'Just the note you picked or changed' },
  { id: 'selected', label: 'Selected parts', hint: 'The note, with the parts you tick below' },
  { id: 'all', label: 'All parts', hint: 'Everything sounding with it (muted parts stay quiet)' },
];

/** One neat box for what plays when you pick or change a note: on/off, which parts, and how much louder the edited note is. */
function EditPlayback({ model }: { model: AppModel }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) { model.noteOverlayClosed(); setOpen(false); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); model.noteOverlayClosed(); setOpen(false); } };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  const parts = model.doc.score.parts;
  const summary = !model.auditionOn ? 'off' : model.auditionScope === 'single' ? 'single part' : model.auditionScope === 'all' ? 'all parts' : `${model.auditionParts.length} parts`;
  return (
    <div className="tb-group tb-menu" role="group" aria-label="Edit playback" ref={ref}>
      <button className={`tb${model.auditionOn ? ' on' : ''}`} data-testid="audition-toggle" aria-pressed={model.auditionOn} title="Play a note when you pick or change it (Enter plays the note, Shift+Enter all parts)" onClick={() => model.setAudition(!model.auditionOn)}>
        {ICONS.hear}<span className="lb lb-wide">Hear edits</span>
      </button>
      <button className="tb" data-testid="audition-settings" aria-haspopup="dialog" aria-expanded={open} title="Edit playback settings" onClick={() => setOpen(!open)}>
        <span className="muted">{summary}</span> ▾
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Edit playback" data-testid="audition-panel">
          <h4>Edit playback</h4>
          <label className="check"><input type="checkbox" data-testid="audition-on" checked={model.auditionOn} onChange={(e) => model.setAudition(e.target.checked)} /> Play when I pick or change a note</label>
          <div className="pop-label">What plays</div>
          {SCOPES.map((o) => (
            <div key={o.id}>
              <label className="radio" title={o.hint}>
                <input type="radio" name="audition-scope" data-testid={`audition-${o.id}`} checked={model.auditionScope === o.id} onChange={() => model.setAuditionScope(o.id)} /> {o.label}
                <span className="muted"> {o.hint}</span>
              </label>
              {o.id === 'selected' && model.auditionScope === 'selected' && (
                <div className="part-list" data-testid="audition-part-list">
                  {parts.map((p) => (
                    <label key={p.id} className="check"><input type="checkbox" data-testid={`audition-part-${p.id}`} checked={model.auditionParts.includes(p.id)} onChange={() => model.toggleAuditionPart(p.id)} /> {p.name}</label>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div className="pop-label">Edited note volume</div>
          <label className="slider" title="How much louder the note you picked or changed is than the other parts">
            <input type="range" min={0} max={12} step={1} data-testid="audition-boost" value={model.auditionBoostDb} disabled={model.auditionScope === 'single'} onChange={(e) => model.setAuditionBoost(Number(e.target.value))} />
            <span className="muted">{model.auditionScope === 'single' ? 'only one part plays' : model.auditionBoostDb === 0 ? 'same as the others' : `+${model.auditionBoostDb} dB louder`}</span>
          </label>
          <p className="muted">Muted and solo parts apply to All parts. Enter plays the note on its own, Shift+Enter with the other parts.</p>
        </div>
      )}
    </div>
  );
}

/** The top bar: labelled buttons in groups (project, history, playback, view, tools), replacing the old File menu. */
export function TopBar({ model }: { model: AppModel }) {
  const { doc } = model;
  const [exportOpen, setExportOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!exportOpen) return;
    const away = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) { model.noteOverlayClosed(); setExportOpen(false); } };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [exportOpen]);

  return (
    <header className={model.topbarCompact ? 'compact' : ''}>
      <span className="logo">AllegroScore</span>
      <button className="title btn-link" title="Score setup" onClick={() => model.openDialog('setup')} data-testid="score-title">{doc.score.title}</button>
      <div className="tb-group full-only" role="group" aria-label="Project">
        <Tb id="file-new" icon="new" label="New" title="New score…" onClick={() => model.openDialog('new')} />
        <Tb id="file-open" icon="open" label="Open" title="Open a MusicXML or MIDI file…" onClick={() => fileInput.current?.click()} />
        <Tb id="file-open-source" icon="source" label="Source" title="Open a MusicXML or MIDI file as a locked source to arrange from, in a new tab" onClick={() => sourceInput.current?.click()} />
        <Tb id="file-arrange" icon="arrange" label="Arrange" title="Write these bars for other instruments, as a new score" onClick={() => model.openDialog('arrange')} />
        <Tb id="file-save" icon="save" label="Save" title="Save the project (keeps passages, style and the decision log)" disabled={!model.exportPolicy.full} onClick={() => model.saveProject()} />
        <div className="tb-menu" ref={menuRef}>
          <button className={`tb${exportOpen ? ' on' : ''}`} data-testid="export-menu" aria-haspopup="menu" aria-expanded={exportOpen} title="Export, share or print" onClick={() => setExportOpen(!exportOpen)}>
            {ICONS.export}<span className="lb">Export ▾</span>
          </button>
          {exportOpen && (
            <div className="menu" role="menu" onClick={() => setExportOpen(false)}>
              <div className="menu-label">Standard (plain music only, for sharing)</div>
              <button role="menuitem" data-testid="file-export" title="No passages, style or AllegroScore IDs" onClick={() => model.exportMusicXml()}>MusicXML</button>
              <button role="menuitem" data-testid="file-save-mxl" onClick={() => model.exportMxl()}>MusicXML, compressed (.mxl)</button>
              <button role="menuitem" data-testid="file-midi" onClick={() => model.exportMidiFile()}>MIDI</button>
              <button role="menuitem" data-testid="file-audio" title="The whole score as it sounds now, with your mixer settings" onClick={() => void model.exportAudio()}>Audio (.wav)</button>
              <div className="menu-label">Full (keeps passages, style, decision log)</div>
              <button role="menuitem" data-testid="file-save-full-mxl" disabled={!model.exportPolicy.full} onClick={() => model.exportFullMxl()}>Full, compressed (.mxl)</button>
            </div>
          )}
        </div>
        <Tb id="file-print" icon="print" label="Print" title="Print and parts…" onClick={() => model.openDialog('print')} />
        <Tb id="file-setup" icon="setup" label="Setup" title="Score setup: title, parts, sounds, style…" onClick={() => model.openDialog('setup')} />
        <input ref={sourceInput} type="file" accept=".musicxml,.xml,.mxl,.mid,.midi" hidden data-testid="source-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void model.openFileAsSource(f); e.target.value = ''; }} />
        <input ref={fileInput} type="file" accept=".musicxml,.xml,.mxl,.mid,.midi" hidden data-testid="file-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void model.openFile(f); e.target.value = ''; }} />
      </div>
      <div className="tb-group full-only" role="group" aria-label="History">
        <button className="tb" disabled={!doc.canUndo} title={doc.undoLabel ? `Undo: ${doc.undoLabel}` : 'Undo'} onClick={() => model.undo()} data-testid="undo">{ICONS.undo}<span className="lb lb-wide">Undo</span></button>
        <button className="tb" disabled={!doc.canRedo} title={doc.redoLabel ? `Redo: ${doc.redoLabel}` : 'Redo'} onClick={() => model.redo()} data-testid="redo">{ICONS.redo}<span className="lb lb-wide">Redo</span></button>
      </div>
      <span className="spacer" />
      <div className="tb-group transport" role="group" aria-label="Playback">
        <button className="btn small primary" data-testid="play" title="Play from the selected bar (Space)" onClick={() => model.togglePlay()}>{model.player.state === 'playing' ? '⏸' : '▶'}</button>
        <button className="btn small" data-testid="stop" title="Stop" disabled={model.player.state === 'stopped'} onClick={() => model.stopPlayback()}>■</button>
        <button className="btn small hide-phone" data-testid="play-selection" title="Play just the selected bars" onClick={() => void model.play('selection')}>▶ Sel</button>
        <button className={`btn small ${model.player.loop ? 'primary' : ''}`} data-testid="loop" aria-pressed={model.player.loop} title="Loop the selected bars" onClick={() => model.setLoop(!model.player.loop)}>↻</button>
        <button className={`btn small hide-phone${model.metronomeOn ? ' primary' : ''}`} data-testid="metronome" aria-pressed={model.metronomeOn} title="Metronome while playing (count-in is in the Mixer)" onClick={() => model.setMetronome(!model.metronomeOn)}>Click</button>
        <button className="btn small" data-testid="mixer-open" title="Mixer: volume and position of each part, room sound, metronome and count-in" onClick={() => model.openDialog('mixer')}>Mixer</button>
        <label className="speed hide-phone" title="Playback speed">
          <span className="muted">Speed</span>
          <select data-testid="tempo" aria-label="Playback speed" value={model.tempoScale} onChange={(e) => model.setTempoScale(Number(e.target.value))}>
            {[0.5, 0.75, 1, 1.25, 1.5].map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}
          </select>
        </label>
        <button className={`btn small${model.loopEdit ? ' primary' : ''}`} data-testid="loop-edit" aria-pressed={Boolean(model.loopEdit)} title="Live loop: play the selected bars round and round and hear your edits as the music comes round (no tone when you change a note)" onClick={() => void model.toggleLoopEdit()}>
          ↻ Live loop{model.loopEdit ? ` · bar${model.loopEdit.toBar > model.loopEdit.fromBar ? 's' : ''} ${model.loopEdit.fromBar + 1}${model.loopEdit.toBar > model.loopEdit.fromBar ? `–${model.loopEdit.toBar + 1}` : ''}` : ''}
        </button>
      </div>
      <div className="tb-group full-only" role="group" aria-label="View">
        <span className="zoom">
          <button className="btn small" aria-label="Zoom out" data-testid="zoom-out" onClick={() => model.setZoom(model.zoom - 0.1)}>−</button>
          <span className="muted" data-testid="zoom-level">{Math.round(model.zoom * 100)}%</span>
          <button className="btn small" aria-label="Zoom in" data-testid="zoom-in" onClick={() => model.setZoom(model.zoom + 0.1)}>+</button>
        </span>
        <span className="seg" title="Show every part, or only the selected ones">
          <button className={model.view === 'full' ? 'on' : ''} onClick={() => model.setView('full')}>Full score</button>
          <button className={model.view === 'focus' ? 'on' : ''} onClick={() => model.setView('focus')}>Focus</button>
        </span>
      </div>
      <EditPlayback model={model} />
      <div className="tb-group full-only" role="group" aria-label="Tools">
        <Tb id="file-listening" icon="listen" label="Listening test" title="Quick listening test" onClick={() => model.openDialog('listening')} />
      </div>
      <button className="tb" data-testid="topbar-toggle" aria-pressed={model.topbarCompact} title={model.topbarCompact ? 'Show the full top bar' : 'Collapse the top bar to give the score more room'} onClick={() => model.setTopbarCompact(!model.topbarCompact)}>
        {model.topbarCompact ? ICONS.chevronDown : ICONS.chevronUp}
      </button>
    </header>
  );
}
