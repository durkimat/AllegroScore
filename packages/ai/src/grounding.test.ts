import { describe, expect, it } from 'vitest';
import { analyse, applyCommand, applyNotation, createScore, createSequentialIds } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { LIBRARY } from '@allegroscore/techniques';
import { ScriptedProvider, askProf, groundingTags } from './index';

const nextId = createSequentialIds(9000);
function choir(body: string, bars: number): Score {
  const s = createScore({ parts: ['S', 'A', 'T', 'B'].map((id, i) => ({ id, name: ['Soprano', 'Alto', 'Tenor', 'Bass'][i]!, clefs: [id === 'B' ? 'bass' : id === 'T' ? 'treble8vb' : 'treble'] as never, sound: 'choir' })), measures: bars }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\n${body}`, { nextId, range: { fromMeasure: 0, toMeasure: bars - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const ALL = ['S', 'A', 'T', 'B'].map((part) => ({ part, staff: 0 }));
// I - V - I with the soprano ending the phrase on the tonic
const cadence = 'm1\nS: E5h D5h\nA: C5h B4h\nT: G4h G4h\nB: C3h G2h\nm2\nS: C5w\nA: E4w\nT: G4w\nB: C3w';
const reply = (notation: string, ids: string[] = []) => ({ message: 'ok', options: [{ title: 'T', explanation: 'e', techniques: ids.map((id) => ({ id, applied: 'x' })), notation: `#allegro 0.2\n${notation}` }] });

describe('library grounding', () => {
  it('derives retrieval tags from the music: a cadence, a suspension, leaps, and what the rules found', () => {
    const a = analyse(choir(cadence, 2), { fromMeasure: 0, toMeasure: 1 });
    const tags = groundingTags(a, [], 'make it better');
    expect(tags).toEqual(expect.arrayContaining(['cadence', 'authentic', 'dominant']));
    expect(groundingTags(undefined, [{ code: 'parallel-perfects' } as never, { code: 'leading-tone' } as never], 'x')).toEqual(expect.arrayContaining(['parallel', 'voice-leading', 'leading-tone']));
    expect(groundingTags(undefined, [], 'Harmonise this')).toEqual(expect.arrayContaining(['harmonise', 'chorale']));
  });

  it('puts the engine analysis, the rule explanations and techniques chosen from the music into the request', async () => {
    const provider = new ScriptedProvider(() => reply('m2\nS: C5w'));
    await askProf({ provider, score: choir(cadence, 2), task: 'Rework this', range: { fromMeasure: 1, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] }, nextId, settings: { minLevel: 1, overrides: {} }, library: LIBRARY });
    const req = provider.requests[0]!;
    expect(req.analysis!.join('\n')).toContain('Harmony: m1 beat 1 C (I); m1 beat 3 G (V); m2 beat 1 C (I)');
    expect(req.analysis!.join('\n')).toContain('authentic');
    expect(req.checks!.join('\n')).toContain('Two voices should not move in the same direction from one perfect fifth');
    expect(req.techniques.some((t: string) => t.startsWith('[harmony.cadence.authentic@'))).toBe(true); // chosen because the music has an authentic cadence, not because the request says "cadence"
  });

  it('plain mode asks the bare question: no analysis, rules, techniques or style text', async () => {
    const provider = new ScriptedProvider(() => reply('m2\nS: C5w'));
    await askProf({ provider, score: choir(cadence, 2), task: 'Rework this', range: { fromMeasure: 1, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] }, nextId, settings: { minLevel: 1, overrides: {} }, library: LIBRARY, grounding: false });
    const req = provider.requests[0]!;
    expect(req.analysis).toBeUndefined();
    expect(req.checks).toBeUndefined();
    expect(req.techniques).toBeUndefined();
    expect(req.style).toBeUndefined();
  });

  it('checks a cited technique with the rules its entry names, even in a style where they are off', async () => {
    // jazz switches the leading-tone rules off; the technique brings them back
    const score = applyCommand(choir(cadence, 2), { type: 'setStyle', style: 'jazz' });
    const doubled = 'm1\nS: E5h B4h\nA: C5h B3h\nT: G4h G3h\nB: C3h G2h'; // B doubled in beat 3 (soprano and alto): a doubled leading tone
    const settings = { minLevel: 1, overrides: {} };
    const range = { fromMeasure: 0, toMeasure: 0, staves: ALL };
    const withoutTechnique = new ScriptedProvider(() => reply(doubled));
    const free = await askProf({ provider: withoutTechnique, score, task: 'Rework this', range, nextId, settings, library: LIBRARY });
    expect(free.proposals).toHaveLength(1);
    // citing a technique that carries the leading-tone check: now it is rejected (errors need severity "error"; this technique's check is a warning, so it passes with a report line)
    const cites = new ScriptedProvider(() => reply(doubled, ['melody.leading-tone-resolution']));
    const r = await askProf({ provider: cites, score, task: 'Rework this', range, nextId, settings, library: LIBRARY });
    expect(r.proposals).toHaveLength(1);
    const line = r.proposals[0]!.checks.find((c) => c.rule === 'doubled-leading-tone');
    expect(line).toMatchObject({ status: 'warning' });
    expect(line!.label).toMatch(/^Technique: /);
  });

  it('rejects an option whose cited technique requires a rule at error severity that it breaks', async () => {
    const score = applyCommand(choir(cadence, 2), { type: 'setStyle', style: 'jazz' }); // parallel perfects are not checked in jazz
    const range = { fromMeasure: 0, toMeasure: 0, staves: ALL };
    // alto and bass: G4/C3 (fifth... 19 semitones) to A4/D3 (fifth): parallel fifths
    const pf = 'm1\nS: E5h F5h\nA: G4h A4h\nT: C4h C4h\nB: C3h D3h';
    const settings = { minLevel: 1, overrides: {} };
    const free = await askProf({ provider: new ScriptedProvider(() => reply(pf)), score, task: 'Rework this', range, nextId, settings, library: LIBRARY });
    expect(free.proposals).toHaveLength(1); // jazz: no parallel check
    const cited = new ScriptedProvider(() => reply(pf, ['voice-leading.avoid-parallel-perfects']));
    const r = await askProf({ provider: cited, score, task: 'Rework this', range, nextId, settings, library: LIBRARY });
    expect(r.proposals).toEqual([]);
    expect(r.rejected[0]!.errors[0]).toMatch(/parallel fifths.*required by the technique you cited/);
    expect(cited.requests[1]!.errors![0]).toMatch(/required by the technique/);
  });
});
