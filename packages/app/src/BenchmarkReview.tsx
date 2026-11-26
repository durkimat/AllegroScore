import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { Player, buildPlayback } from '@allegroscore/audio';
import type { AppModel } from './model';
import { groupOf, loadBlind, loadRatings, loadSeed, orderPieces, percent, ratedCount, ratingsToCsv, saveBlind, saveRatings, hasAnchors, withPieceRepeats } from './benchmark';
import { BenchmarkSetPicker, chosenSet } from './BenchmarkSet';
import { SoundStatus } from './SoundStatus';
import type { BenchEntry, Rating } from './benchmark';

// The benchmark folders are part of the repository. Each file is fetched only when it is first played (every one is its own small chunk).
const manifestLoaders = import.meta.glob('../../../benchmarks/*/manifest.json', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const fileLoaders = import.meta.glob('../../../benchmarks/*/{outputs,starts}/*.musicxml', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
/** True when this build contains a benchmark to review. */
export const hasBenchmark = Object.keys(manifestLoaders).length > 0;

const KEEP: { id: Rating['keep']; label: string }[] = [{ id: 'yes', label: 'Keep' }, { id: 'unsure', label: 'Not sure' }, { id: 'no', label: 'Bin it' }];
const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Listen to the benchmark pieces one after another and rate them. One list of pieces, always walked in order: Previous and Next move through all of them
 * (or only the unrated ones with "Skip pieces I have rated"), the row of numbered squares jumps to any piece, and the progress on the right counts the same list.
 */
export function BenchmarkReview({ model, onClose, onBack }: { model: AppModel; onClose: () => void; onBack: () => void }) {
  const [entries, setEntries] = useState<BenchEntry[] | null>(null);
  const [folder, setFolder] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [seed] = useState(loadSeed);
  const [blind, setBlind] = useState(loadBlind);
  const [skipRated, setSkipRated] = useState(false);
  const [index, setIndex] = useState(0);
  const [ratings, setRatings] = useState<Record<string, Rating>>(loadRatings);
  const [draft, setDraft] = useState<{ interest: number; musicality: number; keep: Rating['keep'] | ''; notes: string }>({ interest: 0, musicality: 0, keep: '', notes: '' });
  const [playing, setPlaying] = useState<'piece' | 'start' | null>(null);
  const [showCsv, setShowCsv] = useState(false);
  const player = useRef<Player | undefined>(undefined);
  const scores = useRef(new Map<string, Score>());
  const started = useRef(false);

  // The newest benchmark folder in the build.
  const [setKey, setSetKey] = useState(() => chosenSet(Object.keys(manifestLoaders)));
  useEffect(() => {
    if (!setKey) { setError('This build has no benchmark to review.'); return; }
    setFolder(setKey.replace(/manifest\.json$/, ''));
    setEntries(null);
    started.current = false;
    scores.current.clear();
    void manifestLoaders[setKey]!().then((raw) => setEntries((JSON.parse(raw) as { entries: BenchEntry[] }).entries), (e: Error) => setError(`Could not load the benchmark: ${e.message}`));
  }, [setKey]);

  useEffect(() => {
    player.current = new Player();
    const p = player.current;
    const off = p.subscribe(() => { if (p.state === 'stopped') setPlaying(null); });
    return () => { off(); p.stop(); };
  }, []);

  // A set with comparison pieces also has a few hidden repeats.
  const anchored = useMemo(() => (entries ? hasAnchors(entries) : false), [entries]);
  const all = useMemo(() => (entries ? (hasAnchors(entries) ? withPieceRepeats(orderPieces(entries, seed), seed) : orderPieces(entries, seed)) : []), [entries, seed]);
  // Start where you left off: at the first piece you have not rated.
  useEffect(() => {
    if (started.current || all.length === 0) return;
    started.current = true;
    const first = all.findIndex((p) => !ratings[p.id]);
    setIndex(first < 0 ? 0 : first);
  }, [all]);
  const cur = all[Math.min(index, Math.max(0, all.length - 1))];
  const saved = cur ? ratings[cur.id] : undefined;
  // With hidden repeats, learning what a piece was after rating it would give a repeat away: names then wait until everything is rated.
  const revealed = !blind || (anchored ? all.length > 0 && all.every((p) => ratings[p.id]) : saved !== undefined);

  // A different piece: stop the sound and start from its saved rating (or a blank one). A layout effect, so the old piece's scores never show on the new one.
  useLayoutEffect(() => {
    player.current?.stop();
    setPlaying(null);
    setError(null);
    setDraft(saved ? { interest: saved.interest, musicality: saved.musicality, keep: saved.keep, notes: saved.notes } : { interest: 0, musicality: 0, keep: '', notes: '' });
  }, [cur?.id]);

  /** The piece a step of `dir` from here lands on (skipping rated ones if asked), or undefined at the end of the list. */
  const stepFrom = (from: number, dir: 1 | -1): number | undefined => {
    let i = from + dir;
    if (skipRated) while (i >= 0 && i < all.length && ratings[all[i]!.id]) i += dir;
    return i >= 0 && i < all.length ? i : undefined;
  };
  const prev = stepFrom(index, -1);
  const next = stepFrom(index, 1);
  const go = (i: number | undefined) => { if (i !== undefined) setIndex(i); };
  const nextUnrated = () => go([...all.keys()].find((k) => k > index && !ratings[all[k]!.id]) ?? [...all.keys()].find((k) => !ratings[all[k]!.id]));

  // Left and right arrows walk the list (unless you are typing a note).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; // arrows belong to the rating buttons and the notes box while they are focused
      if (e.key === 'ArrowRight') { go(next); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { go(prev); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const xmlOf = async (file: string): Promise<string> => {
    const loader = fileLoaders[`${folder}${file}`];
    if (!loader) throw new Error(`The file ${file} is not in this build.`);
    return loader();
  };
  const scoreOf = async (file: string): Promise<Score> => {
    const cached = scores.current.get(file);
    if (cached) return cached;
    const { score } = parseMusicXml(await xmlOf(file), createSequentialIds(1));
    scores.current.set(file, score);
    return score;
  };

  const play = async (which: 'piece' | 'start') => {
    const p = player.current;
    if (!p || !cur) return;
    if (playing === which) { p.stop(); return; }
    setError(null);
    try {
      const pb = buildPlayback(await scoreOf(which === 'piece' ? cur.file : cur.startFile));
      p.library = model.useSamples ? model.samples : undefined;
      p.soundfont = model.useSamples && model.soundfontAvailable ? model.soundfont : undefined;
      if (model.useSamples) void model.samples.load([...new Set(pb.notes.map((n) => n.sound))]);
      p.load(pb);
      setPlaying(which);
      await p.play();
    } catch (e) {
      setPlaying(null);
      setError(`Could not play it: ${(e as Error).message}`);
    }
  };

  const save = () => {
    if (!cur || draft.interest === 0 || draft.musicality === 0) return;
    const next = { ...ratings, [cur.id]: { interest: draft.interest, musicality: draft.musicality, keep: draft.keep || 'unsure', notes: draft.notes.trim(), at: new Date().toISOString() } as Rating };
    setRatings(next);
    saveRatings(next);
  };
  const openInEditor = async () => {
    if (!cur) return;
    await model.openFile(new File([await xmlOf(cur.file)], `${cur.id}.musicxml`, { type: 'application/xml' }));
    onClose();
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([ratingsToCsv(entries ?? [], ratings, all)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'allegroscore-benchmark-ratings.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (error && !entries) return <div className="bm"><p className="muted">{error}</p><button className="btn" onClick={onBack}>Back</button></div>;
  if (!entries || !cur) return <div className="bm"><p className="muted" data-testid="bm-loading">Loading the pieces…</p></div>;

  const rated = ratedCount(all, ratings);
  const done = percent(rated, all.length);
  const inRequest = all.filter((p) => groupOf(p) === groupOf(cur));
  const strip: { group: string; items: { piece: BenchEntry; i: number }[] }[] = [];
  all.forEach((piece, i) => {
    const g = groupOf(piece);
    if (strip.at(-1)?.group !== g) strip.push({ group: g, items: [] });
    strip.at(-1)!.items.push({ piece, i });
  });
  const scale = (key: 'interest' | 'musicality', label: string, low: string, high: string) => (
    <fieldset className="lt-q">
      <legend>{label} <span className="muted">(1 = {low}, 5 = {high})</span></legend>
      {[1, 2, 3, 4, 5].map((n) => <label key={n}><input type="radio" name={`bm-${key}`} data-testid={`bm-${key}-${n}`} checked={draft[key] === n} onChange={() => setDraft({ ...draft, [key]: n })} /> {n}</label>)}
    </fieldset>
  );

  return (
    <div className="bm" data-testid="bm">
      <div className="bm-head">
        <div className="bm-where">
          <div className="bm-num" data-testid="bm-piece">Piece {index + 1} of {all.length}</div>
          <div className="muted" data-testid="bm-request">Request {groupOf(cur)} · {cur.taskTitle} · number {inRequest.indexOf(cur) + 1} of {inRequest.length} for this request</div>
        </div>
        <div className="bm-prog">
          <div className="bm-bar" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={100} aria-label="Pieces rated"><div style={{ width: `${done}%` }} /></div>
          <div><b data-testid="bm-progress">{rated} of {all.length} rated</b> · <span data-testid="bm-percent">{done}%</span></div>
        </div>
      </div>

      <div className="bm-strip" data-testid="bm-strip" aria-label="All pieces: click one to go to it">
        {strip.map((g) => (
          <div key={g.group} className="bm-strip-group">
            <span className="bm-strip-label">{g.group}</span>
            <span className="bm-strip-dots">
              {g.items.map(({ piece, i }) => (
                <button key={piece.id} data-testid={`bm-jump-${i + 1}`} className={`bm-dot${i === index ? ' current' : ''}${ratings[piece.id] ? ' rated' : ''}`} aria-label={`Piece ${i + 1}, request ${g.group}${ratings[piece.id] ? ', rated' : ', not rated'}`} aria-current={i === index} title={`Piece ${i + 1} (${g.group})${ratings[piece.id] ? ': rated' : ''}`} onClick={() => setIndex(i)}>{i + 1}</button>
              ))}
            </span>
          </div>
        ))}
      </div>

      <div className="bm-options">
        <BenchmarkSetPicker keys={Object.keys(manifestLoaders)} value={setKey ?? ''} testId="bm-set" onChange={setSetKey} />
        <label title="Hide which method and model made a piece until you have rated it, so what you hear is not coloured by what you know"><input type="checkbox" data-testid="bm-blind" checked={blind} onChange={(e) => { setBlind(e.target.checked); saveBlind(e.target.checked); }} /> Hide the method until I have rated it</label>
        <label title="Previous and Next pass over pieces you have already rated"><input type="checkbox" data-testid="bm-skip" checked={skipRated} onChange={(e) => setSkipRated(e.target.checked)} /> Skip pieces I have rated</label>
      </div>

      <div className="bm-request">
        <div><b>Starting point:</b> {cur.startingPoint}</div>
        <div><b>What was asked:</b> “{cur.prompt}”</div>
      </div>

      <SoundStatus model={model} />
      <div className="lt-play">
        <button className="btn primary" data-testid="bm-play" onClick={() => void play('piece')}>{playing === 'piece' ? '■ Stop' : '▶ Play this piece'}</button>
        <button className="btn" data-testid="bm-play-start" onClick={() => void play('start')}>{playing === 'start' ? '■ Stop' : '▶ Play the starting point'}</button>
        <button className="btn" data-testid="bm-open" title="Open this piece in the editor to look at the score (your current score is kept)" onClick={() => void openInEditor()}>Open in the editor</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="bm-what" data-testid="bm-method">
        {revealed ? (
          <>
            <div><b>{cur.title}</b> <span className="muted">(option {cur.option})</span></div>
            <div className="muted">{cur.condition} · {cur.model ?? 'Claude, by hand'}</div>
            <div className="muted">{cur.method}</div>
            {cur.explanation && <div>{cur.explanation}</div>}
            {cur.brief && <details data-testid="bm-brief"><summary>The brief the model was given</summary><pre className="bm-brief">{cur.brief}</pre></details>}
            <div className="muted">Rule errors {cur.metrics.ruleErrors}, warnings {cur.metrics.ruleWarnings} · sung notes {cur.metrics.sungNotes} ({pct(cur.metrics.sungShortShare)} short) · piano notes {cur.metrics.pianoNotes} ({pct(cur.metrics.pianoShortShare)} short)</div>
          </>
        ) : <div className="muted">{anchored ? 'Method and model stay hidden until you have rated every piece in this set.' : 'Method and model hidden until you save a rating.'}</div>}
      </div>

      {scale('interest', 'How interesting is it?', 'dull', 'exciting')}
      {scale('musicality', 'Does it sound good and singable?', 'poor', 'very good')}
      <fieldset className="lt-q">
        <legend>Would you keep it?</legend>
        {KEEP.map((k) => <label key={k.id}><input type="radio" name="bm-keep" data-testid={`bm-keep-${k.id}`} checked={draft.keep === k.id} onChange={() => setDraft({ ...draft, keep: k.id })} /> {k.label}</label>)}
      </fieldset>
      <label className="field">Notes (optional)<textarea data-testid="bm-notes" rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>

      <div className="bm-nav">
        <button className="btn" data-testid="bm-prev" disabled={prev === undefined} onClick={() => go(prev)}>◀ Previous</button>
        <button className={`btn${saved ? '' : ' primary'}`} data-testid="bm-save" disabled={draft.interest === 0 || draft.musicality === 0} onClick={save}>{saved ? 'Update rating' : 'Save rating'}</button>
        <button className={`btn${saved ? ' primary' : ''}`} data-testid="bm-next" disabled={next === undefined} onClick={() => go(next)}>Next piece ▶</button>
        <button className="btn" data-testid="bm-next-unrated" title="Jump to the next piece you have not rated" onClick={nextUnrated}>Next unrated</button>
        {saved && <span className="muted" data-testid="bm-saved">Saved. {next !== undefined ? 'Press Next piece (or the right arrow) to carry on.' : 'That was the last one.'}</span>}
      </div>

      <div className="bm-foot">
        <button className="btn small" data-testid="bm-export" onClick={exportCsv}>Download ratings (CSV)</button>
        <button className="btn small" data-testid="bm-show-csv" onClick={() => setShowCsv(!showCsv)}>{showCsv ? 'Hide' : 'Show'} ratings as text</button>
        <button className="btn small" data-testid="bm-clear" onClick={() => { if (window.confirm('Clear every rating you have given?')) { setRatings({}); saveRatings({}); } }}>Clear ratings</button>
        <button className="btn small" onClick={onBack}>Back</button>
      </div>
      {showCsv && <textarea className="bm-csv" data-testid="bm-csv" readOnly rows={8} value={ratingsToCsv(entries, ratings, all)} onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}
