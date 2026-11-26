import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '../index';
import { backlogItems, backlogReport, interestingPassages, mergeBacklog } from './passages';

function song(bars: { s: string; p: string }[]) {
  let score = createScore({ parts: [{ id: 'V', name: 'Voice', clefs: ['treble'], sound: 'choir' }, { id: 'P', name: 'Piano', clefs: ['bass'], sound: 'piano' }], measures: bars.length }, createSequentialIds(1));
  const text = bars.map((b, i) => `m${i + 1}\nV: ${b.s}\nP: ${b.p}`).join('\n');
  const r = applyNotation(score, `#allegro 0.2\n${text}`, { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: bars.length - 1, staves: [{ part: 'V', staff: 0 }, { part: 'P', staff: 0 }] } });
  expect(r.errors).toEqual([]);
  score = applyCommand(score, { type: 'batch', commands: r.commands });
  return score;
}

const thin = 'C3w';
const busy = 'C3e G3e E3e G3e C3e G3e E3e G3e';
const tune1 = { s: 'C4q D4q E4q G4q', p: thin };
const tune2 = { s: 'A4q G4q E4h', p: thin };
// the tune, a middle with a busy accompaniment, then the tune again a tone higher
const score = song([tune1, tune2, { s: 'F4h D4h', p: busy }, { s: 'E4h C4h', p: busy }, { s: 'D4q E4q F#4q A4q', p: busy }, { s: 'B4q A4q F#4h', p: busy }, { s: 'Rw', p: thin }, { s: 'Rw', p: thin }, { s: 'Rw', p: thin }]);

describe('passages worth asking about', () => {
  const found = interestingPassages(score);

  it('finds a tune coming back higher and says where it was first', () => {
    const back = found.find((p) => p.reason === 'tune-returns')!;
    expect(back).toMatchObject({ fromBar: 5, toBar: 6 });
    expect(back.why).toContain('bars 1-2 comes back here 2 semitones higher');
  });

  it('finds the change of accompaniment, the highest sung note and the ending after the singer stops', () => {
    expect(found.find((p) => p.reason === 'texture-change')?.why).toMatch(/much (busier|thinner)/);
    expect(found.find((p) => p.reason === 'high-point')?.why).toContain('nowhere else');
    expect(found.find((p) => p.reason === 'ending')?.why).toContain('instrument carries on for 3 bars');
  });

  it('does not call a plain repeat a return', () => {
    expect(interestingPassages(song([tune1, tune2, tune1, tune2])).filter((p) => p.reason === 'tune-returns')).toEqual([]);
  });

  it('does not call one changed note different music, but does call a new accompaniment different', () => {
    const under = (p: string) => interestingPassages(song([{ s: tune1.s, p: busy }, { s: tune2.s, p: busy }, tune2, tune2, { s: tune1.s, p }, { s: tune2.s, p: busy }])).filter((x) => x.reason === 'tune-returns' && x.fromBar === 5);
    expect(under('C3e G3e E3e G3e C3e G3e E3e A3e')).toEqual([]);
    expect(under('A2e E3e C3e E3e A2e E3e C3e E3e')[0]?.why).toContain('different music under it');
  });

  it('keeps what people added when it is run again, even if a passage is no longer picked', () => {
    const items = backlogItems('A song', 'a.mxl', found);
    const worked = items.map((i, n) => (n === 0 ? { ...i, status: 'heard' as const, comments: [{ by: 'listener', text: 'it lifts', date: '2026-11-26' }] } : i));
    expect(mergeBacklog(worked, items)[0]).toMatchObject({ status: 'heard', comments: [{ text: 'it lifts' }] });
    const without = mergeBacklog(worked, items.slice(1));
    expect(without.at(-1)).toMatchObject({ id: items[0]!.id, noLongerPicked: true });
    expect(mergeBacklog(items, items.slice(1))).toHaveLength(items.length - 1);
    expect(backlogReport(without)).toContain('listener, 2026-11-26: it lifts');
  });

  it('writes cards that ask in plain words and keep the engine\'s reading folded away', () => {
    const report = backlogReport(backlogItems('A song', 'a.mxl', found));
    expect(report).toContain('**Your answer:**');
    expect(report.indexOf('Does it feel finished?')).toBeGreaterThan(-1);
    expect(report).toContain('<details>');
  });
});
