import { useEffect, useMemo, useRef, useState } from 'react';
import { createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { Player, buildPlayback } from '@allegroscore/audio';
import type { AppModel } from './model';
import { consistency, groupOf, loadPrefs, loadSeed, pairsFor, percent, prefsToCsv, savePrefs, winTable, withRepeats } from './benchmark';
import type { BenchEntry, Preference } from './benchmark';
import { BenchmarkSetPicker, chosenSet } from './BenchmarkSet';
import { SoundStatus } from './SoundStatus';

const manifestLoaders = import.meta.glob('../../../benchmarks/*/manifest.json', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const fileLoaders = import.meta.glob('../../../benchmarks/*/{outputs,starts}/*.musicxml', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

/**
 * "Which would you rather hear again?" Two pieces that answer the same request, played one after the other, and a choice between them. Preferences drift far less than
 * 1-5 ratings, so this is the steadier measure. Methods stay hidden until the results table at the end.
 */
export function BenchmarkCompare({ model, onBack }: { model: AppModel; onBack: () => void }) {
  const [entries, setEntries] = useState<BenchEntry[] | null>(null);
  const [folder, setFolder] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [seed] = useState(loadSeed);
  const [prefs, setPrefs] = useState<Preference[]>(loadPrefs);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState<'a' | 'b' | null>(null);
  const [showResults, setShowResults] = useState(false);
  const player = useRef<Player | undefined>(undefined);
  const scores = useRef(new Map<string, Score>());
  const started = useRef(false);

  const [setKey, setSetKey] = useState(() => chosenSet(Object.keys(manifestLoaders)));
  useEffect(() => {
    if (!setKey) { setError('This build has no benchmark to compare.'); return; }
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

  const items = useMemo(() => (entries ? withRepeats(pairsFor(entries, seed), seed) : []), [entries, seed]);
  const pairs = useMemo(() => items.map((x) => x.pair), [items]);
  const answered = (i: number) => prefs.some((p) => p.a === pairs[i]![0].id && p.b === pairs[i]![1].id && Boolean(p.repeat) === items[i]!.repeat);
  useEffect(() => {
    if (started.current || pairs.length === 0) return;
    started.current = true;
    const first = pairs.findIndex((_, i) => !answered(i));
    setIndex(first < 0 ? pairs.length : first);
  }, [pairs]);
  // choices are stored for every set together; the table and counts are for the set on screen
  const here = useMemo(() => new Set((entries ?? []).map((e) => e.id)), [entries]);

  const pair = pairs[index];
  const done = pairs.filter((_, i) => answered(i)).length;

  const scoreOf = async (file: string): Promise<Score> => {
    const cached = scores.current.get(file);
    if (cached) return cached;
    const loader = fileLoaders[`${folder}${file}`];
    if (!loader) throw new Error(`The file ${file} is not in this build.`);
    const { score } = parseMusicXml(await loader(), createSequentialIds(1));
    scores.current.set(file, score);
    return score;
  };
  const play = async (which: 'a' | 'b') => {
    const p = player.current;
    if (!p || !pair) return;
    if (playing === which) { p.stop(); return; }
    setError(null);
    try {
      const pb = buildPlayback(await scoreOf((which === 'a' ? pair[0] : pair[1]).file));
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
  const choose = (choice: Preference['choice']) => {
    if (!pair) return;
    player.current?.stop();
    const isRepeat = items[index]?.repeat ?? false;
    const next = [...prefs.filter((p) => !(p.a === pair[0].id && p.b === pair[1].id && Boolean(p.repeat) === isRepeat)), { a: pair[0].id, b: pair[1].id, choice, at: new Date().toISOString(), ...(isRepeat ? { repeat: true } : {}) }];
    setPrefs(next);
    savePrefs(next);
    setIndex(index + 1);
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([prefsToCsv(entries ?? [], prefs.filter((p) => here.has(p.a) && here.has(p.b)))], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'allegroscore-benchmark-preferences.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (error && !entries) return <div className="bm"><p className="muted">{error}</p><button className="btn" onClick={onBack}>Back</button></div>;
  if (!entries) return <div className="bm"><p className="muted">Loading the pieces…</p></div>;
  const finished = index >= pairs.length;
  const mine = prefs.filter((p) => here.has(p.a) && here.has(p.b));
  const table = winTable(entries, mine.filter((p) => !p.repeat));
  const self = consistency(mine);
  const card = (which: 'a' | 'b', e: BenchEntry) => (
    <div className="bc-card">
      <div className="bm-num">{which === 'a' ? 'Piece 1' : 'Piece 2'}</div>
      <button className="btn primary" data-testid={`bc-play-${which}`} onClick={() => void play(which)}>{playing === which ? '■ Stop' : `▶ Play piece ${which === 'a' ? 1 : 2}`}</button>
      <div className="muted">{e.metrics.sungNotes} sung notes, {e.metrics.pianoNotes} piano notes</div>
    </div>
  );
  return (
    <div className="bm" data-testid="bc">
      <div className="bm-head">
        <div className="bm-where">
          <div className="bm-num" data-testid="bc-where">{finished ? 'All pairs done' : `Pair ${index + 1} of ${pairs.length}`}</div>
          {pair && <div className="muted">Request {groupOf(pair[0])}: the same request, two different pieces. Which would you rather hear again?</div>}
        </div>
        <div className="bm-prog">
          <div className="bm-bar" role="progressbar" aria-valuenow={percent(done, pairs.length)} aria-valuemin={0} aria-valuemax={100} aria-label="Pairs answered"><div style={{ width: `${percent(done, pairs.length)}%` }} /></div>
          <div><b data-testid="bc-progress">{done} of {pairs.length} answered</b></div>
        </div>
      </div>
      <BenchmarkSetPicker keys={Object.keys(manifestLoaders)} value={setKey ?? ''} testId="bc-set" onChange={(k) => { setIndex(0); setSetKey(k); }} />
      <SoundStatus model={model} />
      {error && <p className="error" role="alert">{error}</p>}
      {pair && !finished && (
        <>
          <div className="bc-pair">{card('a', pair[0])}{card('b', pair[1])}</div>
          <div className="bm-nav">
            <button className="btn primary" data-testid="bc-pick-a" onClick={() => choose('a')}>I prefer piece 1</button>
            <button className="btn primary" data-testid="bc-pick-b" onClick={() => choose('b')}>I prefer piece 2</button>
            <button className="btn" data-testid="bc-pick-tie" onClick={() => choose('tie')}>No real difference</button>
          </div>
          <p className="muted">Methods and models stay hidden until you look at the results.</p>
        </>
      )}
      <div className="bm-nav">
        <button className="btn" data-testid="bc-back-one" disabled={index === 0} onClick={() => setIndex(Math.max(0, index - 1))}>◀ Previous pair</button>
        <button className="btn" data-testid="bc-results" onClick={() => setShowResults(!showResults)}>{showResults ? 'Hide results' : `Results so far (${mine.length})`}</button>
        <button className="btn" data-testid="bc-export" disabled={!prefs.some((p) => here.has(p.a) && here.has(p.b))} onClick={exportCsv}>Export choices (CSV)</button>
        <button className="btn" onClick={onBack}>Back</button>
      </div>
      {showResults && (
        <table className="bc-table" data-testid="bc-table">
          <thead><tr><th>Method</th><th>Comparisons</th><th>Share of wins</th></tr></thead>
          <tbody>{table.map((r) => <tr key={r.method} data-testid="bc-row"><td>{r.method}</td><td>{r.n}</td><td>{Math.round(r.share * 100)}%</td></tr>)}</tbody>
        </table>
      )}
      {showResults && self.repeats > 0 && <p data-testid="bc-consistency">You gave the same answer on {self.same} of the {self.repeats} pair{self.repeats === 1 ? '' : 's'} you heard twice. Differences between methods smaller than this are not worth much.</p>}
    </div>
  );
}
