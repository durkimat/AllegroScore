import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ProposalStore, ScoreDocument, createSequentialIds, parseMusicXml, voiceKey } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { ScriptedProvider, addProposals, askProf, gloriaDemoProvider } from './index';

const choir = () => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const range = { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] };
const S1 = voiceKey({ part: 'S1', staff: 0, voice: 1 });

describe('askProf with the Gloria demo provider', () => {
  it('turns three scripted options into validated proposals that can be previewed and accepted', async () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    const r = await askProf({ provider: gloriaDemoProvider(), score: doc.score, task: 'Rework this', range, nextId: createSequentialIds(9000) });
    expect(r.rejected).toEqual([]);
    expect(r.proposals.map((p) => p.title)).toEqual(['Passing notes', 'Suspension (4-3)', 'Smoother contour']);
    const ids = addProposals(store, r);
    expect(ids).toEqual(['A', 'B', 'C']);
    expect(store.get('B').techniques[0]!.id).toBe('suspension.4-3');
    expect(store.get('A').preview.measures[4]!.voices[S1]).toHaveLength(5);
    store.accept('C');
    expect(doc.score.measures[4]!.voices[S1]!.map((e) => e.pitches[0]!.step)).toEqual(['D', 'F']);
    expect(doc.score.measures[5]!.voices[S1]![1]!.lyrics[1]).toEqual({ text: 'a', syllabic: 'end' });
  });

  it('declines politely for selections it has no answer for', async () => {
    const r = await askProf({
      provider: gloriaDemoProvider(),
      score: choir(),
      task: 'Rework this',
      range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'B1', staff: 0 }] },
      nextId: createSequentialIds(9000),
    });
    expect(r.proposals).toEqual([]);
    expect(r.message).toMatch(/demo answer/);
  });
});

describe('askProf retry loop', () => {
  const good = '#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-}\nm6\nS1: E5h{-ri-} C#5h{-a}';
  const bad = '#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-} C5q\nm6\nS1: E5h{-ri-} C#5h{-a}'; // bar 5 is 5 beats
  const short = '#allegro 0.2\nm5\nS1: D5h{-o} F#5q{Glo-}\nm6\nS1: E5h{-ri-} C#5h{-a}'; // bar 5 is 3 beats

  it('retries once with the validator errors and accepts the corrected option', async () => {
    const provider = new ScriptedProvider((req) => ({
      message: req.errors ? 'fixed' : 'first try',
      options: [{ title: 'Smoother', explanation: '', techniques: [], notation: req.errors ? good : bad }],
    }));
    const r = await askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000) });
    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[1]!.errors).toHaveLength(1);
    expect(provider.requests[1]!.errors![0]).toContain('m5 S1: duration 5 beats (quarter=1), expected 4');
    expect(provider.requests[1]!.errors![0]).toContain('Running total of your line: D5h=2 F#5h=4 C5q=5');
    expect(provider.requests[1]!.previous).toBe(bad);
    expect(r.proposals).toHaveLength(1);
    expect(r.rejected).toEqual([]);
  });

  it('completes a bar that is merely too short with a rest, without asking the model again, and says so', async () => {
    const provider = new ScriptedProvider(() => ({ message: 'm', options: [{ title: 'Short', explanation: 'A line.', techniques: [], notation: short }] }));
    const r = await askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000) });
    expect(provider.requests).toHaveLength(1);
    expect(r.rejected).toEqual([]);
    expect(r.proposals).toHaveLength(1);
    expect(r.proposals[0]!.explanation).toContain('rests were added to fill the bar');
    expect(provider.requests[0]!.bars![0]).toBe('Bar 5: 4/4, every voice must total exactly 4 quarter-note beats');
  });

  it('reports an option that still fails after the retry instead of showing it', async () => {
    const provider = new ScriptedProvider(() => ({ message: 'm', options: [{ title: 'Broken', explanation: '', techniques: [], notation: bad }] }));
    const r = await askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000) });
    expect(provider.requests).toHaveLength(2); // exactly one retry
    expect(r.proposals).toEqual([]);
    expect(r.rejected).toEqual([{ title: 'Broken', errors: ['m5 S1: duration 5 beats (quarter=1), expected 4'] }]);
  });

  it('rejects an option that edits outside the selection, with the guard message', async () => {
    const provider = new ScriptedProvider(() => ({ message: 'm', options: [{ title: 'Greedy', explanation: '', techniques: [], notation: '#allegro 0.2\nm1\nS1: C5w' }] }));
    const r = await askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000) });
    expect(r.rejected[0]!.errors).toEqual(['m1: outside the selected range m5-m6; do not change other bars']);
  });
});

describe('askProf with several regions', () => {
  // Soprano 1 bar 5 and Alto 1 bar 6 are two separate places to work on; everything else is context.
  const regions = [
    { fromMeasure: 4, toMeasure: 4, staves: [{ part: 'S1', staff: 0 }] },
    { fromMeasure: 5, toMeasure: 5, staves: [{ part: 'A1', staff: 0 }] },
  ];
  const s = choir();
  const lineOf = (notation: string, bar: number, label: string) => notation.split(/\n(?=m\d+\n)/).find((b) => b.startsWith(`m${bar}\n`))?.split('\n').find((l) => l.startsWith(`${label}:`)) ?? '';

  it('is told every place it may change and sends the bounding box as context', async () => {
    const provider = new ScriptedProvider(() => ({ message: 'ok', options: [] }));
    await askProf({ provider, score: s, task: 'make these more singable', range: regions[0]!, regions, nextId: createSequentialIds(9000) });
    const req = provider.requests[0]!;
    expect(req.scope).toMatch(/Change only these places: .*bar 5.*bar 6/);
    expect(req.notation).toContain('S1:');
    expect(req.notation).toContain('A1:');
    expect(req.notation).not.toContain('T1:'); // staves that are in no region stay out of the context
  });

  it('accepts an option that changes only the regions, with the bounding box as the proposal range', async () => {
    const provider = new ScriptedProvider(() => ({ message: 'ok', options: [{ title: 'Both', explanation: '', techniques: [], notation: '#allegro 0.2\nm5\nS1: D5h F#5h\nm6\nA1: A4h E4h' }] }));
    const r = await askProf({ provider, score: s, task: 'x', range: regions[0]!, regions, nextId: createSequentialIds(9000) });
    expect(r.rejected).toEqual([]);
    expect(r.proposals).toHaveLength(1);
    expect(r.proposals[0]!.range).toEqual({ fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }, { part: 'A1', staff: 0 }] });
  });

  it('rejects an option that changes a bar or staff outside the regions, and says where', async () => {
    const provider = new ScriptedProvider(() => ({ message: 'ok', options: [{ title: 'Too much', explanation: '', techniques: [], notation: '#allegro 0.2\nm5\nS1: D5h F#5h\nA1: C5w' }] })); // A1 bar 5 is not a region
    const r = await askProf({ provider, score: s, task: 'x', range: regions[0]!, regions, nextId: createSequentialIds(9000) });
    expect(r.proposals).toEqual([]);
    expect(r.rejected[0]!.errors.join(' ')).toMatch(/m5 A1: this bar and staff are outside the regions/);
  });

  it('lets unchanged context be written out', async () => {
    const provider = new ScriptedProvider((req) => ({
      message: 'ok',
      options: [{ title: 'With context', explanation: '', techniques: [], notation: `#allegro 0.2\nm5\nS1: D5h F#5h\n${lineOf(req.notation, 5, 'A1')}\nm6\nA1: A4h E4h` }],
    }));
    const r = await askProf({ provider, score: s, task: 'x', range: regions[0]!, regions, nextId: createSequentialIds(9000) });
    expect(lineOf(provider.requests[0]!.notation, 5, 'A1')).toMatch(/^A1:/);
    expect(r.rejected).toEqual([]);
    expect(r.proposals).toHaveLength(1);
  });
});

describe('progress and cancelling', () => {
  const good = '#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-}\nm6\nS1: E5h{-ri-} C#5h{-a}';
  it('says what it is doing as it goes', async () => {
    const notes: string[] = [];
    const provider = new ScriptedProvider(() => ({ message: 'ok', options: [{ title: 'Smoother', explanation: '', techniques: [], notation: good }] }));
    await askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000), onProgress: (n) => notes.push(n) });
    expect(notes[0]).toBe('Asking the model…');
    expect(notes.some((n) => /Checking 1 option against the theory rules/.test(n))).toBe(true);
  });

  it('announces a retry for an option that breaks the checks', async () => {
    const notes: string[] = [];
    const bad = '#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-} C5q\nm6\nS1: E5h{-ri-} C#5h{-a}'; // bar 5 is 5 beats
    const provider = new ScriptedProvider((req) => ({ message: 'ok', options: [{ title: 'Bad', explanation: '', techniques: [], notation: req.errors ? good : bad }] }));
    await askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000), onProgress: (n) => notes.push(n) });
    expect(notes.some((n) => /"Bad" broke 1 check: asking again/.test(n))).toBe(true);
  });

  it('stops when cancelled, without asking again', async () => {
    const ctrl = new AbortController();
    const bad = '#allegro 0.2\nm5\nS1: D5h{-o} F#5h{Glo-} C5q\nm6\nS1: E5h{-ri-} C#5h{-a}';
    const provider = new ScriptedProvider(() => { ctrl.abort(); return { message: 'ok', options: [{ title: 'Bad', explanation: '', techniques: [], notation: bad }] }; });
    await expect(askProf({ provider, score: choir(), task: 'x', range, nextId: createSequentialIds(9000), signal: ctrl.signal })).rejects.toThrow('Cancelled');
    expect(provider.requests).toHaveLength(1);
  });
});

describe('options that fail the checks', () => {
  const two = { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }, { part: 'A1', staff: 0 }] };
  // soprano and alto move in parallel fifths from bar 5 to bar 6
  const fifths = '#allegro 0.2\nm5\nS1: D5w\nA1: G4w\nm6\nS1: E5w\nA1: A4w';
  // the same twice over: more parallels, so a worse retry
  const worse = '#allegro 0.2\nm5\nS1: D5h E5h\nA1: G4h A4h\nm6\nS1: F#5h G5h\nA1: B4h C#5h';
  const rules = { id: 't', name: 't', rules: [{ rule: 'parallel-perfects' as const, severity: 'error' as const }] };
  const option = (notation: string, techniques: { id: string; applied: string }[] = []) => ({ message: 'm', options: [{ title: 'Fifths', explanation: 'x', techniques, notation }] });

  it('can still be heard, and the version with fewer errors is the one kept, whichever attempt it was', async () => {
    const run = async (first: string, retry: string) => (await askProf({ provider: new ScriptedProvider((req) => option(req.errors ? retry : first)), score: choir(), task: 'x', range: two, nextId: createSequentialIds(9000), rules, repair: false })).rejected;
    // each attempt measured on its own (given as both the first answer and the retry)
    const [aloneA, aloneB] = [(await run(fifths, fifths))[0]!, (await run(worse, worse))[0]!];
    expect(aloneA.errors.length).not.toBe(aloneB.errors.length);
    const fewer = aloneA.errors.length < aloneB.errors.length ? aloneA : aloneB;
    for (const rejected of [await run(fifths, worse), await run(worse, fifths)]) {
      expect(rejected).toHaveLength(1);
      expect(rejected[0]!.errors).toEqual(fewer.errors);
      expect(rejected[0]!.playable?.checks.find((c) => c.rule === 'parallel-perfects')).toMatchObject({ status: 'error', messages: fewer.errors });
    }
    const store = new ProposalStore(new ScoreDocument(choir()));
    expect(store.add({ ...fewer.playable!, id: 'A' }).preview.measures[4]!.voices[S1]!.length).toBeGreaterThan(0);
  });

  it('has nothing to play when the notes could never be read', async () => {
    const provider = new ScriptedProvider(() => option('#allegro 0.2\nm5\nS1: D5w D5w'));
    const r = await askProf({ provider, score: choir(), task: 'x', range: two, nextId: createSequentialIds(9000), rules });
    expect(r.rejected[0]?.playable).toBeUndefined();
  });

  it('does not let a cited technique overrule the composer\'s own setting for a rule', async () => {
    const technique = LIBRARY.find((t) => t.constraints.some((c) => c.rule === 'parallel-perfects' && c.severity === 'error'))!;
    const cite = [{ id: technique.id, applied: '' }];
    const ask = (override: 'default' | 'warning' | 'off') => askProf({ provider: new ScriptedProvider(() => option(fifths, cite)), score: choir(), task: 'x', range: two, nextId: createSequentialIds(9000), library: LIBRARY, repair: false, settings: { minLevel: 1, overrides: override === 'default' ? {} : { 'parallel-perfects': override } } });
    expect((await ask('default')).proposals).toEqual([]);
    for (const mine of ['warning', 'off'] as const) {
      const r = await ask(mine);
      expect(r.rejected.flatMap((x) => x.errors.filter((e) => /parallel/.test(e))), mine).toEqual([]);
    }
  });
});
