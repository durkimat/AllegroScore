import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { Player, buildPlayback } from '@allegroscore/audio';
import type { AppModel } from './model';
import { groupOf, loadBlind, loadRatings, loadSeed, orderPieces, ratedCount, ratingsToCsv, saveBlind, saveRatings } from './benchmark';
import type { BenchEntry, Rating } from './benchmark';

// The benchmark folders are part of the repository. Each file is fetched only when it is first played (every one is its own small chunk).
const manifestLoaders = import.meta.glob('../../../benchmarks/*/manifest.json', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const fileLoaders = import.meta.glob('../../../benchmarks/*/{outputs,starts}/*.musicxml', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
/** True when this build contains a benchmark to review. */
export const hasBenchmark = Object.keys(manifestLoaders).length > 0;

const KEEP: { id: Rating['keep']; label: string }[] = [{ id: 'yes', label: 'Keep' }, { id: 'unsure', label: 'Not sure' }, { id: 'no', label: 'Bin it' }];
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function BenchmarkReview({ model, onClose, onBack }: { model: AppModel; onClose: () => void; onBack: () => void }) {
  const [entries, setEntries] = useState<BenchEntry[] | null>(null);
  const [folder, setFolder] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [seed] = useState(loadSeed);
  const [blind, setBlind] = useState(loadBlind);
  const [group, setGroup] = useState('');
  const [index, setIndex] = useState(0);
  const [ratings, setRatings] = useState<Record<string, Rating>>(loadRatings);
  const [draft, setDraft] = useState<{ interest: number; musicality: number; keep: Rating['keep'] | ''; notes: string }>({ interest: 0, musicality: 0, keep: '', notes: '' });
  const [playing, setPlaying] = useState<'piece' | 'start' | null>(null);
  const [showCsv, setShowCsv] = useState(false);
  const player = useRef<Player | undefined>(undefined);
  const scores = useRef(new Map<string, Score>());

  // The newest benchmark folder in the build.
  useEffect(() => {
    const key = Object.keys(manifestLoaders).sort().at(-1);
    if (!key) { setError('This build has no benchmark to review.'); return; }
    setFolder(key.replace(/manifest\.json$/, ''));
    void manifestLoaders[key]!().then((raw) => setEntries((JSON.parse(raw) as { entries: BenchEntry[] }).entries), (e: Error) => setError(`Could not load the benchmark: ${e.message}`));
  }, []);

  useEffect(() => {
    player.current = new Player();
    const p = player.current;
    const off = p.subscribe(() => { if (p.state === 'stopped') setPlaying(null); });
    return () => { off(); p.stop(); };
  }, []);

  const all = useMemo(() => (entries ? orderPieces(entries, seed) : []), [entries, seed]);
  const groups = useMemo(() => [...new Set(all.map(groupOf))], [all]);
  const pieces = useMemo(() => (group ? all.filter((e) => groupOf(e) === group) : all), [all, group]);
  const cur = pieces[Math.min(index, Math.max(0, pieces.length - 1))];
  const saved = cur ? ratings[cur.id] : undefined;
  const revealed = !blind || saved !== undefined;

  // A different piece: stop the sound and start from its saved rating (or a blank one). A layout effect, so the old piece's scores never show on the new one.
  useLayoutEffect(() => {
    player.current?.stop();
    setPlaying(null);
    setError(null);
    setDraft(saved ? { interest: saved.interest, musicality: saved.musicality, keep: saved.keep, notes: saved.notes } : { interest: 0, musicality: 0, keep: '', notes: '' });
  }, [cur?.id]);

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
  const nextUnrated = () => {
    const from = index + 1;
    const i = [...pieces.keys()].find((k) => k >= from && !ratings[pieces[k]!.id]) ?? [...pieces.keys()].find((k) => !ratings[pieces[k]!.id]);
    if (i !== undefined) setIndex(i);
  };
  const openInEditor = async () => {
    if (!cur) return;
    await model.openFile(new File([await xmlOf(cur.file)], `${cur.id}.musicxml`, { type: 'application/xml' }));
    onClose();
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([ratingsToCsv(entries ?? [], ratings)], { type: 'text/csv' }));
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
  const scale = (key: 'interest' | 'musicality', label: string, low: string, high: string) => (
    <fieldset className="lt-q">
      <legend>{label} <span className="muted">(1 = {low}, 5 = {high})</span></legend>
      {[1, 2, 3, 4, 5].map((n) => <label key={n}><input type="radio" name={`bm-${key}`} data-testid={`bm-${key}-${n}`} checked={draft[key] === n} onChange={() => setDraft({ ...draft, [key]: n })} /> {n}</label>)}
    </fieldset>
  );

  return (
    <div className="bm" data-testid="bm">
      <div className="bm-top">
        <span data-testid="bm-progress"><b>{rated}</b> of {all.length} rated</span>
        <label>Showing <select data-testid="bm-filter" value={group} onChange={(e) => { setGroup(e.target.value); setIndex(0); }}>
          <option value="">every request</option>
          {groups.map((g) => <option key={g} value={g}>{g}</option>)}
        </select></label>
        <label title="Hide which method and model made a piece until you have rated it, so what you hear is not coloured by what you know"><input type="checkbox" data-testid="bm-blind" checked={blind} onChange={(e) => { setBlind(e.target.checked); saveBlind(e.target.checked); }} /> Hide the method until rated</label>
      </div>

      <div className="bm-request">
        <div className="muted">Piece {Math.min(index, pieces.length - 1) + 1} of {pieces.length} · request {groupOf(cur)} · {cur.taskTitle}</div>
        <div><b>Starting point:</b> {cur.startingPoint}</div>
        <div><b>What was asked:</b> “{cur.prompt}”</div>
      </div>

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
            <div className="muted">Rule errors {cur.metrics.ruleErrors}, warnings {cur.metrics.ruleWarnings} · sung notes {cur.metrics.sungNotes} ({pct(cur.metrics.sungShortShare)} short) · piano notes {cur.metrics.pianoNotes} ({pct(cur.metrics.pianoShortShare)} short)</div>
          </>
        ) : <div className="muted">Method and model hidden until you save a rating.</div>}
      </div>

      {scale('interest', 'How interesting is it?', 'dull', 'exciting')}
      {scale('musicality', 'Does it sound good and singable?', 'poor', 'very good')}
      <fieldset className="lt-q">
        <legend>Would you keep it?</legend>
        {KEEP.map((k) => <label key={k.id}><input type="radio" name="bm-keep" data-testid={`bm-keep-${k.id}`} checked={draft.keep === k.id} onChange={() => setDraft({ ...draft, keep: k.id })} /> {k.label}</label>)}
      </fieldset>
      <label className="field">Notes (optional)<textarea data-testid="bm-notes" rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>

      <div className="bm-nav">
        <button className="btn" data-testid="bm-prev" disabled={index <= 0} onClick={() => setIndex(index - 1)}>◀ Previous</button>
        <button className="btn primary" data-testid="bm-save" disabled={draft.interest === 0 || draft.musicality === 0} onClick={save}>{saved ? 'Update rating' : 'Save rating'}</button>
        <button className="btn" data-testid="bm-next" disabled={index >= pieces.length - 1} onClick={() => setIndex(index + 1)}>Next ▶</button>
        <button className="btn" data-testid="bm-next-unrated" onClick={nextUnrated}>Next unrated</button>
        {saved && <span className="muted" data-testid="bm-saved">Saved.</span>}
      </div>

      <div className="bm-foot">
        <button className="btn small" data-testid="bm-export" onClick={exportCsv}>Download ratings (CSV)</button>
        <button className="btn small" data-testid="bm-show-csv" onClick={() => setShowCsv(!showCsv)}>{showCsv ? 'Hide' : 'Show'} ratings as text</button>
        <button className="btn small" data-testid="bm-clear" onClick={() => { if (window.confirm('Clear every rating you have given?')) { setRatings({}); saveRatings({}); } }}>Clear ratings</button>
        <button className="btn small" onClick={onBack}>Back</button>
      </div>
      {showCsv && <textarea className="bm-csv" data-testid="bm-csv" readOnly rows={8} value={ratingsToCsv(entries, ratings)} onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}
