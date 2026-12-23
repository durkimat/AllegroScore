import { useState } from 'react';
import type { Articulation, Dynamic, DurationBase, Ornament } from '@allegroscore/core';
import type { AppModel, Tool } from './model';

const SV = (inner: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: inner }} />
);
const ICON = {
  fermata: SV('<path d="M4 16a8 8 0 0 1 16 0"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/>'),
  select: SV('<path d="M5 3l12 8-5 1.5L9 18z" fill="currentColor"/>'),
  note: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M14 17V4"/>'),
  rest: SV('<rect x="6" y="10" width="12" height="4" fill="currentColor"/>'),
  whole: SV('<ellipse cx="12" cy="12" rx="6.5" ry="4.2"/>'),
  half: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3"/><path d="M14 17V4"/>'),
  quarter: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M14 17V4"/>'),
  eighth: SV('<ellipse cx="9" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M13.5 17V4c0 4 5 4 5 9"/>'),
  '16th': SV('<ellipse cx="8" cy="18" rx="4" ry="2.7" fill="currentColor"/><path d="M12 18V4c0 3.5 5 3.5 5 8M12 9c0 3.5 5 3.5 5 8"/>'),
  '32nd': SV('<ellipse cx="7.5" cy="19" rx="3.6" ry="2.4" fill="currentColor"/><path d="M11 19V3c0 3 5 3 5 7M11 8c0 3 5 3 5 7M11 13c0 3 5 3 5 7"/>'),
  tie: SV('<path d="M3 9c3 9 15 9 18 0"/>'),
  slur: SV('<path d="M3 16C8 4 16 4 21 16"/>'),
  chord: SV('<ellipse cx="8" cy="18" rx="3.6" ry="2.4" fill="currentColor"/><ellipse cx="8" cy="11" rx="3.6" ry="2.4" fill="currentColor"/><path d="M11.6 18V4"/>'),
  lyrics: <span className="glyph small">Aa</span>,
  keys: SV('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M9 5v14M15 5v14"/><path d="M9 5v8M15 5v8" stroke-width="4"/>'),
};

const DURATIONS: DurationBase[] = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd'];
const ORNAMENT_BUTTONS: [Ornament, string, string][] = [['trill', 'tr', 'Trill'], ['mordent', 'mrd', 'Mordent'], ['inverted-mordent', 'imr', 'Inverted mordent'], ['turn', '∞', 'Turn'], ['arpeggio', '⌇', 'Arpeggio (rolled chord)'], ['tremolo1', '/', 'Tremolo, 1 slash'], ['tremolo2', '//', 'Tremolo, 2 slashes'], ['tremolo3', '///', 'Tremolo, 3 slashes']];
const DYNAMICS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
const ARTICULATION_BUTTONS: [Articulation, string, string][] = [
  ['staccato', '·', 'Staccato'], ['accent', '>', 'Accent'], ['tenuto', '–', 'Tenuto'], ['marcato', '^', 'Marcato'], ['fermata', '', 'Fermata'], ['breath', '’', 'Breath mark (after this note)'], ['caesura', '//', 'Caesura (a break after this note)'],
];

/** The tools listed by name (when the panel is wide enough), and the keys that do the same. */
const NAMED = new Set(['select', 'note', 'rest', 'lyrics', 'midi-input', 'whole', 'half', 'quarter', 'eighth', '16th', '32nd', 'dot', 'sharp', 'flat', 'natural']);
const SHORT: Record<string, string> = { select: 'Select', note: 'Notes', rest: 'Rests', lyrics: 'Lyrics', 'midi-input': 'MIDI keyboard', whole: 'Whole', half: 'Half', quarter: 'Quarter', eighth: 'Eighth', '16th': '16th', '32nd': '32nd', dot: 'Dot', sharp: 'Sharp', flat: 'Flat', natural: 'Natural' };
const KEYS: Record<string, string> = { select: 'Esc', note: 'N', whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3', '32nd': '2', dot: '.' };

/** Note-entry palette: a vertical rail on desktop, a scrolling bar at the bottom on phones (see styles.css). */
export function Palette({ model }: { model: AppModel }) {
  const [tab, setTab] = useState<'notes' | 'marks' | 'edit'>('notes');
  const sel = model.selectedEvent;
  const hasNote = Boolean(sel && sel.pitches.length > 0);
  const hasSel = Boolean(sel);
  const btn = (key: string, label: string, on: boolean, onClick: () => void, content: React.ReactNode, disabled = false) => (
    <button key={key} className={on ? 'on' : ''} title={label} aria-label={label} aria-pressed={on} disabled={disabled} data-testid={`pal-${key}`} onClick={onClick}>
      {content}
      {NAMED.has(key) && <span className="t">{SHORT[key] ?? label}</span>}
      {KEYS[key] && <kbd>{KEYS[key]}</kbd>}
    </button>
  );
  const tool = (t: Tool, label: string, content: React.ReactNode) => btn(t, label, model.tool === t, () => model.setTool(t), content);
  const grp = (name: string) => <div key={name} className="grp" role="separator"><span>{name}</span></div>;
  const text = (s: string, italic = false) => <span className={`glyph small${italic ? ' italic' : ''}`}>{s}</span>;

  return (
    <nav className="palette" aria-label="Note entry">
      <div className="mode" role="group" aria-label="Mode" title="Select: pick, move and edit what is there. Write: enter new notes and rests (N switches, Esc returns to Select).">
        <button className={model.tool === 'select' ? 'on' : ''} data-testid="mode-select" aria-pressed={model.tool === 'select'} onClick={() => model.setTool('select')}>Select</button>
        <button className={model.tool !== 'select' ? 'on' : ''} data-testid="mode-write" aria-pressed={model.tool !== 'select'} onClick={() => model.tool === 'select' && model.setTool('note')}>Write</button>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'notes'} className={tab === 'notes' ? 'on' : ''} data-testid="pal-tab-notes" onClick={() => setTab('notes')}>Notes</button>
        <button role="tab" aria-selected={tab === 'marks'} className={tab === 'marks' ? 'on' : ''} data-testid="pal-tab-marks" onClick={() => setTab('marks')}>Marks</button>
        <button role="tab" aria-selected={tab === 'edit'} className={tab === 'edit' ? 'on' : ''} data-testid="pal-tab-edit" onClick={() => setTab('edit')}>Arrange</button>
      </div>
      {tab !== 'notes' && <p className="tabcap">{tab === 'marks' ? 'Added to the selected note. Select a note first.' : 'Acts on the selected bars: copy, paste, transpose, add or remove bars.'}</p>}
      {tab === 'notes' && <>
      {grp('Tools')}
      {tool('select', 'Select', ICON.select)}
      {tool('note', 'Enter notes', ICON.note)}
      {tool('rest', 'Enter rests', ICON.rest)}
      {tool('lyrics', 'Type lyrics', ICON.lyrics)}
      {btn('midi-input', 'Use a MIDI keyboard: play notes in', model.midiInputOn, () => void model.setMidiInput(!model.midiInputOn), ICON.keys)}
      {model.tool === 'lyrics' && [1, 2, 3, 4].map((v) => btn(`verse${v}`, `Verse ${v}`, model.lyricVerse === v, () => model.setVerse(v), text(`V${v}`)))}
      {grp('Note length')}
      {DURATIONS.map((d) => btn(d, `${d} note`, model.entryDuration === d, () => model.setEntryDuration(d), ICON[d]))}
      {btn('dot', 'Dotted', model.entryDots === 1, () => model.toggleDot(), <span className="glyph">.</span>)}
      {grp('Accidental')}
      {btn('sharp', 'Sharp', model.entryAccidental === '#', () => model.setAccidental('#'), <span className="glyph">♯</span>)}
      {btn('flat', 'Flat', model.entryAccidental === 'b', () => model.setAccidental('b'), <span className="glyph">♭</span>)}
      {btn('natural', 'Natural', model.entryAccidental === 'n', () => model.setAccidental('n'), <span className="glyph">♮</span>)}
      {grp('Voice and extras')}
      {[1, 2, 3, 4].map((v) => btn(`voice${v}`, `Voice ${v}`, model.voice === v, () => model.setVoice(v), text(String(v))))}
      {btn('grace-acc', 'Grace note (slashed): click above a note to add one before it', model.graceMode === 'acciaccatura', () => model.toggleGrace('acciaccatura'), text('gr/'))}
      {btn('grace-app', 'Grace note (leaning): click above a note to add one before it', model.graceMode === 'appoggiatura', () => model.toggleGrace('appoggiatura'), text('gr'))}
      {btn('chord', 'Chord: add or remove a note in a chord', model.chordMode, () => model.toggleChordMode(), ICON.chord)}
      {([3, 5, 6] as const).map((n) => btn(`tuplet${n}`, `Tuplet ${n}`, model.tuplet === n, () => model.setTuplet(n), text(String(n), true)))}
      {grp('Selected note')}
      {btn('up', 'Move up a step', false, () => model.stepSelected(1), <span className="glyph">▲</span>, !hasNote)}
      {btn('down', 'Move down a step', false, () => model.stepSelected(-1), <span className="glyph">▼</span>, !hasNote)}
      {btn('delete', 'Delete (becomes a rest)', false, () => model.deleteSelected(), <span className="glyph">⌫</span>, !hasSel)}
      {btn('untuplet', 'Remove tuplet', false, () => model.removeSelectedTuplet(), text('3×'), !sel?.tuplet)}
      {grp('Score')}
      {btn('addbar', 'Add a bar at the end', false, () => model.addBar(), text('+ bar'))}
      </>}
      {tab === 'marks' && <>
      {grp('Slurs and hairpins')}
      {btn('tie', 'Tie to next note', Boolean(sel?.tieToNext), () => model.tie(), ICON.tie, !hasNote)}
      {btn('slur', 'Slur (select a second note with shift-click for a longer slur)', Boolean(sel?.slurStart), () => model.slur(), ICON.slur, !hasNote)}
      {btn('slur2', 'Phrase slur: a second, outer slur over several notes (select a second note with shift-click)', Boolean(sel?.slur2Start), () => model.slur(2), text('⌒⌒'), !hasNote)}
      {btn('cresc', 'Crescendo hairpin', sel?.hairpin === 'cresc', () => model.hairpin('cresc'), <span className="glyph small">&lt;</span>, !hasNote)}
      {btn('dim', 'Diminuendo hairpin', sel?.hairpin === 'dim', () => model.hairpin('dim'), <span className="glyph small">&gt;</span>, !hasNote)}
      {grp('Dynamics')}
      {DYNAMICS.map((d) => btn(`dyn-${d}`, `Dynamic ${d}`, sel?.dynamic === d, () => model.dynamic(d), text(d, true), !hasNote))}
      {grp('Ornaments')}
      {ORNAMENT_BUTTONS.map(([o, glyph, label]) => btn(`orn-${o}`, label, sel?.ornament === o, () => model.ornament(o), text(glyph, true), !hasNote))}
      {btn('cross-staff', 'Show this note on the other staff (piano), or put it back', sel?.crossStaff !== undefined, () => model.crossStaff(), text('⇅'), !hasNote || !model.canCrossStaff)}
      {grp('Articulation')}
      {ARTICULATION_BUTTONS.map(([a, glyph, label]) => btn(`art-${a}`, label, sel?.articulations?.includes(a) ?? false, () => model.articulate(a), a === 'fermata' ? ICON.fermata : text(glyph), !hasNote))}
      {grp('Lines and layout')}
      {btn('8va', 'Octave up line (8va) over the note or range', sel?.ottava === '8va', () => model.ottava('8va'), text('8va', true), !hasNote)}
      {btn('8vb', 'Octave down line (8vb) over the note or range', sel?.ottava === '8vb', () => model.ottava('8vb'), text('8vb', true), !hasNote)}
      {btn('gliss', 'Glissando to the next note', Boolean(sel?.gliss), () => model.glissando(), text('gl.', true), !hasNote)}
      {btn('cue', 'Cue note (small, not played)', Boolean(sel?.cue), () => model.cueNote(), text('cue'), !hasNote)}
      {btn('stem-up', 'Stem up', sel?.stem === 'up', () => model.stem(sel?.stem === 'up' ? null : 'up'), text('↑|'), !hasNote)}
      {btn('stem-down', 'Stem down', sel?.stem === 'down', () => model.stem(sel?.stem === 'down' ? null : 'down'), text('|↓'), !hasNote)}
      {btn('beam-break', 'Break the beam before this note', sel?.beam === 'break', () => model.beam(sel?.beam === 'break' ? null : 'break'), text('⊣⊢'), !hasNote)}
      {btn('beam-none', 'No beam on this note', sel?.beam === 'none', () => model.beam(sel?.beam === 'none' ? null : 'none'), text('♪'), !hasNote)}
      {grp('Text and pedal')}
      {btn('text', 'Text above the note', Boolean(sel?.text), () => model.openDialog('text'), text('Txt'), !hasNote)}
      {btn('ped', 'Pedal down', sel?.pedal === 'start', () => model.pedal('start'), text('Ped'), !hasNote)}
      {btn('ped-end', 'Pedal up', sel?.pedal === 'stop', () => model.pedal('stop'), text('✱'), !hasNote)}
      {btn('ped-change', 'Pedal change', sel?.pedal === 'change', () => model.pedal('change'), text('P✱'), !hasNote)}
      </>}
      {tab === 'edit' && <>
      {grp('Clipboard')}
      {btn('copy', 'Copy the selected bars', false, () => model.copy(), text('Copy'))}
      {btn('cut', 'Cut the selected bars', false, () => model.cut(), text('Cut'))}
      {btn('paste', 'Paste at the selected bar and staff', false, () => model.paste(), text('Paste'), !model.clip)}
      {btn('clear', 'Clear the selected bars', false, () => model.clear(), text('Clear'))}
      {grp('Change')}
      {btn('transpose', 'Transpose…', false, () => model.openDialog('transpose'), text('Trans'))}
      {btn('chords', 'Chord symbols for the selected bars (C | Am | F G): shown above the staff, used when arranging for choir', false, () => model.openDialog('chords'), text('Chord'))}
      {btn('barprops', 'Bar properties: time, key, clef, repeats, endings…', false, () => model.openDialog('bar'), text('Bar…'))}
      {grp('Bars')}
      {btn('insbar-before', 'Insert a bar before the selection', false, () => model.insertBar('before'), text('+ ◂'))}
      {btn('insbar-after', 'Insert a bar after the selection', false, () => model.insertBar('after'), text('▸ +'))}
      {btn('delbar', 'Delete the selected bars', false, () => model.deleteBars(), text('− Bar'))}
      </>}
    </nav>
  );
}
