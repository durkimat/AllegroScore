import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '../index';
import { rhythmFacts } from './rhythm';

function score(notation: string, parts: string[]) {
  let s = createScore({ parts: parts.map((id) => ({ id, name: id, clefs: ['treble'] as never, sound: 'choir' })), measures: 1 }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\nm1\n${notation}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 0, staves: parts.map((p) => ({ part: p, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}

describe('rhythmFacts', () => {
  it('reads block chords as lockstep and identical parts as evenly busy', () => {
    const f = rhythmFacts(score('S: C5q D5q E5q F5q\nA: G4q A4q B4q C5q\nT: E4q F4q G4q A4q\nB: C3q D3q E3q F3q', ['S', 'A', 'T', 'B']), { fromMeasure: 0, toMeasure: 0 });
    expect(f.lockstep).toBe(1);
    expect(f.spread).toBe(0);
    expect(f.perPart.map((p) => p.attacks)).toEqual([4, 4, 4, 4]);
  });
  it('sees independent parts: one busy, others long or resting', () => {
    const f = rhythmFacts(score('S: C5e D5e E5e F5e G5e A5e B5e C6e\nA: G4w\nT: E4h Rh\nB: C3w', ['S', 'A', 'T', 'B']), { fromMeasure: 0, toMeasure: 0 });
    expect(f.lockstep).toBeLessThan(0.5);
    expect(f.spread).toBeGreaterThan(1);
    expect(f.busyShare).toBe(0.25);
    expect(f.longShare).toBeGreaterThan(0.2);
    expect(f.perPart.find((p) => p.part === 'S')!.shortShare).toBe(1);
  });
});
