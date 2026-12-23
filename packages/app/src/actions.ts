// Everything that can be done by name: the same list feeds the command search (Ctrl+K) and the right-click menu.
import type { AppModel } from './model';

export interface Action {
  id: string;
  label: string;
  /** Extra words the search matches. */
  words?: string;
  /** Shown beside the label. */
  keys?: string;
  /** Needs a note or rest to be selected. */
  note?: boolean;
  /** Offered in the right-click menu, in this group (groups are separated). */
  menu?: 1 | 2 | 3;
  run: (model: AppModel) => void;
}

export const ACTIONS: readonly Action[] = [
  { id: 'copy', label: 'Copy', keys: 'Ctrl+C', menu: 1, run: (m) => m.copy() },
  { id: 'cut', label: 'Cut', keys: 'Ctrl+X', menu: 1, run: (m) => m.cut() },
  { id: 'paste', label: 'Paste', keys: 'Ctrl+V', menu: 1, run: (m) => m.paste() },
  { id: 'delete', label: 'Delete note', keys: 'Del', note: true, menu: 1, words: 'remove rest', run: (m) => m.deleteSelected() },
  { id: 'tie', label: 'Tie to next note', note: true, menu: 2, run: (m) => m.tie() },
  { id: 'slur', label: 'Slur', words: 'legato phrase', note: true, menu: 2, run: (m) => m.slur(1) },
  { id: 'staccato', label: 'Staccato', note: true, menu: 2, words: 'short articulation', run: (m) => m.articulate('staccato') },
  { id: 'accent', label: 'Accent', note: true, menu: 2, words: 'articulation', run: (m) => m.articulate('accent') },
  { id: 'tenuto', label: 'Tenuto', note: true, words: 'articulation held', run: (m) => m.articulate('tenuto') },
  { id: 'marcato', label: 'Marcato', note: true, words: 'articulation', run: (m) => m.articulate('marcato') },
  { id: 'fermata', label: 'Fermata (pause)', note: true, menu: 2, words: 'hold', run: (m) => m.articulate('fermata') },
  { id: 'breath', label: 'Breath mark after this note', note: true, words: 'comma breathe', run: (m) => m.articulate('breath') },
  { id: 'caesura', label: 'Caesura after this note', note: true, words: 'break pause tramlines', run: (m) => m.articulate('caesura') },
  { id: '8va', label: '8va line (sounds an octave higher than written)', note: true, words: 'ottava octave up', run: (m) => m.ottava('8va') },
  { id: '8vb', label: '8vb line (sounds an octave lower than written)', note: true, words: 'ottava octave down bassa', run: (m) => m.ottava('8vb') },
  { id: 'gliss', label: 'Glissando to the next note', note: true, words: 'slide portamento', run: (m) => m.glissando() },
  { id: 'cue', label: 'Cue note', note: true, words: 'small not played', run: (m) => m.cueNote() },
  { id: 'stem-up', label: 'Stem up', note: true, words: 'direction flip', run: (m) => m.stem('up') },
  { id: 'stem-down', label: 'Stem down', note: true, words: 'direction flip', run: (m) => m.stem('down') },
  { id: 'stem-auto', label: 'Stem direction automatic', note: true, words: 'reset flip', run: (m) => m.stem(null) },
  { id: 'beam-break', label: 'Break the beam before this note', note: true, words: 'beaming group', run: (m) => m.beam('break') },
  { id: 'beam-none', label: 'No beam on this note', note: true, words: 'beaming flag', run: (m) => m.beam('none') },
  { id: 'beam-auto', label: 'Beaming automatic', note: true, words: 'reset', run: (m) => m.beam(null) },
  { id: 'pp', label: 'Dynamic pp', note: true, words: 'very soft pianissimo', run: (m) => m.dynamic('pp') },
  { id: 'p', label: 'Dynamic p', note: true, words: 'soft piano quiet', run: (m) => m.dynamic('p') },
  { id: 'mp', label: 'Dynamic mp', note: true, words: 'moderately soft', run: (m) => m.dynamic('mp') },
  { id: 'mf', label: 'Dynamic mf', note: true, words: 'moderately loud', run: (m) => m.dynamic('mf') },
  { id: 'f', label: 'Dynamic f', note: true, words: 'loud forte', run: (m) => m.dynamic('f') },
  { id: 'ff', label: 'Dynamic ff', note: true, words: 'very loud fortissimo', run: (m) => m.dynamic('ff') },
  { id: 'cresc', label: 'Crescendo', note: true, words: 'hairpin louder', run: (m) => m.hairpin('cresc') },
  { id: 'dim', label: 'Diminuendo', note: true, words: 'hairpin decrescendo softer', run: (m) => m.hairpin('dim') },
  { id: 'trill', label: 'Trill', note: true, words: 'ornament', run: (m) => m.ornament('trill') },
  { id: 'text', label: 'Text above the note…', note: true, menu: 2, words: 'pizz arco dolce words expression', run: (m) => m.openDialog('text') },
  { id: 'bar-before', label: 'Add bar before', menu: 3, words: 'insert measure', run: (m) => m.insertBar('before') },
  { id: 'bar-after', label: 'Add bar after', menu: 3, words: 'insert measure', run: (m) => m.insertBar('after') },
  { id: 'bar-delete', label: 'Delete selected bars', menu: 3, words: 'remove measure', run: (m) => m.deleteBars() },
  { id: 'bar-settings', label: 'Bar settings: key, time, tempo, repeats…', menu: 3, words: 'measure signature clef rehearsal', run: (m) => m.openDialog('bar') },
  { id: 'transpose', label: 'Transpose…', menu: 3, words: 'move key interval', run: (m) => m.openDialog('transpose') },
  { id: 'chords', label: 'Chord symbols…', words: 'harmony', run: (m) => m.openDialog('chords') },
  { id: 'arrange', label: 'Arrange for other instruments or choir…', words: 'orchestrate', run: (m) => m.openDialog('arrange') },
  { id: 'check-setup', label: 'Check my setup', words: 'problem broken not working no sound silent fix trouble offline', run: (m) => m.openDialog('check') },
  { id: 'help', label: 'Help and glossary', words: 'what does mean word term shortcuts keys how', run: (m) => m.openDialog('help') },
  { id: 'previous-score', label: 'Bring back the previous score', words: 'restore recover lost backup', run: (m) => m.restorePreviousScore() },
  { id: 'select-all', label: 'Select everything', keys: 'Ctrl+A', run: (m) => m.selectAll() },
  { id: 'undo', label: 'Undo', keys: 'Ctrl+Z', run: (m) => m.undo() },
  { id: 'redo', label: 'Redo', keys: 'Ctrl+Y', run: (m) => m.redo() },
  { id: 'play', label: 'Play or pause', keys: 'Space', words: 'listen', run: (m) => m.togglePlay() },
  { id: 'play-selection', label: 'Play the selected bars', run: (m) => void m.play('selection') },
  { id: 'metronome', label: 'Metronome on or off', words: 'click', run: (m) => m.setMetronome(!m.metronomeOn) },
  { id: 'midi-input', label: 'Use a MIDI keyboard (on or off)', words: 'connect play in notes piano record input', run: (m) => void m.setMidiInput(!m.midiInputOn) },
  { id: 'mixer', label: 'Mixer…', words: 'volume pan reverb count-in', run: (m) => m.openDialog('mixer') },
  { id: 'zoom-in', label: 'Zoom in', run: (m) => m.setZoom(m.zoom + 0.1) },
  { id: 'zoom-out', label: 'Zoom out', run: (m) => m.setZoom(m.zoom - 0.1) },
  { id: 'focus', label: 'Show only the selected parts (Focus)', words: 'view', run: (m) => m.setView('focus') },
  { id: 'full', label: 'Show the full score', words: 'view', run: (m) => m.setView('full') },
  { id: 'dark', label: 'Dark or light controls', words: 'theme night appearance mode', run: (m) => m.setTheme(m.theme === 'dark' ? 'light' : 'dark') },
  { id: 'new', label: 'New score…', run: (m) => m.openDialog('new') },
  { id: 'settings', label: 'Settings: assistant, style, sound, appearance…', words: 'claude connect disconnect preferences options', run: (m) => m.openSettings(m.settingsTab) },
  { id: 'setup', label: 'Score setup: title, parts, sounds, style…', words: 'instruments add part settings', run: (m) => m.openDialog('setup') },
  { id: 'checks', label: 'Theory checks…', words: 'rules problems', run: (m) => m.openDialog('checks') },
  { id: 'pages', label: 'Page view: see the score as printed pages', words: 'layout page breaks preview', run: (m) => void m.openPageView() },
  { id: 'print', label: 'Print and parts…', words: 'pdf', run: (m) => m.openDialog('print') },
  { id: 'save', label: 'Save the project', run: (m) => m.saveProject() },
  { id: 'export-xml', label: 'Export MusicXML', words: 'save share', run: (m) => m.exportMusicXml() },
  { id: 'export-midi', label: 'Export MIDI', run: (m) => m.exportMidiFile() },
  { id: 'export-audio', label: 'Export audio (WAV)', words: 'sound recording', run: (m) => void m.exportAudio() },
];

/** The actions whose label or words contain every word typed, those whose label starts with it first. */
export function findActions(query: string, hasNote: boolean): Action[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (a: Action) => `${a.label} ${a.words ?? ''}`.toLowerCase();
  return ACTIONS.filter((a) => (!a.note || hasNote) && words.every((w) => hay(a).includes(w)))
    .sort((x, y) => Number(y.label.toLowerCase().startsWith(words[0] ?? ' ')) - Number(x.label.toLowerCase().startsWith(words[0] ?? ' ')));
}
