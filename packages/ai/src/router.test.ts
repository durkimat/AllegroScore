import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { RoutedProvider, ScriptedProvider, askProf, chooseTier } from './index';
import type { TaskInfo } from './index';

const info = (over: Partial<TaskInfo>): TaskInfo => ({ text: 'Rework this', bars: 1, staves: 1, empty: false, quality: 'auto', ...over });

describe('chooseTier', () => {
  it('uses the fast model for questions, checks and small focused changes', () => {
    expect(chooseTier(info({ text: 'Explain' })).tier).toBe('fast');
    expect(chooseTier(info({ text: 'Check for problems', bars: 8, staves: 4 })).tier).toBe('fast');
    expect(chooseTier(info({ text: 'Why is this a tritone?' })).tier).toBe('fast');
    expect(chooseTier(info({ text: 'Rework this', bars: 2, staves: 1 })).tier).toBe('fast');
    expect(chooseTier(info({ text: 'Give me options', bars: 1, staves: 2 })).tier).toBe('fast');
  });
  it('uses the strong model for writing new music, large selections and several voices', () => {
    expect(chooseTier(info({ text: 'Fill empty bars', bars: 4, staves: 1, empty: true })).tier).toBe('strong');
    expect(chooseTier(info({ text: 'Rework this', bars: 4, staves: 2 })).tier).toBe('strong');
    expect(chooseTier(info({ text: 'Rework this', bars: 1, staves: 3 })).tier).toBe('strong');
    expect(chooseTier(info({ text: 'Harmonise', bars: 2, staves: 2 })).tier).toBe('strong');
    expect(chooseTier(info({ text: 'Explain how to harmonise this', bars: 2, staves: 2 })).tier).toBe('strong'); // composing words win over a question opener
  });
  it('honours the user: quick never uses the strong model, careful always does, and a reason is always given', () => {
    expect(chooseTier(info({ text: 'Harmonise', bars: 8, staves: 4, empty: true, quality: 'quick' }))).toEqual({ tier: 'fast', reason: 'Quick mode' });
    expect(chooseTier(info({ text: 'Explain', quality: 'careful' }))).toEqual({ tier: 'strong', reason: 'Careful mode' });
    expect(chooseTier(info({ text: 'Fill empty bars', bars: 4, empty: true })).reason).toMatch(/new music/);
  });
});

const nextId = createSequentialIds(9000);
function twoBars(): Score {
  const s = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }], measures: 2 }, createSequentialIds());
  const r = applyNotation(s, '#allegro 0.2\nm1\nS: C5w\nm2\nS: D5w', { nextId, range: { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] } });
  return applyCommand(s, { type: 'batch', commands: r.commands });
}
const range = { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S', staff: 0 }] };
const good = { message: 'ok', options: [{ title: 'Fine', explanation: 'e', techniques: [], notation: '#allegro 0.2\nm1\nS: E5w\nm2\nS: F5w' }] };
const bad = { message: 'bad', options: [{ title: 'Broken', explanation: 'e', techniques: [], notation: '#allegro 0.2\nm1\nS: E5w C5q\nm2\nS: F5w' }] };

describe('routing in askProf', () => {
  it('sends easy requests to the fast model only, and says why', async () => {
    const fast = new ScriptedProvider(() => good);
    const strong = new ScriptedProvider(() => good);
    const r = await askProf({ provider: new RoutedProvider(fast, strong), score: twoBars(), task: 'Rework this', range, nextId });
    expect(fast.requests).toHaveLength(1);
    expect(fast.requests[0]!.tier).toBe('fast');
    expect(strong.requests).toHaveLength(0);
    expect(r).toMatchObject({ tier: 'fast', escalated: false });
    expect(r.proposals).toHaveLength(1);
  });

  it('sends hard requests straight to the strong model', async () => {
    const fast = new ScriptedProvider(() => good);
    const strong = new ScriptedProvider(() => good);
    const r = await askProf({ provider: new RoutedProvider(fast, strong), score: twoBars(), task: 'Rework this', range, nextId, quality: 'careful' });
    expect(fast.requests).toHaveLength(0);
    expect(strong.requests[0]!.tier).toBe('strong');
    expect(r).toMatchObject({ tier: 'strong', tierReason: 'Careful mode', escalated: false });
  });

  it('asks the strong model when the fast one cannot make it work, and keeps the fast answer if the strong one fails too', async () => {
    const fast = new ScriptedProvider(() => bad);
    const strong = new ScriptedProvider(() => good);
    const r = await askProf({ provider: new RoutedProvider(fast, strong), score: twoBars(), task: 'Rework this', range, nextId });
    expect(fast.requests).toHaveLength(2); // first try plus the validator retry
    expect(strong.requests).toHaveLength(1);
    expect(r).toMatchObject({ tier: 'strong', escalated: true });
    expect(r.tierReason).toMatch(/fast model could not/);
    expect(r.proposals).toHaveLength(1);

    const broken = new ScriptedProvider(() => { throw new Error('strong model unavailable'); });
    const r2 = await askProf({ provider: new RoutedProvider(new ScriptedProvider(() => bad), broken), score: twoBars(), task: 'Rework this', range, nextId });
    expect(r2.escalated).toBe(false);
    expect(r2.rejected).toHaveLength(1);
    await expect(askProf({ provider: new RoutedProvider(broken, broken), score: twoBars(), task: 'Rework this', range, nextId })).rejects.toThrow(/unavailable/);
  });

  it('also escalates when the fast model errors out (a cut-off or empty reply)', async () => {
    const fast = new ScriptedProvider(() => { throw new Error('The model reply was cut off'); });
    const strong = new ScriptedProvider(() => good);
    const r = await askProf({ provider: new RoutedProvider(fast, strong), score: twoBars(), task: 'Rework this', range, nextId });
    expect(r.escalated).toBe(true);
    expect(r.proposals).toHaveLength(1);
  });

  it('quick mode never escalates, and a plain single provider ignores tiers (no second call)', async () => {
    const fast = new ScriptedProvider(() => bad);
    const strong = new ScriptedProvider(() => good);
    const r = await askProf({ provider: new RoutedProvider(fast, strong), score: twoBars(), task: 'Rework this', range, nextId, quality: 'quick' });
    expect(strong.requests).toHaveLength(0);
    expect(r.proposals).toEqual([]);
    const single = new ScriptedProvider(() => bad);
    const r2 = await askProf({ provider: single, score: twoBars(), task: 'Rework this', range, nextId });
    expect(single.requests).toHaveLength(2);
    expect(r2).toMatchObject({ escalated: false, tier: 'fast', tierReason: 'single model' });
  });

  it('a question with no options is an answer, not a failure', async () => {
    const fast = new ScriptedProvider(() => ({ message: 'This is a tritone.', options: [] }));
    const strong = new ScriptedProvider(() => good);
    const r = await askProf({ provider: new RoutedProvider(fast, strong), score: twoBars(), task: 'Explain', range, nextId });
    expect(strong.requests).toHaveLength(0);
    expect(r.message).toBe('This is a tritone.');
  });
});

