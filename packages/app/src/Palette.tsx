import { useState } from 'react';
import type { Articulation, Dynamic, DurationBase, Ornament } from '@allegroscore/core';
import type { AppModel, Mark, Tool } from './model';
import { tabKeys } from './useKeys';

const SV = (inner: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: inner }} />
);
const ICON = {
  fermata: SV('<path d="M4 16a8 8 0 0 1 16 0"/><circle cx="12" cy="15" r="1.6" fill="currentColor"/>'),
  mordent: SV('<path d="M3 14l3-5 3 6 3-6 3 6 3-6 3 5"/><path d="M12 4v16"/>'),
  invMordent: SV('<path d="M3 14l3-5 3 6 3-6 3 6 3-6 3 5"/>'),
  slur2: SV('<path d="M3 14c4-12 14-12 18 0"/><path d="M7 18c2-5 8-5 10 0"/>'),
  cresc: SV('<path d="M20 6L4 12l16 6"/>'),
  dim: SV('<path d="M4 6l16 6-16 6"/>'),
  grace: SV('<ellipse cx="9" cy="17" rx="3.4" ry="2.3" fill="currentColor"/><path d="M12.4 17V6l5 4M8 12l9-4"/>'),
  graceLean: SV('<ellipse cx="9" cy="17" rx="3.4" ry="2.3" fill="currentColor"/><path d="M12.4 17V6l5 4"/>'),
  gliss: SV('<circle cx="4" cy="18" r="2" fill="currentColor"/><circle cx="20" cy="6" r="2" fill="currentColor"/><path d="M7 16l2-3 2 1 2-3 2 1 2-3"/>'),
  cue: SV('<ellipse cx="10" cy="16" rx="3" ry="2" fill="currentColor"/><path d="M13 16V9"/><path d="M4 21h16" stroke-dasharray="2 3"/>'),
  stemUp: SV('<ellipse cx="9.5" cy="17" rx="4.5" ry="3" fill="currentColor"/><path d="M14 17V4M11 7l3-3 3 3"/>'),
  stemDown: SV('<ellipse cx="14.5" cy="7" rx="4.5" ry="3" fill="currentColor"/><path d="M10 7v13M7 17l3 3 3-3"/>'),
  beamBreak: SV('<path d="M4 18V6h5M15 6h5v12M9 18V6M15 18V6"/>'),
  textMark: SV('<path d="M5 6h14M12 6v13"/>'),
  copy: SV('<rect x="8" y="8" width="11" height="12" rx="1.5"/><path d="M5 16V4h10"/>'),
  cut: SV('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 16L18 4M16 16L6 4"/>'),
  paste: SV('<rect x="5" y="5" width="14" height="16" rx="1.5"/><rect x="9" y="3" width="6" height="4" rx="1"/>'),
  clear: SV('<rect x="4" y="6" width="16" height="12" rx="1.5" stroke-dasharray="3 3"/>'),
  transpose: SV('<path d="M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4"/>'),
  bar: SV('<path d="M4 6v12M20 6v12M4 9h16M4 15h16"/>'),
  barBefore: SV('<path d="M19 5v14M15 5v14M7 8v8M3 12h8"/>'),
  barAfter: SV('<path d="M5 5v14M9 5v14M17 8v8M13 12h8"/>'),
  barDelete: SV('<path d="M5 5v14M9 5v14M13 12h8"/>'),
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
const ORNAMENT_BUTTONS: [Ornament, string, string][] = [['trill', 'tr', 'Trill'], ['mordent', '', 'Mordent'], ['inverted-mordent', '', 'Inverted mordent'], ['turn', '∞', 'Turn'], ['arpeggio', '⌇', 'Arpeggio (rolled chord)'], ['tremolo1', '/', 'Tremolo, 1 slash'], ['tremolo2', '//', 'Tremolo, 2 slashes'], ['tremolo3', '///', 'Tremolo, 3 slashes']];
const DYNAMICS: Dynamic[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
const ARTICULATION_BUTTONS: [Articulation, string, string][] = [
  ['staccato', '·', 'Staccato'], ['accent', '>', 'Accent'], ['tenuto', '–', 'Tenuto'], ['marcato', '^', 'Marcato'], ['fermata', '', 'Fermata'], ['breath', '’', 'Breath mark (after this note)'], ['caesura', '//', 'Caesura (a break after this note)'],
];

/** The note-entry tools are a list with their keys; everything else is a tile: the symbol with its name under it. */
const LISTED = new Set(['select', 'note', 'rest', 'lyrics', 'midi-input', 'whole', 'half', 'quarter', 'eighth', '16th', '32nd', 'dot', 'sharp', 'flat', 'natural']);
const SHORT: Record<string, string> = {
  select: 'Select', note: 'Notes', rest: 'Rests', lyrics: 'Lyrics', 'midi-input': 'MIDI keyboard', whole: 'Whole', half: 'Half', quarter: 'Quarter', eighth: 'Eighth', '16th': '16th', '32nd': '32nd', dot: 'Dot', sharp: 'Sharp', flat: 'Flat', natural: 'Natural',
  verse1: 'Verse 1', verse2: 'Verse 2', verse3: 'Verse 3', verse4: 'Verse 4', voice1: 'Voice 1', voice2: 'Voice 2', voice3: 'Voice 3', voice4: 'Voice 4',
  'grace-acc': 'Crushed', 'grace-app': 'Leaning', chord: 'Chord', tuplet3: 'Triplet', tuplet5: '5 in a beat', tuplet6: '6 in a beat',
  up: 'Up', down: 'Down', delete: 'Delete', untuplet: 'No tuplet', addbar: 'Add bar',
  tie: 'Tie', slur: 'Slur', slur2: 'Phrase', cresc: 'Louder', dim: 'Softer',
  'dyn-pp': 'Very soft', 'dyn-p': 'Soft', 'dyn-mp': 'Medium soft', 'dyn-mf': 'Medium loud', 'dyn-f': 'Loud', 'dyn-ff': 'Very loud',
  'orn-trill': 'Trill', 'orn-mordent': 'Mordent', 'orn-inverted-mordent': 'Upper mordent', 'orn-turn': 'Turn', 'orn-arpeggio': 'Rolled chord', 'orn-tremolo1': 'Tremolo 1', 'orn-tremolo2': 'Tremolo 2', 'orn-tremolo3': 'Tremolo 3', 'cross-staff': 'Other staff',
  'art-staccato': 'Staccato', 'art-accent': 'Accent', 'art-tenuto': 'Tenuto', 'art-marcato': 'Marcato', 'art-fermata': 'Pause', 'art-breath': 'Breath', 'art-caesura': 'Break',
  '8va': 'Octave up', '8vb': 'Octave down', gliss: 'Glide', cue: 'Cue note', 'stem-up': 'Stem up', 'stem-down': 'Stem down', 'beam-break': 'Split beam', 'beam-none': 'No beam',
  text: 'Text', ped: 'Pedal down', 'ped-end': 'Pedal up', 'ped-change': 'Pedal change',
  copy: 'Copy', cut: 'Cut', paste: 'Paste', clear: 'Clear', transpose: 'Transpose', chords: 'Chord symbols', barprops: 'Bar settings', 'insbar-before': 'Bar before', 'insbar-after': 'Bar after', delbar: 'Delete bar',
};
const KEYS: Record<string, string> = { select: 'Esc', note: 'N', whole: '7', half: '6', quarter: '5', eighth: '4', '16th': '3', '32nd': '2', dot: '.' };

/** Note-entry palette: a vertical rail on desktop, a scrolling bar at the bottom on phones (see styles.css). */
export function Palette({ model }: { model: AppModel }) {
  const [tab, setTab] = useState<'notes' | 'marks' | 'edit'>('notes');
  const sel = model.selectedEvent;
  const hasNote = Boolean(sel && sel.pitches.length > 0);
  const hasSel = Boolean(sel);
  const btn = (key: string, label: string, on: boolean, onClick: () => void, content: React.ReactNode, disabled = false, tip = label) => (
    <button key={key} className={`${LISTED.has(key) ? '' : 'tile'}${on ? ' on' : ''}`} title={tip} aria-label={label} aria-pressed={on} disabled={disabled} data-testid={`pal-${key}`} onClick={onClick}>
      {content}
      <span className="t">{SHORT[key] ?? label}</span>
      {KEYS[key] && <kbd>{KEYS[key]}</kbd>}
    </button>
  );
  const tool = (t: Tool, label: string, content: React.ReactNode, tip?: string) => btn(t, label, model.tool === t, () => model.setTool(t), content, false, tip);
  const sign = (m: Mark, label: string, content: React.ReactNode, tip: string) => btn(m, label, model.tool === 'mark' && model.mark === m, () => model.pickMark(m), content, false, tip);
  const grp = (name: string) => <div key={name} className="grp" role="heading" aria-level={2}><span>{name}</span></div>;
  const text = (s: string, italic = false) => <span className={`glyph small${italic ? ' italic' : ''}`}>{s}</span>;

  return (
    <nav className="palette" aria-label="Note entry">
      <div className="tabs" role="tablist" aria-label="Kinds of tool" onKeyDown={tabKeys}>
        <button role="tab" aria-selected={tab === 'notes'} tabIndex={tab === 'notes' ? 0 : -1} className={tab === 'notes' ? 'on' : ''} data-testid="pal-tab-notes" onClick={() => setTab('notes')}>Notes</button>
        <button role="tab" aria-selected={tab === 'marks'} tabIndex={tab === 'marks' ? 0 : -1} className={tab === 'marks' ? 'on' : ''} data-testid="pal-tab-marks" onClick={() => setTab('marks')}>Marks</button>
        <button role="tab" aria-selected={tab === 'edit'} tabIndex={tab === 'edit' ? 0 : -1} className={tab === 'edit' ? 'on' : ''} data-testid="pal-tab-edit" onClick={() => setTab('edit')}>Arrange</button>
      </div>
      {tab !== 'notes' && <p className="tabcap">{tab === 'marks' ? 'Tie and slur: pick one, then click the score. Other marks go on the selected note.' : 'Acts on the selected bars: copy, paste, transpose, add or remove bars.'}</p>}
      {tab === 'notes' && <>
      {grp('Tools')}
      {tool('select', 'Select', ICON.select)}
      {tool('note', 'Enter notes', ICON.note, 'Enter notes. Hold Shift as you click for a sharp, Ctrl or Alt for a flat')}
      {tool('rest', 'Enter rests', ICON.rest)}
      {tool('lyrics', 'Type lyrics', ICON.lyrics)}
      {btn('midi-input', 'Use a MIDI keyboard: play notes in', model.midiInputOn, () => void model.setMidiInput(!model.midiInputOn), ICON.keys)}
      {model.tool === 'lyrics' && [1, 2, 3, 4].map((v) => btn(`verse${v}`, `Verse ${v}`, model.lyricVerse === v, () => model.setVerse(v), text(`V${v}`)))}
      {grp('Note length')}
      {DURATIONS.map((d) => btn(d, `${d} note`, model.entryDuration === d, () => model.setEntryDuration(d), ICON[d]))}
      {model.tool === 'note' || model.tool === 'rest'
        ? btn('dot', 'Dotted', model.entryDots === 1, () => model.toggleDot(), <span className="glyph">.</span>, false, 'Dotted: the notes you enter next')
        : btn('dot', 'Dotted', model.tool === 'mark' && model.mark === 'dot', () => model.pickMark('dot'), <span className="glyph">.</span>, false, 'Dot: then click a note')}
      {grp('Accidental')}
      {sign('sharp', 'Sharp', <span className="glyph">♯</span>, 'Sharp: then click a note. To write a new one, hold Shift in Notes')}
      {sign('flat', 'Flat', <span className="glyph">♭</span>, 'Flat: then click a note. To write a new one, hold Ctrl or Alt in Notes')}
      {sign('natural', 'Natural', <span className="glyph">♮</span>, 'Natural: then click a note')}
      {grp('Voice')}
      {[1, 2, 3, 4].map((v) => btn(`voice${v}`, `Voice ${v}`, model.voice === v, () => model.setVoice(v), text(String(v))))}
      {grp('Grace notes and chords')}
      {btn('grace-acc', 'Grace note (slashed): click above a note to add one before it', model.graceMode === 'acciaccatura', () => model.toggleGrace('acciaccatura'), ICON.grace)}
      {btn('grace-app', 'Grace note (leaning): click above a note to add one before it', model.graceMode === 'appoggiatura', () => model.toggleGrace('appoggiatura'), ICON.graceLean)}
      {btn('chord', 'Chord: add or remove a note in a chord', model.chordMode, () => model.toggleChordMode(), ICON.chord)}
      {grp('Tuplets')}
      {([3, 5, 6] as const).map((n) => btn(`tuplet${n}`, `Tuplet ${n}`, model.tuplet === n, () => model.setTuplet(n), text(String(n), true)))}
      {grp('Selected note')}
      {btn('up', 'Move up a step', false, () => model.stepSelected(1), <span className="glyph">▲</span>, !hasNote)}
      {btn('down', 'Move down a step', false, () => model.stepSelected(-1), <span className="glyph">▼</span>, !hasNote)}
      {btn('delete', 'Delete (becomes a rest)', false, () => model.deleteSelected(), <span className="glyph">⌫</span>, !hasSel)}
      {btn('untuplet', 'Remove tuplet', false, () => model.removeSelectedTuplet(), text('3×'), !sel?.tuplet)}
      {grp('Score')}
      {btn('addbar', 'Add a bar at the end', false, () => model.addBar(), ICON.barAfter)}
      </>}
      {tab === 'marks' && <>
      {grp('Slurs and hairpins')}
      {sign('tie', 'Tie to next note', ICON.tie, 'Tie: then click the first of the two notes')}
      {sign('slur', 'Slur', ICON.slur, 'Slur: then click its first and last notes')}
      {sign('slur2', 'Phrase slur: a second, outer slur over several notes', ICON.slur2, 'Phrase slur: then click its first and last notes')}
      {btn('cresc', 'Crescendo hairpin', sel?.hairpin === 'cresc', () => model.hairpin('cresc'), ICON.cresc, !hasNote)}
      {btn('dim', 'Diminuendo hairpin', sel?.hairpin === 'dim', () => model.hairpin('dim'), ICON.dim, !hasNote)}
      {grp('Dynamics')}
      {DYNAMICS.map((d) => btn(`dyn-${d}`, `Dynamic ${d}`, sel?.dynamic === d, () => model.dynamic(d), text(d, true), !hasNote))}
      {grp('Ornaments')}
      {ORNAMENT_BUTTONS.map(([o, glyph, label]) => btn(`orn-${o}`, label, sel?.ornament === o, () => model.ornament(o), o === 'mordent' ? ICON.mordent : o === 'inverted-mordent' ? ICON.invMordent : text(glyph, true), !hasNote))}
      {btn('cross-staff', 'Show this note on the other staff (piano), or put it back', sel?.crossStaff !== undefined, () => model.crossStaff(), text('⇅'), !hasNote || !model.canCrossStaff)}
      {grp('Articulation')}
      {ARTICULATION_BUTTONS.map(([a, glyph, label]) => btn(`art-${a}`, label, sel?.articulations?.includes(a) ?? false, () => model.articulate(a), a === 'fermata' ? ICON.fermata : text(glyph), !hasNote))}
      {grp('Lines and layout')}
      {btn('8va', 'Octave up line (8va) over the note or range', sel?.ottava === '8va', () => model.ottava('8va'), text('8va', true), !hasNote)}
      {btn('8vb', 'Octave down line (8vb) over the note or range', sel?.ottava === '8vb', () => model.ottava('8vb'), text('8vb', true), !hasNote)}
      {btn('gliss', 'Glissando to the next note', Boolean(sel?.gliss), () => model.glissando(), ICON.gliss, !hasNote)}
      {btn('cue', 'Cue note (small, not played)', Boolean(sel?.cue), () => model.cueNote(), ICON.cue, !hasNote)}
      {btn('stem-up', 'Stem up', sel?.stem === 'up', () => model.stem(sel?.stem === 'up' ? null : 'up'), ICON.stemUp, !hasNote)}
      {btn('stem-down', 'Stem down', sel?.stem === 'down', () => model.stem(sel?.stem === 'down' ? null : 'down'), ICON.stemDown, !hasNote)}
      {btn('beam-break', 'Break the beam before this note', sel?.beam === 'break', () => model.beam(sel?.beam === 'break' ? null : 'break'), ICON.beamBreak, !hasNote)}
      {btn('beam-none', 'No beam on this note', sel?.beam === 'none', () => model.beam(sel?.beam === 'none' ? null : 'none'), ICON.eighth, !hasNote)}
      {grp('Text and pedal')}
      {btn('text', 'Text above the note', Boolean(sel?.text), () => model.openDialog('text'), ICON.textMark, !hasNote)}
      {btn('ped', 'Pedal down', sel?.pedal === 'start', () => model.pedal('start'), text('Ped'), !hasNote)}
      {btn('ped-end', 'Pedal up', sel?.pedal === 'stop', () => model.pedal('stop'), text('✱'), !hasNote)}
      {btn('ped-change', 'Pedal change', sel?.pedal === 'change', () => model.pedal('change'), text('P✱'), !hasNote)}
      </>}
      {tab === 'edit' && <>
      {grp('Clipboard')}
      {btn('copy', 'Copy the selected bars', false, () => model.copy(), ICON.copy)}
      {btn('cut', 'Cut the selected bars', false, () => model.cut(), ICON.cut)}
      {btn('paste', 'Paste at the selected bar and staff', false, () => model.paste(), ICON.paste, !model.clip)}
      {btn('clear', 'Clear the selected bars', false, () => model.clear(), ICON.clear)}
      {grp('Change')}
      {btn('transpose', 'Transpose…', false, () => model.openDialog('transpose'), ICON.transpose)}
      {btn('chords', 'Chord symbols for the selected bars (C | Am | F G): shown above the staff, used when arranging for choir', false, () => model.openDialog('chords'), text('C7'))}
      {btn('barprops', 'Bar properties: time, key, clef, repeats, endings…', false, () => model.openDialog('bar'), ICON.bar)}
      {grp('Bars')}
      {btn('insbar-before', 'Insert a bar before the selection', false, () => model.insertBar('before'), ICON.barBefore)}
      {btn('insbar-after', 'Insert a bar after the selection', false, () => model.insertBar('after'), ICON.barAfter)}
      {btn('delbar', 'Delete the selected bars', false, () => model.deleteBars(), ICON.barDelete)}
      </>}
    </nav>
  );
}
