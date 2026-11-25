import { useEffect, useMemo, useRef, useState } from 'react';
import { Player, buildPlayback } from '@allegroscore/audio';
import { QUESTIONS, buildSession, controlScore, listeningControls, listeningPairs, sessionCounts, stimulusScore, summarise } from '@allegroscore/techniques';
import type { Answers, SessionResult, Stimulus, TrialResult } from '@allegroscore/techniques';
import { BenchmarkReview, hasBenchmark } from './BenchmarkReview';
import { BenchmarkCompare } from './BenchmarkCompare';
import type { AppModel } from './model';

const STORE = 'allegroscore.listening.v1';

export function loadResults(): SessionResult[] {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as SessionResult[]) : [];
  } catch {
    return [];
  }
}
function saveResults(rs: SessionResult[]): void {
  localStorage.setItem(STORE, JSON.stringify(rs));
}

/** Two buttons that play version A and version B (each with its own transport, one at a time). */
function PlayAB({ a, b }: { a: Stimulus; b: Stimulus }) {
  const player = useRef<Player | undefined>(undefined);
  const [playing, setPlaying] = useState<'A' | 'B' | null>(null);
  const [heard, setHeard] = useState({ A: false, B: false });
  useEffect(() => {
    player.current = new Player();
    const p = player.current;
    const off = p.subscribe(() => { if (p.state === 'stopped') setPlaying(null); });
    return () => { off?.(); p.stop(); };
  }, []);
  const play = async (which: 'A' | 'B') => {
    const p = player.current!;
    if (playing === which) { p.stop(); setPlaying(null); return; }
    p.load(buildPlayback(stimulusScore(which === 'A' ? a : b)));
    setPlaying(which);
    setHeard((h) => ({ ...h, [which]: true }));
    await p.play();
  };
  return (
    <div className="lt-play">
      {(['A', 'B'] as const).map((w) => (
        <button key={w} className="btn" data-testid={`lt-play-${w}`} onClick={() => void play(w)}>{playing === w ? `Stop ${w}` : `Play ${w}`}{heard[w] ? ' ✓' : ''}</button>
      ))}
    </div>
  );
}

export function ListeningTest({ model, onClose }: { model: AppModel; onClose: () => void }) {
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const session = useMemo(() => buildSession(seed), [seed]);
  const [step, setStep] = useState(-1); // -1 intro, 0..n-1 trials, n done
  const [done, setDone] = useState<TrialResult[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [results, setResults] = useState<SessionResult[]>(loadResults);
  const [view, setView] = useState<'test' | 'results' | 'benchmark' | 'compare'>('test');
  const trial = session.trials[step];

  const pair = trial?.kind === 'pair' ? listeningPairs().find((p) => p.id === trial.id) : undefined;
  const control = trial?.kind === 'control' ? listeningControls().find((c) => c.id === trial.id) : undefined;
  // a flipped pair is played with its versions swapped; answers are stored as heard
  const [a, b] = pair ? (trial!.flipped ? [pair.b, pair.a] : [pair.a, pair.b]) : control ? [control.a, control.b] : [undefined, undefined];
  const complete = pair ? QUESTIONS.every((q) => answers[q.id] !== undefined) : control ? answers['answer'] !== undefined : false;

  const next = () => {
    const r: TrialResult = { kind: trial!.kind, id: trial!.id, flipped: trial!.flipped, answers };
    const all = [...done, r];
    setDone(all);
    setAnswers({});
    if (step + 1 >= session.trials.length) {
      const result: SessionResult = { session: session.id, participant: 'local', at: new Date().toISOString(), trials: all };
      const rs = [...results, result];
      saveResults(rs);
      setResults(rs);
    }
    setStep(step + 1);
  };

  const finished = step >= session.trials.length;
  const last = finished ? results.at(-1) : undefined;

  if (view === 'compare') return <BenchmarkCompare model={model} onBack={() => setView('test')} />;
  if (view === 'benchmark') return <BenchmarkReview model={model} onClose={onClose} onBack={() => setView('test')} />;
  if (view === 'results') return <ResultsView results={results} onBack={() => setView('test')} onClear={() => { saveResults([]); setResults([]); }} />;

  return (
    <div className="lt" data-testid="listening">
      {step === -1 && (
        <>
          <p>You will hear {session.trials.length} short pairs of phrases. After each pair, answer a few quick questions. It takes about five minutes. Use headphones if you can, and there are no wrong answers except in the few check questions.</p>
          <button className="btn primary" data-testid="lt-start" onClick={() => setStep(0)}>Start</button>
          <button className="btn" data-testid="lt-results" onClick={() => setView('results')}>Results so far ({results.length})</button>
          {hasBenchmark && <button className="btn" data-testid="lt-compare" title="Hear two pieces that answer the same request and say which you would rather hear again: steadier than scoring each one" onClick={() => setView('compare')}>Which do you prefer? (pairs)…</button>}
          {hasBenchmark && <button className="btn" data-testid="lt-benchmark" title="Listen to the pieces Prof and Claude wrote for the quality benchmark, one after another, and rate them" onClick={() => setView('benchmark')}>Compare Prof's pieces…</button>}
        </>
      )}
      {trial && a && b && (
        <>
          <p className="muted">Pair {step + 1} of {session.trials.length}</p>
          <PlayAB key={step} a={a} b={b} />
          {pair && QUESTIONS.map((q) => (
            <fieldset key={q.id} className="lt-q">
              <legend>{q.prompt}</legend>
              {q.type === 'choice' && q.options!.map((o) => (
                <label key={o.id}><input type="radio" name={q.id} data-testid={`lt-${q.id}-${o.id}`} checked={answers[q.id] === o.id} onChange={() => setAnswers({ ...answers, [q.id]: o.id })} /> {o.label}</label>
              ))}
              {q.type === 'scale' && [1, 2, 3, 4, 5].map((n) => (
                <label key={n}><input type="radio" name={q.id} data-testid={`lt-${q.id}-${n}`} checked={answers[q.id] === n} onChange={() => setAnswers({ ...answers, [q.id]: n })} /> {n}</label>
              ))}
            </fieldset>
          ))}
          {control && (
            <fieldset className="lt-q">
              <legend>{control.question}</legend>
              {control.options.map((o) => (
                <label key={o.id}><input type="radio" name="answer" data-testid={`lt-answer-${o.id}`} checked={answers['answer'] === o.id} onChange={() => setAnswers({ answer: o.id })} /> {o.label}</label>
              ))}
            </fieldset>
          )}
          <button className="btn primary" data-testid="lt-next" disabled={!complete} onClick={next}>{step + 1 === session.trials.length ? 'Finish' : 'Next'}</button>
        </>
      )}
      {finished && last && (
        <>
          <p data-testid="lt-done">Thank you. {sessionCounts(last) ? 'Your answers were saved and will be counted.' : `Your answers were saved but will not be counted: you got ${controlScore(last).passed} of ${controlScore(last).asked} check questions right.`}</p>
          <button className="btn" data-testid="lt-results" onClick={() => setView('results')}>See results so far</button>
          <button className="btn" onClick={onClose}>Close</button>
        </>
      )}
    </div>
  );
}

function ResultsView({ results, onBack, onClear }: { results: SessionResult[]; onBack: () => void; onClear: () => void }) {
  const summary = summarise(results);
  const counted = results.filter(sessionCounts).length;
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'allegroscore-listening-results.json';
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="lt" data-testid="lt-results-view">
      <p>{results.length} sessions saved, {counted} counted (passed every check question). Predictions need at least 5 counted answers before they are judged.</p>
      <table className="lt-table">
        <thead><tr><th>Pair</th><th>n</th><th>Prediction</th><th>Share who agreed</th><th>Verdict</th></tr></thead>
        <tbody>
          {summary.flatMap((s) => s.claims.map((c, i) => (
            <tr key={`${s.pair}-${c.question}-${i}`}>
              <td>{s.pair}</td><td>{s.responses}</td><td title={c.from}>{c.question}: {c.expect}</td><td>{Math.round(c.share * 100)}%</td><td>{c.verdict}</td>
            </tr>
          )))}
        </tbody>
      </table>
      <button className="btn" data-testid="lt-export" onClick={exportJson}>Export JSON</button>
      <button className="btn" onClick={onClear}>Clear saved results</button>
      <button className="btn" onClick={onBack}>Back</button>
    </div>
  );
}
