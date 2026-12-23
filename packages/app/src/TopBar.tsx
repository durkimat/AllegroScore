import { useEffect, useRef, useState } from 'react';
import type { AppModel } from './model';
import { usePopup } from './useKeys';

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

const SCOPES: { id: 'single' | 'selected' | 'all'; label: string; hint: string }[] = [
  { id: 'single', label: 'Single part', hint: 'Just the note you picked or changed' },
  { id: 'selected', label: 'Selected parts', hint: 'The note, with the parts you tick below' },
  { id: 'all', label: 'All parts', hint: 'Everything sounding with it (muted parts stay quiet)' },
];

/** One neat box for what plays when you pick or change a note: on/off, which parts, and how much louder the edited note is. */
function EditPlayback({ model }: { model: AppModel }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  usePopup(open, panel);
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
      <button className="tb" data-testid="audition-settings" aria-label={`Edit playback settings, ${summary}`} aria-haspopup="dialog" aria-expanded={open} title="Edit playback settings" onClick={() => setOpen(!open)}>
        <span className="muted"><span className="for">for </span>{summary}</span> ▾
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Edit playback" data-testid="audition-panel" ref={panel}>
          <h3>Edit playback</h3>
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

/** One row: the File menu, undo and redo, how the score is shown, the command search and Prof. Playback sits under the score (see `Transport`). */
export function TopBar({ model, onProf }: { model: AppModel; onProf: () => void }) {
  const { doc } = model;
  const [fileOpen, setFileOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileButton = useRef<HTMLButtonElement>(null);
  const items = useRef<HTMLDivElement>(null);
  usePopup(fileOpen, items);
  useEffect(() => {
    if (!fileOpen) return;
    const away = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) { model.noteOverlayClosed(); setFileOpen(false); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); model.noteOverlayClosed(); setFileOpen(false); } };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc, true); };
  }, [fileOpen, model]);
  const item = (id: string, icon: keyof typeof ICONS, label: string, onClick: () => void, title?: string, disabled = false) => (
    <button role="menuitem" data-testid={id} title={title} disabled={disabled} onClick={onClick}>{ICONS[icon]}<span>{label}</span></button>
  );
  const count = model.problemCount;

  return (
    <header className={model.topbarCompact ? 'compact' : ''}>
      <h1 className="logo">AllegroScore</h1>
      <div className="tb-group tb-menu full-only" ref={menuRef}>
        <button className={`tb${fileOpen ? ' on' : ''}`} data-testid="file-menu" aria-haspopup="menu" aria-expanded={fileOpen} ref={fileButton} onClick={() => setFileOpen(!fileOpen)}>File ▾</button>
        {fileOpen && (
          <div className="menu file-items" role="menu" data-testid="file-items" ref={items} onClickCapture={() => fileButton.current?.focus()} onClick={() => setFileOpen(false)}>
            {item('file-new', 'new', 'New…', () => model.openDialog('new'))}
            {item('file-open', 'open', 'Open…', () => fileInput.current?.click(), 'Open a MusicXML or MIDI file')}
            {item('file-open-source', 'source', 'Open as a source…', () => sourceInput.current?.click(), 'A locked score to arrange from, in a new tab')}
            {model.hasPreviousScore && item('file-previous', 'undo', 'Bring back the previous score', () => model.restorePreviousScore(), 'The one that was open before the last New or Open')}
            {item('file-save', 'save', 'Save the project', () => model.saveProject(), 'Keeps passages, style and the decision log', !model.exportPolicy.full)}
            {item('file-arrange', 'arrange', 'Arrange…', () => model.openDialog('arrange'), 'Write these bars for other instruments, as a new score')}
            <div className="menu-label">Export (plain music, for sharing)</div>
            {item('file-export', 'export', 'MusicXML', () => model.exportMusicXml(), 'No passages, style or AllegroScore IDs')}
            {item('file-save-mxl', 'export', 'MusicXML, compressed (.mxl)', () => model.exportMxl())}
            {item('file-midi', 'export', 'MIDI', () => model.exportMidiFile())}
            {item('file-audio', 'export', 'Audio (.wav)', () => void model.exportAudio(), 'The whole score as it sounds now, with your mixer settings')}
            {item('file-save-full-mxl', 'export', 'Full, compressed (.mxl)', () => model.exportFullMxl(), 'Keeps passages, style and the decision log', !model.exportPolicy.full)}
            <div className="menu-label">Score</div>
            {item('file-print', 'print', 'Print and parts…', () => model.openDialog('print'))}
            {item('file-setup', 'setup', 'Score setup…', () => model.openDialog('setup'), 'Title, parts, sounds, style')}
            {item('file-listening', 'listen', 'Listening test…', () => model.openDialog('listening'))}
            {model.account && (
              <>
                <div className="menu-label" data-testid="account-name">Signed in as {model.account.email}</div>
                {model.account.mayInvite && item('account-invite', 'setup', 'Invite people…', () => window.location.assign('/admin'))}
                {item('account-signout', 'open', 'Sign out', () => void model.signOut())}
              </>
            )}
          </div>
        )}
        <input ref={sourceInput} type="file" accept=".musicxml,.xml,.mxl,.mid,.midi" hidden data-testid="source-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void model.openFileAsSource(f); e.target.value = ''; }} />
        <input ref={fileInput} type="file" accept=".musicxml,.xml,.mxl,.mid,.midi" hidden data-testid="file-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void model.openFile(f); e.target.value = ''; }} />
      </div>
      <button className="title btn-link" title="Score setup" onClick={() => model.openDialog('setup')} data-testid="score-title">{doc.score.title}</button>
      <div className="tb-group full-only" role="group" aria-label="History">
        <button className="tb" disabled={!doc.canUndo} title={doc.undoLabel ? `Undo: ${doc.undoLabel}` : 'Undo'} aria-label="Undo" onClick={() => model.undo()} data-testid="undo">{ICONS.undo}</button>
        <button className="tb" disabled={!doc.canRedo} title={doc.redoLabel ? `Redo: ${doc.redoLabel}` : 'Redo'} aria-label="Redo" onClick={() => model.redo()} data-testid="redo">{ICONS.redo}</button>
      </div>
      <div className="tb-group full-only view-group" role="group" aria-label="View">
        <span className="seg" title="Show every part, or only the selected ones">
          <button className={model.view === 'full' ? 'on' : ''} onClick={() => model.setView('full')}>Full score</button>
          <button className={model.view === 'focus' ? 'on' : ''} onClick={() => model.setView('focus')}>Focus</button>
        </span>
        <button className="btn small" data-testid="page-view-open" title="See the score as printed pages" onClick={() => void model.openPageView()}>Pages</button>
        <span className="zoom">
          <button className="btn small" aria-label="Zoom out" data-testid="zoom-out" onClick={() => model.setZoom(model.zoom - 0.1)}>−</button>
          <span className="muted" data-testid="zoom-level">{Math.round(model.zoom * 100)}%</span>
          <button className="btn small" aria-label="Zoom in" data-testid="zoom-in" onClick={() => model.setZoom(model.zoom + 0.1)}>+</button>
        </span>
      </div>
      <span className="spacer" />
      <button className="search-box" data-testid="command-open" title="Find a command (Ctrl+K)" onClick={() => model.setCommandSearch(true)}>
        <span aria-hidden>⌕</span><span className="search-words">What do you want to do?</span><span className="search-short">Find</span><kbd>Ctrl+K</kbd>
      </button>
      <button className="tb" data-testid="help-open" title="How to get around, and what the words mean" onClick={() => model.openDialog('help')}><span className="lb-always">Help</span></button>
      <button className="tb" data-testid="settings-open" title="Settings" onClick={() => model.openSettings(model.settingsTab)}>{ICONS.setup}<span className="lb-always">Settings</span></button>
      <button className="prof-toggle" data-testid="prof-toggle" aria-pressed={model.profOpen} title="Show or hide Prof" onClick={onProf}>
        Prof{count > 0 && <span className="count" title={`${count} things to review`}>{count}</span>}
      </button>
      <button className="tb" data-testid="topbar-toggle" aria-pressed={model.topbarCompact} title={model.topbarCompact ? 'Show the full top bar' : 'Collapse the top bar to give the score more room'} onClick={() => model.setTopbarCompact(!model.topbarCompact)}>
        {model.topbarCompact ? ICONS.chevronDown : ICONS.chevronUp}<span className="lb-always">{model.topbarCompact ? 'Show bar' : 'Hide bar'}</span>
      </button>
    </header>
  );
}

/** Playback, in its own strip under the score: near where the eye is while listening, and never over the music. */
export function Transport({ model }: { model: AppModel }) {
  return (
    <div className="transport" role="group" aria-label="Playback" data-testid="transport">
      <button className="btn small primary play" data-testid="play" title="Play from the selected bar (Space)" aria-label={model.player.state === 'playing' ? 'Pause' : 'Play'} onClick={() => model.togglePlay()}>{model.player.state === 'playing' ? '⏸' : '▶'}</button>
      <button className="btn small" data-testid="stop" title="Stop" aria-label="Stop" disabled={model.player.state === 'stopped'} onClick={() => model.stopPlayback()}>■</button>
      <button className="btn small hide-phone" data-testid="play-selection" title="Play just the selected bars" onClick={() => void model.play('selection')}>▶ Selection</button>
      <button className={`btn small ${model.player.loop ? 'primary' : ''}`} data-testid="loop" aria-pressed={model.player.loop} title="Loop the selected bars" onClick={() => model.setLoop(!model.player.loop)}>↻ Loop</button>
      <button className={`btn small${model.loopEdit ? ' primary' : ''}`} data-testid="loop-edit" aria-pressed={Boolean(model.loopEdit)} title="Live loop: play the selected bars round and round and hear your edits as the music comes round (no tone when you change a note)" onClick={() => void model.toggleLoopEdit()}>
        Live loop{model.loopEdit ? ` · bar${model.loopEdit.toBar > model.loopEdit.fromBar ? 's' : ''} ${model.loopEdit.fromBar + 1}${model.loopEdit.toBar > model.loopEdit.fromBar ? `–${model.loopEdit.toBar + 1}` : ''}` : ''}
      </button>
      <button className={`btn small hide-phone${model.metronomeOn ? ' primary' : ''}`} data-testid="metronome" aria-pressed={model.metronomeOn} title="Metronome while playing (count-in is in the Mixer)" onClick={() => model.setMetronome(!model.metronomeOn)}>Metronome</button>
      <label className="speed hide-phone" title="Playback speed">
        <span className="muted">Speed</span>
        <select data-testid="tempo" aria-label="Playback speed" value={model.tempoScale} onChange={(e) => model.setTempoScale(Number(e.target.value))}>
          {[0.5, 0.75, 1, 1.25, 1.5].map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}
        </select>
      </label>
      <button className="btn small" data-testid="mixer-open" title="Mixer: volume and position of each part, room sound, metronome and count-in" onClick={() => model.openDialog('mixer')}>Mixer</button>
      <EditPlayback model={model} />
    </div>
  );
}
