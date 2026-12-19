import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '../index';
import { INDEPENDENCE_REFERENCE, independenceFacts, independenceNotes } from './independence';

function piece(bars: string[]) {
  let s = createScore({ parts: [{ id: 'S', name: 'Soprano', clefs: ['treble'], sound: 'choir' }, { id: 'A', name: 'Alto', clefs: ['treble'], sound: 'choir' }, { id: 'B', name: 'Bass', clefs: ['bass'], sound: 'choir' }, { id: 'P', name: 'Piano', clefs: ['treble'], sound: 'piano' }], measures: bars.length }, createSequentialIds(1));
  const r = applyNotation(s, `#allegro 0.2\n${bars.map((b, i) => `m${i + 1}\n${b}`).join('\n')}`, { nextId: createSequentialIds(500), range: { fromMeasure: 0, toMeasure: bars.length - 1, staves: s.parts.map((p) => ({ part: p.id, staff: 0 })) } });
  expect(r.errors).toEqual([]);
  s = applyCommand(s, { type: 'batch', commands: r.commands });
  return s;
}
const all = (s: ReturnType<typeof piece>) => independenceFacts(s, { fromMeasure: 0, toMeasure: s.measures.length - 1 });

describe('how independent the parts are', () => {
  // block chords: every part has the tune's rhythm in every bar
  const block = piece(Array.from({ length: 8 }, () => 'S: C5q D5q E5q D5q\nA: G4q G4q G4q G4q\nB: C3q C3q C3q C3q\nP: C4q C4q C4q C4q'));
  // the alto and bass move between the tune's notes, and the bar rhythms differ from bar to bar
  const flowing = piece(Array.from({ length: 8 }, (_, i) => `S: C5h E5h\nA: ${i % 2 ? 'G4q A4q G4q F4q' : 'G4e A4e G4q A4h'}\nB: ${i % 3 ? 'C3q E3e F3e G3h' : 'C3h G2q A2q'}\nP: ${['C4e E4e G4e E4e C4h', 'C4q E4q G4h', 'C4h C4h', 'E4e G4e C5q C5h'][i % 4]}`));

  it('finds block chords plodding: lower parts move only with the tune, and the bars repeat', () => {
    const f = all(block);
    expect(f.movesUnderHeldTune).toBe(0);
    expect(f.lowerBarRepeats).toBe(1);
    expect(f.lowerLongestRun).toBe(8);
    expect(f.pianoBarRepeats).toBe(1);
    const text = independenceNotes(f).join(' ');
    expect(text).toContain('little counterpoint');
    expect(text).toContain('repeats more than in Bach chorales');
    expect(text).toContain('piano figure hardly changes');
  });

  it('sees lower parts that move while the tune holds, and rhythms that change', () => {
    const f = all(flowing);
    expect(f.movesUnderHeldTune!).toBeGreaterThan(INDEPENDENCE_REFERENCE.bachMovesUnderHeldTune[0]);
    expect(f.lowerBarRepeats!).toBeLessThan(0.5);
    expect(independenceNotes(f).join(' ')).not.toContain('little counterpoint');
  });

  it('says so when there is too little to measure, and only measures the bars asked for', () => {
    const one = independenceFacts(block, { fromMeasure: 0, toMeasure: 0 });
    expect(one.lowerBarRepeats).toBeUndefined(); // a single bar has no neighbour to repeat
    expect(independenceNotes(one).join(' ')).not.toContain('repeat the rhythm of the bar before');
    const none = independenceFacts(piece(['S: Rw\nA: Rw\nB: Rw\nP: Rw']), { fromMeasure: 0, toMeasure: 0 });
    expect(independenceNotes(none)).toEqual(['Too few notes or bars here to measure how independent the parts are.']);
    expect(independenceFacts(flowing, { fromMeasure: 2, toMeasure: 5 }).lowerBarPairs).toBeLessThan(all(flowing).lowerBarPairs);
  });
});
