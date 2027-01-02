import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '../index';
import { rhythmMap, textureNotes } from './texture';

function score(bars: string[], parts: { id: string; sound: string }[]) {
  const s0 = createScore({ parts: parts.map((p) => ({ id: p.id, name: p.id, clefs: ['treble'] as never, sound: p.sound })), measures: bars.length }, createSequentialIds());
  const text = bars.map((b, i) => `m${i + 1}\n${b}`).join('\n');
  const r = applyNotation(s0, `#allegro 0.2\n${text}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: bars.length - 1, staves: parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  return applyCommand(s0, { type: 'batch', commands: r.commands });
}
const CHOIR = [{ id: 'S', sound: 'choir' }, { id: 'A', sound: 'choir' }, { id: 'T', sound: 'choir' }, { id: 'B', sound: 'choir' }];
const block = 'S: C5q D5q E5q F5q\nA: G4q A4q B4q C5q\nT: E4q F4q G4q A4q\nB: C3q D3q E3q F3q';
const mixed = 'S: C5q D5e E5e F5q G5q\nA: Rq G4h G4q\nT: E4h E4q F4q\nB: C3q Rq C3h';

describe('texture notes', () => {
  it('flags block chords, once, over the bars they last', () => {
    const notes = textureNotes(score([block, block, block, block], CHOIR));
    const lock = notes.filter((n) => n.kind === 'lockstep');
    expect(lock).toHaveLength(1);
    expect(lock[0]).toMatchObject({ fromBar: 0, toBar: 3, id: 'lockstep:0-3' });
    expect(lock[0]!.techniques).toContain('texture.rhythmic-independence');
  });
  it('is quiet when the voices have different rhythms', () => {
    expect(textureNotes(score([mixed, mixed], CHOIR)).filter((n) => n.kind === 'lockstep')).toEqual([]);
  });
  it('notices every voice holding long notes, and every voice busy', () => {
    const longs = 'S: C5h D5h\nA: G4w\nT: E4h F4h\nB: C3w';
    expect(textureNotes(score([longs, longs], CHOIR)).map((n) => n.kind)).toContain('all-static');
    const busy = 'S: C5e D5e E5e F5e G5e A5e B5e C6e\nA: C5e D5e E5e F5e G5e A5e B5e C6e\nT: C4e D4e E4e F4e G4e A4e B4e C5e\nB: C3e D3e E3e F3e G3e A3e B3e C4e';
    expect(textureNotes(score([busy, busy], CHOIR)).map((n) => n.kind)).toContain('all-busy');
  });
  it('notices a piano that only doubles the voices', () => {
    const withPiano = 'S: C5q D5q E5q F5q\nA: G4q A4q B4q C5q\nT: E4q F4q G4q A4q\nP: C4q D4q E4q F4q';
    const s = score([withPiano, withPiano], [...CHOIR.slice(0, 3), { id: 'P', sound: 'piano' }]);
    expect(textureNotes(s).map((n) => n.kind)).toContain('piano-doubles');
  });
  it('notices one broken-chord pattern carried on for eight bars, not a shorter one or a scale', () => {
    const piano = [{ id: 'P', sound: 'piano' }];
    const broken = 'P: C4e E4e G4e E4e C4e E4e G4e E4e';
    const scale = 'P: C4e D4e E4e F4e G4e A4e B4e C5e';
    const figures = (bars: string[]) => textureNotes(score(bars, piano)).filter((n) => n.kind === 'same-figure');
    expect(figures(Array(8).fill(broken))).toMatchObject([{ fromBar: 0, toBar: 7 }]);
    expect(figures([...Array(4).fill(broken), 'P: C4w', ...Array(4).fill(broken)])).toEqual([]);
    expect(figures(Array(8).fill(scale))).toEqual([]);
    // the same rhythm with a shape that keeps changing is not one pattern
    const other = 'P: C4e G4e E4e C5e G4e E4e G4e C4e';
    expect(figures([broken, other, broken, other, broken, other, broken, other])).toEqual([]);
  });
  it('builds a rhythm map with the moments where the voices start together', () => {
    const m = rhythmMap(score([block, mixed], CHOIR), { fromMeasure: 0, toMeasure: 1 });
    expect(m.rows).toHaveLength(4);
    expect(m.bars).toHaveLength(2);
    expect(m.together).toContain(0);
    expect(m.length).toBe(7680);
  });
});
