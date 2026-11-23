import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ProposalStore, RULE_SETS, ScoreDocument, applyCommand, applyNotation, createScore, createSequentialIds, parseMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { ScriptedProvider, addProposals, askProf, gloriaDemoProvider } from './index';

const nextId = createSequentialIds(9000);
const choirFixture = (): Score => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;

/** S A T B in 2 bars; `bar2` replaces the second bar's lines. */
function satb(bar1: string, bar2: string): Score {
  let s = createScore({
    parts: ['S', 'A', 'T', 'B'].map((id, i) => ({ id, name: ['Soprano', 'Alto', 'Tenor', 'Bass'][i]!, clefs: [id === 'B' ? 'bass' : id === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })),
    measures: 2,
  }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${bar1}\n${bar2}`, { nextId, range: { fromMeasure: 0, toMeasure: 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}
const AB = [{ part: 'A', staff: 0 }, { part: 'B', staff: 0 }];
const bar1 = 'm1\nS: E5w\nA: G4w\nT: C4w\nB: C3w';
const reply = (title: string, notation: string, citations: string[] = []) => ({
  message: 'ok', options: [{ title, explanation: 'e', techniques: citations.map((id) => ({ id, applied: 'x' })), notation: `#allegro 0.2\n${notation}` }],
});

describe('Prof checks every option with the rules', () => {
  it('rejects an option that introduces parallel fifths, retries once with the exact complaint, and accepts the corrected one', async () => {
    const score = satb(bar1, 'm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w');
    const provider = new ScriptedProvider((req) =>
      reply(req.errors ? 'Fixed' : 'Parallel', req.errors ? 'm2\nA: B4w\nB: G2w' : 'm2\nA: A4w\nB: D3w'));
    const r = await askProf({ provider, score, task: 'raise the alto', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, rules: RULE_SETS['chorale-strict']!, library: LIBRARY });
    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[1]!.errors).toEqual(['m2 A/B: parallel fifths (G4-C3 to A4-D3)']);
    expect(r.rejected).toEqual([]);
    expect(r.proposals).toHaveLength(1);
    const checks = r.proposals[0]!.checks!;
    expect(checks.map((c) => c.rule)).toEqual(RULE_SETS['chorale-strict']!.rules.map((x) => x.rule));
    expect(checks.find((c) => c.rule === 'parallel-perfects')!.status).toBe('pass');
  });

  it('reports an option that still breaks a rule after the retry', async () => {
    const score = satb(bar1, 'm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w');
    const provider = new ScriptedProvider(() => reply('Stubborn', 'm2\nA: A4w\nB: D3w'));
    const r = await askProf({ provider, score, task: 'x', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, rules: RULE_SETS['chorale-strict']!, library: LIBRARY });
    expect(r.proposals).toEqual([]);
    expect(r.rejected).toEqual([{ title: 'Stubborn', errors: ['m2 A/B: parallel fifths (G4-C3 to A4-D3)'] }]);
  });

  it('does not blame an option for problems that were already there, and shows the warnings it adds', async () => {
    // Bar 1 to bar 2 already has parallel fifths between A and B.
    const score = satb(bar1, 'm2\nS: D5w\nA: A4w\nT: B3w\nB: D3w');
    const provider = new ScriptedProvider(() => reply('Change the soprano only', 'm2\nA: A4w\nB: D3w'));
    const r = await askProf({ provider, score, task: 'x', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, rules: RULE_SETS['chorale-strict']!, library: LIBRARY });
    expect(r.rejected).toEqual([]);
    expect(r.proposals).toHaveLength(1);
    expect(r.proposals[0]!.checks!.every((c) => c.status === 'pass')).toBe(true);
  });

  it('with no rules, only the bar-length checks apply', async () => {
    const score = satb(bar1, 'm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w');
    const provider = new ScriptedProvider(() => reply('Parallel but unchecked', 'm2\nA: A4w\nB: D3w'));
    const r = await askProf({ provider, score, task: 'x', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId });
    expect(r.proposals).toHaveLength(1);
    expect(r.proposals[0]!.checks).toEqual([]);
  });
});

describe('Prof and the technique library', () => {
  it('offers relevant techniques to the model (from the request and from the problems already in the selection)', async () => {
    const score = satb(bar1, 'm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w');
    const provider = new ScriptedProvider(() => ({ message: 'm', options: [] }));
    const r = await askProf({ provider, score, task: 'add a suspension before the cadence', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, rules: RULE_SETS['chorale-strict']!, library: LIBRARY });
    expect(r.offeredTechniques).toContain('suspension.4-3');
    expect(provider.requests[0]!.techniques).toContain('[suspension.4-3@1]');
    expect(provider.requests[0]!.checks).toContain('Parallel fifths and octaves');
    const parallel = satb(bar1, 'm2\nS: D5w\nA: A4w\nT: B3w\nB: D3w'); // parallel fifths already present
    const again = await askProf({ provider: new ScriptedProvider(() => ({ message: 'm', options: [] })), score: parallel, task: 'improve this', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, rules: RULE_SETS['chorale-strict']!, library: LIBRARY });
    expect(again.offeredTechniques).toContain('voice-leading.avoid-parallel-perfects');
  });

  it('removes citations of techniques that are not in the library, and says so', async () => {
    const score = satb(bar1, 'm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w');
    const provider = new ScriptedProvider(() => reply('Cites', 'm2\nA: B4w', ['suspension.4-3', 'made.up-technique']));
    const r = await askProf({ provider, score, task: 'x', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, library: LIBRARY });
    expect(r.proposals[0]!.techniques.map((t) => t.id)).toEqual(['suspension.4-3']);
    expect(r.unknownCitations).toEqual(['made.up-technique']);
  });

  it('the demo Prof only cites techniques that exist in the library', async () => {
    const score = choirFixture();
    const doc = new ScoreDocument(score);
    const store = new ProposalStore(doc);
    const r = await askProf({
      provider: gloriaDemoProvider(), score, task: 'Rework this', range: { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] },
      nextId, rules: RULE_SETS['chorale-lenient']!, library: LIBRARY,
    });
    expect(r.unknownCitations).toEqual([]);
    expect(r.offeredTechniques.length).toBeGreaterThan(0);
    const ids = addProposals(store, r);
    expect(ids.length).toBe(3);
    for (const p of store.proposals) expect(p.checks.length).toBe(RULE_SETS['chorale-lenient']!.rules.length);
  });
});

describe('Prof and passages', () => {
  const par = () => new ScriptedProvider(() => reply('Parallel', 'm2\nA: A4w\nB: D3w'));
  const withPassage = (score: Score, style: string, techniques: string[] = [], notes = ''): Score => {
    const all = score.parts.map((p) => ({ part: p.id, staff: 0 }));
    return applyCommand(score, { type: 'addPassage', passage: {
      id: 'g1', title: 'Bridge', range: { fromMeasureId: score.measures[1]!.id, toMeasureId: score.measures[1]!.id, staves: all },
      style, techniques, notes, status: 'open', decisions: [], createdAt: '2026-11-23T10:00:00.000Z', updatedAt: '2026-11-23T10:00:00.000Z',
    } });
  };
  const base = () => satb(bar1, 'm2\nS: D5w\nA: E4w\nT: B3w\nB: C3w');
  const SETTINGS = { minLevel: 1, overrides: {} };

  it('checks each option under the style of the passage it is in: parallel fifths are refused in a baroque passage and allowed in a jazz one', async () => {
    const baroque = withPassage(base(), 'baroque');
    const p1 = par();
    const r1 = await askProf({ provider: p1, score: baroque, task: 'raise the alto', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, settings: SETTINGS, library: LIBRARY });
    expect(p1.requests[0]!.style).toBe('baroque');
    expect(p1.requests).toHaveLength(2); // the one retry
    expect(r1.proposals).toEqual([]);

    const jazz = withPassage(base(), 'jazz');
    const p2 = par();
    const r2 = await askProf({ provider: p2, score: jazz, task: 'raise the alto', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, settings: SETTINGS, library: LIBRARY });
    expect(p2.requests).toHaveLength(1);
    expect(r2.proposals).toHaveLength(1);
  });

  it('always offers techniques pinned to the passage, and passes the composer\'s notes to the model', async () => {
    const s = withPassage(base(), 'baroque', ['accompaniment.alberti-bass'], 'Keep the bass moving; no suspensions here.');
    const provider = new ScriptedProvider(() => reply('Same', 'm2\nA: E4w'));
    const r = await askProf({ provider, score: s, task: 'make this better', range: { fromMeasure: 1, toMeasure: 1, staves: AB }, nextId, settings: SETTINGS, library: LIBRARY });
    expect(r.offeredTechniques[0]).toBe('accompaniment.alberti-bass');
    expect(provider.requests[0]!.techniques).toContain('[accompaniment.alberti-bass@');
    expect(provider.requests[0]!.notes).toEqual(['Bridge: Keep the bass moving; no suspensions here.']);
  });

  it('tells the model when the style changes inside the selection', async () => {
    const s = withPassage(base(), 'jazz');
    const provider = new ScriptedProvider(() => reply('Same', 'm2\nA: E4w'));
    await askProf({ provider, score: s, task: 'tidy', range: { fromMeasure: 0, toMeasure: 1, staves: AB }, nextId, settings: SETTINGS, library: LIBRARY });
    expect(provider.requests[0]!.style).toBe('common-practice / jazz');
    expect(provider.requests[0]!.checks!.join('\n')).toContain('The style changes within this selection');
  });
});
