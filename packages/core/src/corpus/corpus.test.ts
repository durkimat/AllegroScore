import { describe, expect, it } from 'vitest';
import { applyCommand, applyNotation, createScore, createSequentialIds } from '../index';
import { eventsFromScore, pieceFeatures, readMscx } from './index';

function score(notation: string) {
  const s = createScore({ parts: [{ id: 'S', name: 'S', clefs: ['treble'] as never, sound: 'voice' }, { id: 'P', name: 'Piano', clefs: ['treble', 'bass'] as never, sound: 'piano' }], measures: 1 }, createSequentialIds());
  const r = applyNotation(s, `#allegro 0.2\nm1\n${notation}`, { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S', staff: 0 }, { part: 'P', staff: 0 }, { part: 'P', staff: 1 }] } });
  expect(r.errors).toEqual([]);
  return applyCommand(s, { type: 'batch', commands: r.commands });
}

describe('events and features from our own scores', () => {
  it('sees triplets, and a keyboard that moves apart from the voice', () => {
    const s = score('S: C5h D5h\nP@1: 3:2< C4e E4e G4e > 3:2< C4e E4e G4e > 3:2< C4e E4e G4e > 3:2< C4e E4e G4e >\nP@2: C3w');
    const f = pieceFeatures(eventsFromScore(s));
    expect(f.tupletBars).toBe(1);
    expect(f.tupletAttacks).toBeGreaterThan(0.5);
    expect(f.keysIndependence).toBeGreaterThan(0.6);
    expect(f.keysBroken).toBe(1);
  });
  it('reads a keyboard that only repeats the voice as not independent', () => {
    const s = score('S: C5q D5q E5q F5q\nP@1: [C4 E4]q [D4 F4]q [E4 G4]q [F4 A4]q\nP@2: C3w');
    const f = pieceFeatures(eventsFromScore(s));
    expect(f.keysIndependence).toBeLessThan(0.3);
    expect(f.tupletAttacks).toBe(0);
  });
});

describe('readMscx', () => {
  const mscx = `<?xml version="1.0"?><museScore version="3.02"><Score><Part><Staff id="1"/><trackName>Voice</trackName><Instrument><instrumentId>voice.vocals</instrumentId></Instrument></Part>
<Part><Staff id="2"/><Staff id="3"/><trackName>Piano</trackName><Instrument><instrumentId>keyboard.piano</instrumentId></Instrument></Part>
<Staff id="1"><Measure><voice><TimeSig><sigN>3</sigN><sigD>4</sigD></TimeSig><Chord><durationType>half</durationType><dots>1</dots><Note><pitch>72</pitch><tpc>14</tpc></Note></Chord></voice></Measure></Staff>
<Staff id="2"><Measure><voice><Tuplet><normalNotes>2</normalNotes><actualNotes>3</actualNotes><baseNote>eighth</baseNote></Tuplet><Chord><durationType>eighth</durationType><Note><pitch>60</pitch></Note></Chord><Chord><durationType>eighth</durationType><Note><pitch>64</pitch></Note></Chord><Chord><durationType>eighth</durationType><Note><pitch>67</pitch></Note></Chord><endTuplet/><Rest><durationType>half</durationType></Rest></voice></Measure></Staff>
<Staff id="3"><Measure><voice><Rest><durationType>measure</durationType><duration>3/4</duration></Rest></voice></Measure></Staff>
</Score></museScore>`;
  it('reads parts, durations with dots, tuplets and bar lengths', () => {
    const p = readMscx(mscx)!;
    expect(p.barLengths).toEqual([2880]);
    const voice = p.events.filter((e) => e.role === 'voice');
    expect(voice).toHaveLength(1);
    expect(voice[0]).toMatchObject({ dur: 2880, dots: 1, pitches: [72] });
    const keys = p.events.filter((e) => e.role === 'keys' && e.pitches.length > 0);
    expect(keys.map((e) => e.dur)).toEqual([320, 320, 320]);
    expect(keys.every((e) => e.tuplet)).toBe(true);
    expect(pieceFeatures(p).tupletBars).toBe(1);
  });
  it('returns nothing for a file with no music', () => {
    expect(readMscx('<museScore><Score></Score></museScore>')).toBeUndefined();
    expect(readMscx('not xml')).toBeUndefined();
  });
});
