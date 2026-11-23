import { describe, expect, it } from 'vitest';
import {
  ScoreDocument, applyCommand, createScore, createSequentialIds, dur, enterLyric, eventsBetween, locateEvent, lyricToInput, nextSingableEvent, parsePitch,
  placeEvent, placeTuplet, previousSingableEvent, removeTuplet, setDynamic, setHairpin, setTupletSlot, toggleArticulation, toggleChordPitch, toggleSlur,
  validateScore, voiceKey, writeMusicXml, parseMusicXml, eventTicks,
} from './index';
import type { Command, Score } from './index';

const V = { part: 'S1', staff: 0, voice: 1 };
const nextId = createSequentialIds(1000);
const fresh = (): Score => createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2, time: { beats: 4, beatType: 4 } }, createSequentialIds());
const place = (s: Score, at: number, d: ReturnType<typeof dur>, pitches: string[], measure = 0): Score =>
  applyCommand(s, placeEvent(s, { measureId: s.measures[measure]!.id, voice: V, startTicks: at, duration: d, pitches: pitches.map(parsePitch) }, nextId));
const events = (s: Score, m = 0) => s.measures[m]!.voices[voiceKey(V)] ?? [];
const quartets = (): Score => [0, 960, 1920, 2880].reduce((s, t, i) => place(s, t, dur('quarter'), [['C5', 'D5', 'E5', 'F5'][i]!]), fresh());

describe('chords', () => {
  it('adds pitches in ascending order, removes them again, and keeps at least one', () => {
    let s = place(fresh(), 0, dur('quarter'), ['E4']);
    const id = events(s)[0]!.id;
    s = applyCommand(s, toggleChordPitch(s, id, parsePitch('C4')));
    s = applyCommand(s, toggleChordPitch(s, id, parsePitch('G4')));
    expect(events(s)[0]!.pitches.map((p) => p.step)).toEqual(['C', 'E', 'G']);
    s = applyCommand(s, toggleChordPitch(s, id, parsePitch('E4')));
    expect(events(s)[0]!.pitches.map((p) => p.step)).toEqual(['C', 'G']);
    s = applyCommand(s, toggleChordPitch(s, id, parsePitch('C4')));
    expect(() => toggleChordPitch(s, id, parsePitch('G4'))).toThrow(/at least one note/);
    expect(() => toggleChordPitch(s, events(s)[1]!.id, parsePitch('C4'))).toThrow(/Place a note first/);
  });
});

describe('marks', () => {
  it('sets and clears dynamics and hairpins, only on notes', () => {
    let s = quartets();
    const [a, b] = events(s);
    s = applyCommand(s, setDynamic(s, a!.id, 'mf'));
    s = applyCommand(s, setHairpin(s, a!.id, 'cresc'));
    s = applyCommand(s, setHairpin(s, b!.id, 'stop'));
    expect(events(s)[0]).toMatchObject({ dynamic: 'mf', hairpin: 'cresc' });
    s = applyCommand(s, setDynamic(s, a!.id, null));
    expect(events(s)[0]!.dynamic).toBeUndefined();
    const withRest = place(fresh(), 0, dur('quarter'), ['C5']);
    expect(() => setDynamic(withRest, events(withRest)[1]!.id, 'p')).toThrow(/not a rest/);
  });

  it('toggles articulations in canonical order', () => {
    let s = quartets();
    const id = events(s)[0]!.id;
    for (const a of ['fermata', 'staccato', 'accent'] as const) s = applyCommand(s, toggleArticulation(s, id, a));
    expect(events(s)[0]!.articulations).toEqual(['staccato', 'accent', 'fermata']);
    s = applyCommand(s, toggleArticulation(s, id, 'staccato'));
    expect(events(s)[0]!.articulations).toEqual(['accent', 'fermata']);
    s = applyCommand(s, toggleArticulation(s, id, 'accent'));
    s = applyCommand(s, toggleArticulation(s, id, 'fermata'));
    expect(events(s)[0]!.articulations).toBeUndefined();
  });

  it('adds and removes a slur across a range, in one undo step, across barlines', () => {
    let s = quartets();
    s = place(s, 0, dur('whole'), ['G5'], 1);
    const first = events(s)[1]!.id;
    const last = events(s, 1)[0]!.id;
    expect(eventsBetween(s, last, first).map((e) => e.id)).toEqual(eventsBetween(s, first, last).map((e) => e.id));
    const doc = new ScoreDocument(s);
    doc.execute(toggleSlur(s, first, last));
    expect(doc.undoLabel).toBe('Add slur');
    expect(events(doc.score)[1]!.slurStart).toBe(true);
    expect(events(doc.score, 1)[0]!.slurStop).toBe(true);
    doc.execute(toggleSlur(doc.score, first, last));
    expect(events(doc.score)[1]!.slurStart).toBeUndefined();
    expect(() => toggleSlur(s, first, first)).toThrow(/at least two/);
    expect(() => toggleSlur(place(s, 0, dur('whole'), ['A5'], 0), 'x', first)).toThrow();
  });

  it('refuses a slur ending on a rest', () => {
    const s = place(fresh(), 0, dur('quarter'), ['C5']);
    expect(() => toggleSlur(s, events(s)[0]!.id, events(s)[1]!.id)).toThrow(/start and end on notes/);
  });

  it('marks survive a MusicXML round trip', () => {
    let s = quartets();
    const [a, b] = events(s);
    s = applyCommand(s, setDynamic(s, a!.id, 'p'));
    s = applyCommand(s, toggleSlur(s, a!.id, b!.id));
    s = applyCommand(s, toggleArticulation(s, b!.id, 'accent'));
    const back = parseMusicXml(writeMusicXml(s), createSequentialIds(9000));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
  });
});

describe('tuplets', () => {
  const triplet = (s: Score, at = 0, pitches: string[] = ['C5']): Score =>
    applyCommand(s, placeTuplet(s, { measureId: s.measures[0]!.id, voice: V, startTicks: at, written: dur('eighth'), ratio: { actual: 3, normal: 2 }, firstPitches: pitches.map(parsePitch) }, nextId));

  it('creates a triplet group over rests with a note in the first slot, keeping the bar full', () => {
    const s = triplet(fresh(), 960);
    const ev = events(s);
    const group = ev.filter((e) => e.tuplet);
    expect(group).toHaveLength(3);
    expect(group.map((e) => e.pitches.length)).toEqual([1, 0, 0]);
    expect([group[0]!.tupletStart, group[2]!.tupletStop]).toEqual([true, true]);
    expect(group.reduce((t, e) => t + eventTicks(e), 0)).toBe(960);
    expect(validateScore(s)).toEqual([]);
  });

  it('fills slots with notes, then removes the whole group back to rests', () => {
    let s = triplet(fresh());
    const [, second, third] = events(s);
    s = applyCommand(s, setTupletSlot(s, second!.id, [parsePitch('D5')]));
    s = applyCommand(s, setTupletSlot(s, third!.id, [parsePitch('E5')]));
    expect(events(s).slice(0, 3).map((e) => e.pitches[0]!.step)).toEqual(['C', 'D', 'E']);
    expect(events(s)[1]!.tuplet).toEqual({ actual: 3, normal: 2 });
    expect(validateScore(s)).toEqual([]);
    s = applyCommand(s, removeTuplet(s, second!.id, nextId));
    expect(events(s).every((e) => e.pitches.length === 0 && !e.tuplet)).toBe(true);
    expect(validateScore(s)).toEqual([]);
    expect(() => setTupletSlot(s, events(s)[0]!.id, [])).toThrow(/not part of a tuplet/);
  });

  it('refuses to overlap another tuplet or run out of bar, and rejects unsupported ratios', () => {
    const s = triplet(fresh(), 0);
    expect(() => triplet(s, 480)).toThrow(/cut through a tuplet/);
    expect(() => triplet(fresh(), 3300)).toThrow(/does not fit/);
    expect(() => applyCommand(fresh(), placeTuplet(fresh(), { measureId: fresh().measures[0]!.id, voice: V, startTicks: 0, written: dur('eighth'), ratio: { actual: 7, normal: 4 }, firstPitches: [] }, nextId))).toThrow(/not supported/);
  });

  it('round-trips through MusicXML', () => {
    const s = triplet(fresh(), 960);
    const back = parseMusicXml(writeMusicXml(s), createSequentialIds(9000));
    expect(back.warnings).toEqual([]);
    expect(back.score.measures[0]!.voices).toEqual(s.measures[0]!.voices);
  });
});

describe('lyric entry', () => {
  const song = (): Score => quartets();
  const apply = (s: Score, id: string, raw: string) => {
    const r = enterLyric(s, id, 1, raw);
    return { score: applyCommand(s, r.command as Command), next: r.next };
  };

  it('types "Glo- ri- a" across notes, working out begin/middle/end/single and returning the next note', () => {
    let s = song();
    const [n1, n2, n3, n4] = events(s).map((e) => e.id);
    let r = apply(s, n1!, 'Glo-');
    expect(r.next).toBe(n2);
    r = apply(r.score, r.next!, 'ri-');
    r = apply(r.score, r.next!, 'a');
    r = apply(r.score, r.next!, 'in');
    s = r.score;
    expect(events(s).map((e) => e.lyrics[1]!.syllabic)).toEqual(['begin', 'middle', 'end', 'single']);
    expect(events(s).map((e) => e.lyrics[1]!.text)).toEqual(['Glo', 'ri', 'a', 'in']);
    expect(r.next).toBeUndefined();
    expect(n3 && n4).toBeTruthy();
  });

  it('underscore extends the previous syllable (melisma) and clears the current note; empty clears', () => {
    let s = song();
    const ids = events(s).map((e) => e.id);
    s = apply(s, ids[0]!, 'Glo').score;
    s = apply(s, ids[1]!, '_').score;
    expect(events(s)[0]!.lyrics[1]).toEqual({ text: 'Glo', syllabic: 'single', melisma: true });
    expect(events(s)[1]!.lyrics[1]).toBeUndefined();
    s = apply(s, ids[0]!, '').score;
    expect(events(s)[0]!.lyrics[1]).toBeUndefined();
    expect(() => enterLyric(s, ids[0]!, 1, '_')).toThrow(/Nothing to extend/);
  });

  it('skips rests when moving on, and rejects bad input', () => {
    const s = place(place(fresh(), 0, dur('quarter'), ['C5']), 1920, dur('quarter'), ['D5']);
    const a = events(s)[0]!; // C5, then a rest, then D5
    const d = events(s)[2]!;
    expect(nextSingableEvent(s, a.id)!.id).toBe(d.id);
    expect(previousSingableEvent(s, d.id)!.id).toBe(a.id);
    expect(() => enterLyric(s, events(s)[1]!.id, 1, 'x')).toThrow(/not a rest/);
    expect(() => enterLyric(s, a.id, 1, 'a b')).toThrow(/cannot contain spaces/);
    expect(() => enterLyric(s, a.id, 1, '-')).not.toThrow(); // a lone hyphen is the syllable "-"
    expect(() => enterLyric(s, a.id, 1, 'a|b')).toThrow(/not a valid syllable/);
  });

  it('supports second verses and shows existing text for editing', () => {
    let s = song();
    const id = events(s)[0]!.id;
    s = applyCommand(s, enterLyric(s, id, 1, 'Glo-').command);
    s = applyCommand(s, enterLyric(s, id, 2, 'Lux').command);
    expect(Object.keys(events(s)[0]!.lyrics)).toEqual(['1', '2']);
    expect(lyricToInput(events(s)[0]!.lyrics[1])).toBe('Glo-');
    expect(lyricToInput(events(s)[0]!.lyrics[2])).toBe('Lux');
    expect(lyricToInput(undefined)).toBe('');
    expect(locateEvent(s, id)!.event.lyrics[2]!.text).toBe('Lux');
  });
});
