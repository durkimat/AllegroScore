import { benchmarkSets, loadSet, saveSet, setLabel } from './benchmark';

/** Which set of benchmark pieces is being listened to: each folder under benchmarks/ with a manifest. */
export function chosenSet(keys: string[]): string | undefined {
  const sets = benchmarkSets(keys);
  const saved = loadSet();
  return saved && sets.includes(saved) ? saved : sets[0];
}

export function BenchmarkSetPicker({ keys, value, testId, onChange }: { keys: string[]; value: string; testId: string; onChange: (key: string) => void }) {
  if (keys.length < 2) return null;
  return (
    <label className="bm-set">Set of pieces{' '}
      <select data-testid={testId} value={value} onChange={(e) => { saveSet(e.target.value); onChange(e.target.value); }}>
        {benchmarkSets(keys).map((k) => <option key={k} value={k}>{setLabel(k)}</option>)}
      </select>
    </label>
  );
}
