import { Fragment, useState } from 'react';
import { CERTAINTY_LEVELS, parseVoiceKey, staffList, DEFAULT_STYLE, INTERVALS, KEY_TONICS, PART_PRESETS, SCORE_TEMPLATES, SOUNDS, SOUND_GROUPS, JUMPS, JUMP_WORDS, STYLES, soundOf, staffKey, textToKey } from '@allegroscore/core';
import type { Jump } from '@allegroscore/core';
import type { CertaintyLevel, Severity } from '@allegroscore/core';
import type { ClefSign, IntervalName, MeasurePatch } from '@allegroscore/core';
import type { ArrangeLine } from '@allegroscore/core';
import { PAPER_MM } from './model';
import type { AppModel, ModelSettings, PrintSettings } from './model';
import { ListeningTest } from './ListeningTest';
import { useDialog } from './useDialog';
import { GLOSSARY } from './glossary';
import { CompareDialog } from './Versions';
import { SetupCheckDialog } from './SetupCheck';

export function Modal({ title, onClose: cancel, children, onOk, okLabel = 'Apply' }: { title: string; onClose: () => void; children: React.ReactNode; onOk: () => void; okLabel?: string }) {
  // a dialog whose changes apply as you make them has one button: there is nothing for Cancel to undo
  const single = ['Done', 'Close', 'OK'].includes(okLabel);
  const onClose = single ? onOk : cancel;
  const ref = useDialog(onClose);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" tabIndex={-1} ref={ref} aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">
          {!single && <button className="btn" onClick={onClose}>Cancel</button>}
          <button className="btn primary" data-testid="dialog-ok" onClick={onOk}>{okLabel}</button>
        </div>
      </div>
    </div>
  );
}

function ChordsDialog({ model }: { model: AppModel }) {
  const current = model.chordsText();
  const [text, setText] = useState(current.text);
  const close = () => model.openDialog(null);
  return (
    <Modal title={`Chord symbols, bar${current.to > current.from ? `s ${current.from + 1} to ${current.to + 1}` : ` ${current.from + 1}`}`} onClose={close} onOk={() => { if (model.setChordsText(text)) close(); }}>
      <label>Chords, one group per bar, bars separated by |
        <textarea data-testid="chords-text" rows={3} className="wide" value={text} placeholder="C | Am | F G | G7" onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="muted">Chords in a bar share it evenly: <code>F G</code> gives F the first half. To place one exactly, write the beat after @: <code>C Am@3</code>. A bar with no chord is written <code>-</code>. Spellings like Am, A-, Amin, Cmaj7, Bb7, F/A, Gsus4, Ddim are all fine. They show above the staff, are saved in MusicXML (so MuseScore sees them), and follow the music when you transpose.</p>
    </Modal>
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
  const [systemBreak, setSystemBreak] = useState(Boolean(m.systemBreak));
  const [pageBreak, setPageBreak] = useState(Boolean(m.pageBreak));
  const [barline, setBarline] = useState<'' | 'double' | 'final'>(m.barline ?? '');
  const [signs, setSigns] = useState({ segno: Boolean(m.segno), coda: Boolean(m.coda), toCoda: Boolean(m.toCoda), fine: Boolean(m.fine) });
  const [jump, setJump] = useState<'' | Jump>(m.jump ?? '');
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
    patch.systemBreak = info.measureIndex > 0 && systemBreak && !pageBreak;
    patch.pageBreak = info.measureIndex > 0 && pageBreak;
    patch.barline = barline || null;
    Object.assign(patch, signs);
    patch.jump = jump || null;
    patch.ending = endNum.trim() ? { numbers: endNum.trim(), role: endRole } : null;
    close();
    model.setBarProps(patch);
  };

  return (
    <Modal title={`Bar ${info.measureIndex + 1}`} onClose={close} onOk={apply}>
      <h3>Time, key and clef</h3>
      <div className="row">
        <label>Time <input data-testid="bar-beats" type="number" min={1} max={32} value={beats} onChange={(e) => setBeats(Number(e.target.value))} />
          / <select aria-label="Beat value (lower number of the time signature)" value={beatType} onChange={(e) => setBeatType(Number(e.target.value))}>{[2, 4, 8, 16].map((b) => <option key={b}>{b}</option>)}</select></label>
      </div>
      <div className="row">
        <label>Key <select data-testid="bar-tonic" value={tonic} onChange={(e) => setTonic(e.target.value)}>{KEY_TONICS[mode].map((t) => <option key={t}>{t}</option>)}</select></label>
        <select aria-label="Major or minor" data-testid="bar-mode" value={mode} onChange={(e) => { const mm = e.target.value as 'major' | 'minor'; setMode(mm); setTonic(KEY_TONICS[mm][info.key.fifths + 7]!); }}><option>major</option><option>minor</option></select>
      </div>
      <label>Bar length <input data-testid="bar-length" className="narrow" inputMode="decimal" placeholder="full" value={lengthBeats} onChange={(e) => setLengthBeats(e.target.value)} /> quarter-note beats (for a pick-up bar)</label>
      <label>Clef (selected staff) <select data-testid="bar-clef" value={clef} onChange={(e) => setClef(e.target.value as ClefSign)}>{CLEFS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <h3>Tempo and rehearsal mark</h3>
      <div className="row">
        <label>Tempo <input data-testid="bar-bpm" className="narrow" inputMode="numeric" placeholder="bpm" value={bpm} onChange={(e) => setBpm(e.target.value)} /></label>
        <input className="wide" placeholder="word, e.g. Allegro" value={tempoText} onChange={(e) => setTempoText(e.target.value)} />
      </div>
      <label>Rehearsal mark <input data-testid="bar-rehearsal" className="narrow" value={rehearsal} onChange={(e) => setRehearsal(e.target.value)} /></label>
      <h3>Repeats and jumps</h3>
      <div className="row">
        <label><input data-testid="bar-repeat-start" type="checkbox" checked={repeatStart} onChange={(e) => setRepeatStart(e.target.checked)} /> Repeat starts here</label>
        <label><input data-testid="bar-repeat-end" type="checkbox" checked={repeatEnd} onChange={(e) => setRepeatEnd(e.target.checked)} /> Repeat ends here</label>
      </div>
      <div className="row">
        <label>Ending <input data-testid="bar-ending" className="narrow" placeholder="1 or 1,2" value={endNum} onChange={(e) => setEndNum(e.target.value)} /></label>
        <select aria-label="How far the ending bracket goes" value={endRole} onChange={(e) => setEndRole(e.target.value as 'start' | 'stop' | 'both')}><option value="both">this bar only</option><option value="start">starts here</option><option value="stop">ends here</option></select>
      </div>
      <div className="row">
        {([['segno', 'Segno'], ['coda', 'Coda'], ['toCoda', 'To Coda (at the end)'], ['fine', 'Fine (at the end)']] as const).map(([k, label]) => (
          <label key={k}><input data-testid={`bar-${k}`} type="checkbox" checked={signs[k]} onChange={(e) => setSigns({ ...signs, [k]: e.target.checked })} /> {label}</label>
        ))}
      </div>
      <label>At the end of this bar, jump <select data-testid="bar-jump" value={jump} onChange={(e) => setJump(e.target.value as '' | Jump)}><option value="">nowhere</option>{JUMPS.map((j) => <option key={j} value={j}>{JUMP_WORDS[j]}</option>)}</select></label>
      <h3>Barline and layout</h3>
      {info.measureIndex > 0 && <label><input data-testid="bar-system-break" type="checkbox" checked={systemBreak} onChange={(e) => setSystemBreak(e.target.checked)} /> Start a new line (system) at this bar</label>}
      {info.measureIndex > 0 && <label><input data-testid="bar-page-break" type="checkbox" checked={pageBreak} onChange={(e) => setPageBreak(e.target.checked)} /> Start a new page (when printing) at this bar</label>}
      <label>Barline after <select value={barline} onChange={(e) => setBarline(e.target.value as '' | 'double' | 'final')}><option value="">normal</option><option value="double">double</option><option value="final">final</option></select></label>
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

/** "Arrange for instruments": copy a line of the open score, as it sounds, to other instruments in a new score. Octaves are fitted to each instrument's range. */
function ArrangeDialog({ model }: { model: AppModel }) {
  const score = model.doc.score;
  const used = new Set(score.measures.flatMap((m) => Object.entries(m.voices).filter(([, ev]) => ev.some((e) => e.pitches.length > 0)).map(([k]) => { const r = parseVoiceKey(k); return `${r.part}:${r.staff}`; })));
  const staves = staffList(score).filter((r) => used.has(`${r.part}:${r.staff}`));
  const label = (part: string, staff: number) => {
    const p = score.parts.find((x) => x.id === part)!;
    return p.staves.length > 1 ? `${p.name}, staff ${staff + 1}` : p.name;
  };
  const sel = model.selection;
  const [from, setFrom] = useState(sel.fromMeasure + 1);
  const [to, setTo] = useState(sel.toMeasure + 1);
  const [title, setTitle] = useState(`${score.title} (arranged)`);
  const first = staves[0] ?? staffList(score)[0]!;
  const [lines, setLines] = useState<{ source: string; instrument: string }[]>([{ source: `${first.part}:${first.staff}`, instrument: 'clarinet' }]);
  const [mode, setMode] = useState<'instruments' | 'choir'>('instruments');
  const [syllable, setSyllable] = useState('ah');
  const [tune, setTune] = useState('');
  const [texture, setTexture] = useState<'chorale' | 'pad'>('chorale');
  const [padStyle, setPadStyle] = useState<'held' | 'doo-wap'>('held');
  const [padVoicing, setPadVoicing] = useState<'close' | 'open'>('close');
  const [padAnswer, setPadAnswer] = useState(false);
  const close = () => model.openDialog(null);
  const n = score.measures.length;
  const lo = Math.max(1, Math.min(n, from)) - 1;
  const hi = Math.max(1, Math.min(n, Math.max(from, to))) - 1;
  const suggestion = mode === 'choir' ? model.suggestChoir(lo, hi) : undefined;
  const tuneChoice = suggestion?.recipe === 'melody' ? (tune || `${suggestion.lines[0]!.from.part}:${suggestion.lines[0]!.from.staff}`) : '';
  const okChoir = () => {
    if (!suggestion || suggestion.lines.length === 0) return;
    close();
    if (suggestion.recipe === 'melody') {
      const [part, staff] = tuneChoice.split(':');
      model.arrangeForChoir({ title: title.trim() || 'Choir version', fromMeasure: lo, toMeasure: hi, recipe: 'melody', melody: { part: part!, staff: Number(staff) }, syllable, texture, padStyle, padVoicing, padAnswer });
    } else model.arrangeForChoir({ title: title.trim() || 'Choir version', fromMeasure: lo, toMeasure: hi, recipe: 'lines', lines: suggestion.lines, syllable });
  };
  const ok = () => {
    if (mode === 'choir') return okChoir();
    const out: ArrangeLine[] = lines.map((l) => {
      const [part, staff] = l.source.split(':');
      return { instrument: l.instrument, from: { part: part!, staff: Number(staff) } };
    });
    close();
    model.arrangeSelection(out, title.trim() || 'Arrangement', { fromMeasure: Math.max(1, Math.min(n, from)) - 1, toMeasure: Math.max(1, Math.min(n, Math.max(from, to))) - 1 });
  };
  return (
    <Modal title="Arrange" onClose={close} onOk={ok} okLabel="Create score">
      <div className="row" role="group" aria-label="What to arrange for">
        <span className="seg">
          <button data-testid="arrange-mode-instruments" className={mode === 'instruments' ? 'on' : ''} aria-pressed={mode === 'instruments'} onClick={() => setMode('instruments')}>For instruments</button>
          <button data-testid="arrange-mode-choir" className={mode === 'choir' ? 'on' : ''} aria-pressed={mode === 'choir'} onClick={() => { setMode('choir'); setTitle(`${score.title} (choir)`); }}>For choir</button>
        </span>
      </div>
      <label>New score title <input className="wide" data-testid="arrange-title" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="row">
        <label>From bar <input className="narrow" type="number" min={1} max={n} data-testid="arrange-from" value={from} onChange={(e) => setFrom(Number(e.target.value))} /></label>
        <label>to bar <input className="narrow" type="number" min={1} max={n} data-testid="arrange-to" value={to} onChange={(e) => setTo(Number(e.target.value))} /></label>
      </div>
      {mode === 'choir' && suggestion && (
        <div data-testid="choir-plan" className="arrange-plan">
          {suggestion.lines.length === 0
            ? <p>{suggestion.notes.join(' ')}</p>
            : suggestion.recipe === 'melody'
              ? (
                <>
                  <label>The tune is
                    <select data-testid="choir-tune" value={tuneChoice} onChange={(e) => setTune(e.target.value)}>
                      {staves.map((r) => <option key={`${r.part}:${r.staff}`} value={`${r.part}:${r.staff}`}>{label(r.part, r.staff)}</option>)}
                    </select>
                  </label>
                  <label>Backing
                    <select data-testid="choir-texture" value={texture} onChange={(e) => setTexture(e.target.value as 'chorale' | 'pad')}>
                      <option value="chorale">Hymn style: every voice moves with the tune</option>
                      <option value="pad">Pad: alto and tenor hold each chord on "oo", bass moves on "doo"</option>
                    </select>
                  </label>
                  {texture === 'pad' && (
                    <>
                      <label>Pad rhythm
                        <select data-testid="pad-style" value={padStyle} onChange={(e) => setPadStyle(e.target.value as 'held' | 'doo-wap')}>
                          <option value="held">Held: one long "oo" per chord</option>
                          <option value="doo-wap">Pulse: "doo" and "wap" on alternate beats</option>
                        </select>
                      </label>
                      <label>Pad voicing
                        <select data-testid="pad-voicing" value={padVoicing} onChange={(e) => setPadVoicing(e.target.value as 'close' | 'open')}>
                          <option value="close">Close: alto and tenor sit together</option>
                          <option value="open">Open: tenor an octave lower where it can go</option>
                        </select>
                      </label>
                      <label><input type="checkbox" data-testid="pad-answer" checked={padAnswer} onChange={(e) => setPadAnswer(e.target.checked)} /> Answer in the tune's rests (short "wap" notes on the chord that was playing)</label>
                    </>
                  )}
                  <p data-testid="choir-recipe">The tune goes to the soprano and the library's harmoniser writes alto, tenor and bass under it, checked against the theory rules. If the bars have chord symbols (Arrange tab, Chords…) it follows them where they fit the tune.</p>
                </>
              )
              : (
                <p data-testid="choir-recipe">{suggestion.lines.map((l) => `${label(l.from.part, l.from.staff)} → ${PART_PRESETS.find((p) => p.key === l.instrument)?.name}`).join(', ')}. {suggestion.notes.join(' ')}</p>
              )}
          <label>If there are no words, sing
            <select data-testid="choir-syllable" value={syllable} onChange={(e) => setSyllable(e.target.value)}>
              {['ah', 'oo', 'oh', 'mm', 'la', 'doo'].map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <p className="muted">Nothing changes key, rhythm or register beyond whole-octave moves into each voice's range: check the singers can manage it, and write the real words in.</p>
        </div>
      )}
      <div className="arrange-lines" hidden={mode === 'choir'}>
        {lines.map((l, i) => (
          <div key={i} className="arrange-line" data-testid={`arrange-line-${i}`}>
            <select data-testid={`arrange-source-${i}`} value={l.source} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)))}>
              {(staves.length ? staves : staffList(score)).map((r) => <option key={`${r.part}:${r.staff}`} value={`${r.part}:${r.staff}`}>{label(r.part, r.staff)}</option>)}
            </select>
            <span>for</span>
            <select data-testid={`arrange-instrument-${i}`} value={l.instrument} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, instrument: e.target.value } : x)))}>
              {PART_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
            {lines.length > 1 && <button className="btn small" aria-label="Remove this line" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>}
          </div>
        ))}
      </div>
      <div hidden={mode === 'choir'}><button className="btn small" data-testid="arrange-add-line" onClick={() => setLines([...lines, { source: lines.at(-1)!.source, instrument: 'flute' }])}>Add another instrument</button></div>
      <p className="muted" hidden={mode === 'choir'}>The notes are copied as they sound, moved by whole octaves to sit in each instrument's range. Transposing instruments (clarinet, horn, saxophone...) are written in their own pitch automatically. The score you copy from is not changed. Check the result: this does the mechanical part, not the musical choices (key, rhythm, what to leave out).</p>
    </Modal>
  );
}

function ArrangedDialog({ model }: { model: AppModel }) {
  const a = model.arrangement;
  const close = () => model.openDialog(null);
  const score = model.doc.score;
  if (!a) return null;
  return (
    <Modal title="Arrangement created" onClose={close} onOk={close} okLabel="Close">
      <p data-testid="arranged-title">"{a.title}" is open in a new tab; the original is still there.</p>
      <ul className="arrange-report" data-testid="arrange-report">
        {a.lines.map((r) => {
          const part = score.parts.find((p) => p.id === r.partId);
          return (
            <li key={r.partId} data-testid={`arrange-result-${r.partId}`}>
              <strong>{part?.name ?? r.partId}</strong>: {r.notes} notes.{' '}
              {r.remarks.length > 0 ? r.remarks.join(' ') : 'It fits the range.'}
            </li>
          );
        })}
      </ul>
      {a.notes && a.notes.length > 0 && <ul className="arrange-report" data-testid="arrange-notes">{a.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      {a.problems && a.problems.length > 0 && <ul className="arrange-report" data-testid="arrange-problems">{a.problems.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      <p className="muted">Instrument ranges are typical textbook values and have not been checked against a cited source yet.</p>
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
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const close = () => model.openDialog(null);
  const ok = () => {
    const key = textToKey(tonic, mode) ?? { fifths: 0, mode };
    const n = Number(bpm);
    close();
    model.newScore(template, { title: title.trim() || 'Untitled', bars: Math.max(1, Math.min(400, bars)), time: { beats, beatType }, key, style, ...(n > 0 ? { tempoBpm: n } : {}) });
  };
  return (
    <Modal title="New score" onClose={close} onOk={ok} okLabel="Create">
      <label>Title <input data-testid="new-title" className="wide" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Instruments
        <select data-testid="new-template" value={template} onChange={(e) => setTemplate(e.target.value)}>{SCORE_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</select>
      </label>
      <div className="row">
        <label>Bars <input data-testid="new-bars" type="number" min={1} max={400} value={bars} onChange={(e) => setBars(Number(e.target.value))} /></label>
        <label>Time <input type="number" min={1} max={32} value={beats} onChange={(e) => setBeats(Number(e.target.value))} /> / <select aria-label="Beat value (lower number of the time signature)" value={beatType} onChange={(e) => setBeatType(Number(e.target.value))}>{[2, 4, 8, 16].map((b) => <option key={b}>{b}</option>)}</select></label>
      </div>
      <div className="row">
        <label>Key <select data-testid="new-tonic" value={tonic} onChange={(e) => setTonic(e.target.value)}>{KEY_TONICS[mode].map((t) => <option key={t}>{t}</option>)}</select></label>
        <select aria-label="Major or minor" value={mode} onChange={(e) => { setMode(e.target.value as 'major' | 'minor'); setTonic(e.target.value === 'major' ? 'C' : 'A'); }}><option>major</option><option>minor</option></select>
        <label>Tempo <input className="narrow" inputMode="numeric" placeholder="bpm" value={bpm} onChange={(e) => setBpm(e.target.value)} /></label>
      </div>
      <label>Style <select data-testid="new-style" value={style} onChange={(e) => setStyle(e.target.value)}>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <p className="muted">The style decides which theory checks apply. Your current score is kept as a backup for this browser until you create or open another.</p>
    </Modal>
  );
}

/** Sampled or built-in sound, and what has been downloaded. */
export function SampleSettings({ model }: { model: AppModel }) {
  return (
    <>
      <label><input type="checkbox" data-testid="setup-samples" checked={model.useSamples} onChange={(e) => model.setUseSamples(e.target.checked)} /> Use sampled instruments where available (a real piano recording, about 8 MB, downloaded the first time you play)</label>
      <label><input type="checkbox" data-testid="setup-sing-words" checked={model.singWords} onChange={(e) => model.setSingWords(e.target.checked)} /> Choir sings the vowels of the words (a built-in synthetic choir; untick for one “aah” throughout)</label>
      {model.useSamples && model.sampleStatus.length > 0 && <div className="muted" data-testid="sample-credit">{model.samples.packFor('piano')?.licence.credit} Licence: {model.samples.packFor('piano')?.licence.name}.</div>}
      {model.useSamples && model.soundfontAvailable && (
        <div className="muted" data-testid="soundfont-status">
          Choir, strings, winds and the rest: {model.soundfont.status === 'ready' ? 'sampled (MuseScore General)' : model.soundfont.status === 'loading' ? `loading ${Math.round(model.soundfont.progress * 100)}% of about 38 MB` : model.soundfont.status === 'failed' ? `could not load (${model.soundfont.error ?? 'no reason given'}), using the built-in sound` : 'downloads the first time you press play'}.
          {' '}MuseScore General, MIT licence, © S. Christian Collins, Frank Wen and contributors (see the credits file); played with SpessaSynth, Apache-2.0.
        </div>
      )}
      {model.useSamples && model.sampleStatus.map((s) => <div key={s.sound} className="muted" data-testid={`sample-status-${s.sound}`}>{s.sound}: {s.status === 'ready' ? 'sampled' : s.status === 'loading' ? `loading ${Math.round(s.progress * 100)}%` : s.status === 'failed' ? 'could not load, using the built-in sound' : 'not loaded yet'}</div>)}
    </>
  );
}

function SetupDialog({ model }: { model: AppModel }) {
  const score = model.doc.score;
  const [title, setTitle] = useState(score.title);
  const [composer, setComposer] = useState(model.doc.score.composer ?? '');
  const [add, setAdd] = useState('soprano');
  const close = () => model.openDialog(null);
  return (
    <Modal title="Score setup" onClose={close} onOk={() => { if (title !== score.title) model.setTitle(title); if (composer !== (score.composer ?? '')) model.setComposer(composer); close(); }} okLabel="Done">
      <label>Title <input data-testid="setup-title" className="wide" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Composer <input data-testid="setup-composer" className="wide" placeholder="Printed under the title" value={composer} onChange={(e) => setComposer(e.target.value)} /></label>
      <div className="row"><span>Style: {STYLES.find((s) => s.id === (score.style ?? DEFAULT_STYLE))?.name}</span><button className="btn-link" data-testid="setup-checks" onClick={() => model.openSettings('checks')}>Change style and checks</button></div>
      <label title="Gives every part the same difficulty grade, then you can change single parts. 1 is the easiest.">All parts grade
        <select data-testid="setup-grade-all" value={score.parts.every((p) => p.grade === score.parts[0]!.grade) ? (score.parts[0]!.grade ?? '') : 'mixed'} onChange={(e) => e.target.value !== 'mixed' && model.setAllPartGrades(e.target.value === '' ? null : Number(e.target.value))}>
          {!score.parts.every((p) => p.grade === score.parts[0]!.grade) && <option value="mixed">Mixed</option>}
          <option value="">Not graded</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((g) => <option key={g} value={g}>Grade {g}</option>)}
        </select>
      </label>
      <div className="parts-list setup-parts">
        {score.parts.map((p) => (
          <div className="row" key={p.id}>
            <input data-testid={`part-name-${p.id}`} className="wide" defaultValue={p.name} aria-label={`Name of ${p.name}`} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && model.renameInstrument(p.id, e.target.value)} />
            <select data-testid={`part-sound-${p.id}`} aria-label={`Sound of ${p.name}`} value={soundOf(p)} onChange={(e) => model.setSound(p.id, e.target.value)}>
              {SOUND_GROUPS.map((g) => <optgroup key={g} label={g}>{SOUNDS.filter((s) => s.group === g).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</optgroup>)}
            </select>
            <select data-testid={`part-grade-${p.id}`} aria-label={`Grade of ${p.name}`} value={p.grade ?? ''} onChange={(e) => model.setPartGrade(p.id, e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">No grade</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select>
            <button className="btn small" data-testid={`part-remove-${p.id}`} disabled={score.parts.length === 1} onClick={() => model.removeInstrument(p.id)}>Remove</button>
          </div>
        ))}
      </div>
      <div className="row">
        <select aria-label="Instrument to add" data-testid="setup-add-select" value={add} onChange={(e) => setAdd(e.target.value)}>{PART_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
        <button className="btn" data-testid="setup-add" onClick={() => model.addInstrument(add)}>Add instrument</button>
      </div>
    </Modal>
  );
}

function HelpDialog({ model }: { model: AppModel }) {
  const [find, setFind] = useState('');
  const close = () => model.openDialog(null);
  const words = GLOSSARY.filter(([term, meaning]) => `${term} ${meaning}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Modal title="Help" onClose={close} onOk={close} okLabel="Close">
      <p>Something not working? <button className="btn small" data-testid="check-setup" onClick={() => model.openDialog('check')}>Check my setup</button></p>
      <h3>Getting around</h3>
      <dl className="help-list">
        <dt>Write notes</dt><dd>Press <kbd>N</kbd>, choose a length, then click the staff or type <kbd>A</kbd> to <kbd>G</kbd>. <kbd>Esc</kbd> goes back to selecting.</dd>
        <dt>Choose bars</dt><dd>Click a bar, Shift-click to extend, or drag a box. Prof and playback use what you choose.</dd>
        <dt>Listen</dt><dd><kbd>Space</kbd> plays and pauses.</dd>
        <dt>Find anything</dt><dd><kbd>Ctrl</kbd>+<kbd>K</kbd>, then say what you want to do.</dd>
        <dt>Undo</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd>.</dd>
      </dl>
      <h3>Words used here</h3>
      <input className="wide" data-testid="glossary-find" aria-label="Look up a word" placeholder="Look up a word…" value={find} onChange={(e) => setFind(e.target.value)} />
      <dl className="help-list glossary" data-testid="glossary">
        {words.map(([term, meaning]) => <Fragment key={term}><dt>{term}</dt><dd>{meaning}</dd></Fragment>)}
        {words.length === 0 && <dd>No word here matches. Try asking Prof.</dd>}
      </dl>
    </Modal>
  );
}

function MixerDialog({ model }: { model: AppModel }) {
  const close = () => model.openDialog(null);
  const parts = model.doc.score.parts;
  const side = (v: number) => (v === 0 ? 'centre' : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? 'left' : 'right'}`);
  return (
    <Modal title="Mixer" onClose={close} onOk={close} okLabel="Done">
      <table className="mixer" data-testid="mixer">
        <thead><tr><th>Part</th><th>Volume</th><th>Left / right</th><th><span className="muted">Mute · Solo</span></th></tr></thead>
        <tbody>
          {parts.map((p) => {
            const volume = model.partVolume[p.id] ?? 1;
            const pan = model.partPan[p.id] ?? 0;
            return (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td><input type="range" min={0} max={150} step={5} aria-label={`${p.name} volume`} data-testid={`mix-volume-${p.id}`} value={Math.round(volume * 100)} onChange={(e) => model.setPartVolume(p.id, Number(e.target.value) / 100)} /> <span className="muted">{Math.round(volume * 100)}%</span></td>
                <td><input type="range" min={-100} max={100} step={25} aria-label={`${p.name} left or right`} data-testid={`mix-pan-${p.id}`} value={Math.round(pan * 100)} onChange={(e) => model.setPartPan(p.id, Number(e.target.value) / 100)} /> <span className="muted">{side(pan)}</span></td>
                <td>
                  <button className={`btn small${model.muted.has(p.id) ? ' primary' : ''}`} aria-pressed={model.muted.has(p.id)} aria-label={`Mute ${p.name}`} onClick={() => model.toggleMute(p.id)}>M</button>{' '}
                  <button className={`btn small${model.soloed.has(p.id) ? ' primary' : ''}`} aria-pressed={model.soloed.has(p.id)} aria-label={`Solo ${p.name}`} onClick={() => model.toggleSolo(p.id)}>S</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <label>Room sound <input type="range" min={0} max={50} step={2} data-testid="mix-reverb" value={Math.round(model.reverb * 100)} onChange={(e) => model.setReverb(Number(e.target.value) / 100)} /> <span className="muted">{Math.round(model.reverb * 200)}%</span></label>
      <label className="check"><input type="checkbox" data-testid="mix-metronome" checked={model.metronomeOn} onChange={(e) => model.setMetronome(e.target.checked)} /> Metronome while playing</label>
      <label className="check"><input type="checkbox" data-testid="mix-countin" checked={model.countInOn} onChange={(e) => model.setCountIn(e.target.checked)} /> Count one bar in before playing</label>
      <p className="muted">Volume and position apply from the next note; room sound from the next time you press play.</p>
    </Modal>
  );
}

function OpenFailedDialog({ model }: { model: AppModel }) {
  const close = () => model.openDialog(null);
  const failure = model.openFailure;
  return (
    <Modal title={`Could not open ${failure?.file ?? 'the file'}`} onClose={close} onOk={close} okLabel="OK">
      <p data-testid="open-failed">Nothing has changed. AllegroScore opens MusicXML files (.musicxml, .xml or .mxl) and MIDI files (.mid), and this one could not be read as either.</p>
      <p>If it came from another notation program, export it from there as MusicXML and open that file.</p>
      <p className="muted" data-testid="open-failed-reason">What the reader found: {failure?.detail}</p>
    </Modal>
  );
}

function ImportDialog({ model }: { model: AppModel }) {
  const r = model.importReport;
  const close = () => model.openDialog(null);
  return (
    <Modal title={`Opened ${r?.file ?? 'file'}`} onClose={close} onOk={close} okLabel="OK">
      <p>Things to know about this file:</p>
      <ul className="warnings" data-testid="import-warnings">
        {(r?.warnings ?? []).map((w, i) => <li key={i}>{w.message}{w.part ? ` (${w.part}${w.measure ? `, bar ${w.measure}` : ''})` : ''}</li>)}
      </ul>
      {model.canChangeMidiGrid && (
        <label>If the rhythms look wrong, snap notes to{' '}
          <select data-testid="midi-grid" value={model.midiImport!.grid} onChange={(e) => model.setMidiGrid(e.target.value as 'eighth' | '16th' | '32nd')}>
            <option value="eighth">eighth notes (simplest)</option>
            <option value="16th">sixteenth notes</option>
            <option value="32nd">32nd notes (finest)</option>
          </select>
        </label>
      )}
    </Modal>
  );
}

const STATE_TEXT = { active: 'In use', off: 'Off', 'below-threshold': 'Held back', 'not-applicable': 'Not applicable' } as const;

/** The style of the score and how much the theory checks are trusted (also shown in Settings). */
export function ChecksBody({ model }: { model: AppModel }) {
  const resolved = model.resolvedRules;
  const anyReviewed = resolved.status.some((s) => s.level >= 3);
  return (
    <>
      <label>Style <select data-testid="checks-style" value={model.style} onChange={(e) => model.setStyle(e.target.value)}>{STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Use rules trusted at least to
        <select data-testid="checks-level" value={model.ruleSettings.minLevel} onChange={(e) => model.setRuleMinLevel(Number(e.target.value) as CertaintyLevel)}>
          {CERTAINTY_LEVELS.map((l) => <option key={l.level} value={l.level}>{l.level}: {l.name}</option>)}
        </select>
      </label>
      <p className="muted">{CERTAINTY_LEVELS[model.ruleSettings.minLevel].blurb}{!anyReviewed ? ' No rule has been reviewed by a music theorist yet, so levels 3 and 4 hold every rule back for now.' : ''}</p>
      <ul className="rules-list" data-testid="rules-list">
        {resolved.status.map((s) => (
          <li key={s.id} className={s.state} data-testid={`rule-${s.id}`}>
            <div className="rule-head">
              <b>{s.name}</b>
              <span className={`badge level-${s.level}`} title={CERTAINTY_LEVELS[s.level].blurb}>Level {s.level}: {s.levelName}</span>
              <span className="badge state">{STATE_TEXT[s.state]}{s.severity ? ` (${s.severity})` : ''}</span>
            </div>
            <div className="muted">{s.summary}</div>
            <div className="muted">{s.reason}</div>
            {s.id === 'piano-hand-stretch' && (
              <label className="override">Comfortable reach
                <select data-testid="hand-stretch" value={(model.ruleSettings.params?.['piano-hand-stretch']?.comfortable as number | undefined) ?? 12} onChange={(e) => model.setHandStretch(Number(e.target.value))}>
                  <option value={12}>An octave (most players)</option>
                  <option value={14}>A ninth (larger hands)</option>
                  <option value={16}>A tenth (very large hands)</option>
                </select>
              </label>
            )}
            <label className="override">Your choice
              <select data-testid={`override-${s.id}`} value={model.ruleSettings.overrides[s.id] ?? 'default'} onChange={(e) => model.setRuleOverride(s.id, e.target.value as 'default' | 'off' | Severity)}>
                <option value="default">Follow style and trust level</option>
                <option value="off">Off</option>
                <option value="info">Note only (info)</option>
                <option value="warning">Warning</option>
                <option value="error">Error</option>
              </select>
            </label>
          </li>
        ))}
      </ul>
    </>
  );
}

function ChecksDialog({ model }: { model: AppModel }) {
  const close = () => model.openDialog(null);
  return (
    <Modal title="Theory checks" onClose={close} onOk={close} okLabel="Done">
      <ChecksBody model={model} />
    </Modal>
  );
}

function PrintDialog({ model }: { model: AppModel }) {
  const [s, setS] = useState(model.printSettings);
  const parts = model.doc.score.parts;
  const chosen = s.parts.length === 0 ? parts.map((p) => p.id) : s.parts;
  const toggle = (id: string) => setS({ ...s, parts: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] });
  const close = () => model.openDialog(null);
  const some = chosen.length > 0;
  return (
    <Modal title="Print and parts" onClose={close} onOk={() => { close(); void model.print({ ...s, parts: chosen.length === parts.length ? [] : chosen }); }} okLabel="Print / PDF">
      <div className="muted">Instruments (choose one for a player's own part)</div>
      <div className="parts-list">
        {parts.map((p) => <label key={p.id}><input type="checkbox" data-testid={`print-part-${p.id}`} checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}</label>)}
      </div>
      <div className="row">
        <label>Paper <select data-testid="print-paper" value={s.paper} onChange={(e) => setS({ ...s, paper: e.target.value as PrintSettings['paper'] })}>{Object.keys(PAPER_MM).map((k) => <option key={k}>{k}</option>)}</select></label>
        <label><input type="checkbox" data-testid="print-landscape" checked={s.landscape} onChange={(e) => setS({ ...s, landscape: e.target.checked })} /> Landscape</label>
      </div>
      <label>Staff size {s.staffSize}% <input data-testid="print-size" type="range" min={25} max={100} step={5} value={s.staffSize} onChange={(e) => setS({ ...s, staffSize: Number(e.target.value) })} /></label>
      <label>Margin {s.margin} mm <input type="range" min={5} max={30} step={1} value={s.margin} onChange={(e) => setS({ ...s, margin: Number(e.target.value) })} /></label>
      <label><input type="checkbox" data-testid="print-multirests" checked={s.multiRests} onChange={(e) => setS({ ...s, multiRests: e.target.checked })} /> Show silent bars as one multi-bar rest</label>
      <div className="row">
        <label>Bar numbers <select data-testid="print-barnums" value={s.barNumbers} onChange={(e) => setS({ ...s, barNumbers: Number(e.target.value) })}><option value={0}>none</option><option value={1}>every bar</option><option value={5}>every 5 bars</option><option value={10}>every 10 bars</option></select></label>
        <label><input type="checkbox" data-testid="print-pagenums" checked={s.pageNumbers} onChange={(e) => setS({ ...s, pageNumbers: e.target.checked })} /> Page numbers and running title</label>
      </div>
      <div className="row">
        <button className="btn" data-testid="print-export" disabled={!some} onClick={() => model.exportParts(chosen.length === parts.length ? [] : chosen, s.multiRests)}>Export as MusicXML</button>
      </div>
      <p className="muted">Line and page breaks set in the Bar dialog are used. The browser's print window can also save a PDF.</p>
    </Modal>
  );
}

function ModelDialog({ model }: { model: AppModel }) {
  const [m, setM] = useState(model.modelSettings);
  const close = () => model.openDialog(null);
  return (
    <Modal title="Prof's model" onClose={close} onOk={() => { model.setModelSettings(m); close(); }} okLabel="Save">
      <label>Model source
        <select data-testid="model-kind" value={m.kind} onChange={(e) => setM({ ...m, kind: e.target.value as 'demo' | 'http' })}>
          <option value="demo">Built-in demo (one scripted answer)</option>
          <option value="http">An OpenAI-compatible service</option>
        </select>
      </label>
      {m.kind === 'http' && (
        <>
          <div className="row" role="group" aria-label="Presets">
            <span className="muted">Quick setup:</span>
            <button className="btn small" type="button" data-testid="model-preset-gemini" title="Google Gemini through this app's own route. You still need to paste your Gemini API key below." onClick={() => setM({ ...m, baseUrl: '/gemini/v1beta/openai', model: m.model && m.model !== 'auto' ? m.model : 'gemini-3.5-flash', maxTokens: Math.max(m.maxTokens, 32768) })}>Gemini</button>
            <button className="btn small" type="button" data-testid="model-preset-llm" title="The service set in LLM_TARGET (FreeLLMAPI), through this app's own route." onClick={() => setM({ ...m, baseUrl: '/llm/v1' })}>FreeLLMAPI</button>
          </div>
          <label>Address (up to /v1)<input data-testid="model-url" value={m.baseUrl} placeholder="/gemini/v1beta/openai or /llm/v1" onChange={(e) => setM({ ...m, baseUrl: e.target.value })} /></label>
          <label>Key<input data-testid="model-key" type="password" value={m.apiKey} onChange={(e) => setM({ ...m, apiKey: e.target.value })} /></label>
          <label>Fast model (answers questions and small changes)<input data-testid="model-name" value={m.model} placeholder="auto" onChange={(e) => setM({ ...m, model: e.target.value })} /></label>
          <label>Careful model for hard writing (optional, same address and key)<input data-testid="model-strong" value={m.strongModel} placeholder="leave empty to use one model for everything" onChange={(e) => setM({ ...m, strongModel: e.target.value })} /></label>
          <label>Reply token limit (the model's thinking counts too)<input type="number" min={1000} max={65536} step={1000} data-testid="model-max-tokens" value={m.maxTokens} onChange={(e) => setM({ ...m, maxTokens: Number(e.target.value) || 8000 })} /></label>
          <label>Thinking effort<select data-testid="model-effort" value={m.reasoningEffort} onChange={(e) => setM({ ...m, reasoningEffort: e.target.value as ModelSettings['reasoningEffort'] })}>
            <option value="">Model default</option>
            <option value="low">Low (faster, cheaper)</option>
            <option value="medium">Medium</option>
            <option value="high">High (slower, dearer)</option>
          </select></label>
          <p className="muted">Thinking models reason privately before answering. That counts against the reply limit and costs tokens, and on a large selection can take most of the time. Lower it if answers are slow or come back empty.</p>
          <p className="muted">A soft limit: if a reply runs out, Prof asks again with twice as much room. Big questions (the whole score) need more; the tokens used are shown under the Prof panel. Some services refuse very large values: lower it if you see an error.</p>
          <p className="muted">The key is kept in this browser only. Use an address starting with /gemini or /llm to go through the app's own server (see docs/PROF-MODEL.md): browsers often refuse to call another address directly, which shows up as "Failed to fetch". Gemini needs a model name (for example gemini-3.5-flash); "auto" only works with FreeLLMAPI.</p>
        </>
      )}
    </Modal>
  );
}

function ListeningDialog({ model }: { model: AppModel }) {
  const close = () => model.openDialog(null);
  return (
    <Modal title="Listening test" onClose={close} onOk={close} okLabel="Done">
      <ListeningTest model={model} onClose={close} />
    </Modal>
  );
}

export function Dialogs({ model }: { model: AppModel }) {
  if (model.dialog === 'arrange') return <ArrangeDialog model={model} />;
  if (model.dialog === 'arranged') return <ArrangedDialog model={model} />;
  if (model.dialog === 'listening') return <ListeningDialog model={model} />;
  if (model.dialog === 'print') return <PrintDialog model={model} />;
  if (model.dialog === 'help') return <HelpDialog model={model} />;
  if (model.dialog === 'mixer') return <MixerDialog model={model} />;
  if (model.dialog === 'model') return <ModelDialog model={model} />;
  if (model.dialog === 'checks') return <ChecksDialog model={model} />;
  if (model.dialog === 'new') return <NewDialog model={model} />;
  if (model.dialog === 'setup') return <SetupDialog model={model} />;
  if (model.dialog === 'open-failed') return <OpenFailedDialog model={model} />;
  if (model.dialog === 'import') return <ImportDialog model={model} />;
  if (model.dialog === 'chords') return <ChordsDialog model={model} />;
  if (model.dialog === 'compare') return <CompareDialog model={model} />;
  if (model.dialog === 'check') return <SetupCheckDialog model={model} />;
  if (model.dialog === 'transpose') return <TransposeDialog model={model} />;
  if (model.dialog === 'bar') return <BarDialog model={model} />;
  if (model.dialog === 'text') return <TextDialog model={model} />;
  return null;
}
