import { describe, expect, it } from 'vitest';
import {
  CommandError, ScoreDocument, applyCommand, createScore, createSequentialIds, dur, isEmptySelection, locateEvent, makeEvent,
  measureTicks, parsePitch, pitchToString, selectionEvents, toMidi, validateScore, voiceKey,
} from './index';
import type { Command, Score } from './index';

const S1 = { part: 'S1', staff: 0, voice: 1 };

function setup() {
  const nextId = createSequentialIds();
  const score = createScore(
    { parts: [{ id: 'S1', name: 'Soprano 1', clefs: ['treble'] }, { id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }], measures: 4 },
    nextId,
  );
  return { nextId, score };
}
const note = (nextId: ReturnType<typeof createSequentialIds>, p: string, d: Parameters<typeof dur>[0] = 'quarter') =>
  makeEvent(nextId, dur(d), [parsePitch(p)]);

describe('pitch and duration', () => {
  it('parses, prints and converts to MIDI', () => {
    expect(toMidi(parsePitch('C4'))).toBe(60);
    expect(toMidi(parsePitch('F#5'))).toBe(78);
    expect(toMidi(parsePitch('Bb3'))).toBe(58);
    expect(pitchToString(parsePitch('Ebb2'))).toBe('Ebb2');
    expect(() => parsePitch('H4')).toThrow();
    expect(() => parsePitch('C')).toThrow();
  });
  it('computes measure length', () => {
    expect(measureTicks(4, 4)).toBe(3840);
    expect(measureTicks(6, 8)).toBe(2880);
    expect(measureTicks(3, 4)).toBe(2880);
  });
});

describe('commands', () => {
  it('inserts, replaces, edits and deletes events without mutating the input', () => {
    const { nextId, score } = setup();
    const m1 = score.measures[0]!.id;
    const n = note(nextId, 'C5');
    const s1 = applyCommand(score, { type: 'insertEvent', measureId: m1, voice: S1, event: n });
    expect(score.measures[0]!.voices[voiceKey(S1)]).toBeUndefined(); // original untouched
    expect(s1.measures[0]!.voices[voiceKey(S1)]).toHaveLength(1);

    const s2 = applyCommand(s1, { type: 'setPitches', eventId: n.id, pitches: [parsePitch('D5')] });
    expect(locateEvent(s2, n.id)!.event.pitches[0]).toEqual(parsePitch('D5'));

    const s3 = applyCommand(s2, { type: 'deleteEvent', eventId: n.id });
    expect(locateEvent(s3, n.id)).toBeUndefined();
  });

  it('inserts at an index and keeps order', () => {
    const { nextId, score } = setup();
    const m1 = score.measures[0]!.id;
    const [a, b, c] = [note(nextId, 'C4'), note(nextId, 'D4'), note(nextId, 'E4')] as const;
    let s: Score = score;
    for (const e of [a, c]) s = applyCommand(s, { type: 'insertEvent', measureId: m1, voice: S1, event: e });
    s = applyCommand(s, { type: 'insertEvent', measureId: m1, voice: S1, event: b, index: 1 });
    expect(s.measures[0]!.voices[voiceKey(S1)]!.map((e) => e.id)).toEqual([a.id, b.id, c.id]);
  });

  it('rejects invalid commands loudly', () => {
    const { nextId, score } = setup();
    const m1 = score.measures[0]!.id;
    const n = note(nextId, 'C4');
    expect(() => applyCommand(score, { type: 'deleteEvent', eventId: 'nope' })).toThrow(CommandError);
    expect(() => applyCommand(score, { type: 'insertEvent', measureId: 'nope', voice: S1, event: n })).toThrow('Unknown measure');
    expect(() => applyCommand(score, { type: 'insertEvent', measureId: m1, voice: { ...S1, part: 'X' }, event: n })).toThrow('Unknown part');
    expect(() => applyCommand(score, { type: 'insertEvent', measureId: m1, voice: { ...S1, staff: 1 }, event: n })).toThrow('no staff');
    expect(() => applyCommand(score, { type: 'insertEvent', measureId: m1, voice: S1, event: n, index: 5 })).toThrow('out of range');
    const s = applyCommand(score, { type: 'insertEvent', measureId: m1, voice: S1, event: n });
    expect(() => applyCommand(s, { type: 'insertEvent', measureId: m1, voice: S1, event: n })).toThrow('already exists');
  });

  it('sets and clears lyrics per verse', () => {
    const { nextId, score } = setup();
    const n = note(nextId, 'C5');
    let s = applyCommand(score, { type: 'insertEvent', measureId: score.measures[0]!.id, voice: S1, event: n });
    s = applyCommand(s, { type: 'setLyric', eventId: n.id, verse: 1, syllable: { text: 'Glo', syllabic: 'begin' } });
    expect(locateEvent(s, n.id)!.event.lyrics[1]).toEqual({ text: 'Glo', syllabic: 'begin' });
    s = applyCommand(s, { type: 'setLyric', eventId: n.id, verse: 1, syllable: null });
    expect(locateEvent(s, n.id)!.event.lyrics).toEqual({});
  });

  it('changes time and key signatures and inserts measures', () => {
    const { nextId, score } = setup();
    const m2 = score.measures[1]!.id;
    let s = applyCommand(score, { type: 'setTime', measureId: m2, time: { beats: 3, beatType: 4 } });
    expect(s.measures[1]!.time).toEqual({ beats: 3, beatType: 4 });
    s = applyCommand(s, { type: 'setTime', measureId: m2, time: null });
    expect(s.measures[1]!.time).toBeUndefined();
    s = applyCommand(s, { type: 'insertMeasures', measures: [{ id: nextId('measure'), voices: {} }], atIndex: 1 });
    expect(s.measures).toHaveLength(5);
  });

  it('batch is atomic: a failing command leaves the document unchanged', () => {
    const { nextId, score } = setup();
    const doc = new ScoreDocument(score);
    const m1 = score.measures[0]!.id;
    const good = note(nextId, 'C4');
    const batch: Command = {
      type: 'batch',
      commands: [{ type: 'insertEvent', measureId: m1, voice: S1, event: good }, { type: 'deleteEvent', eventId: 'missing' }],
    };
    expect(() => doc.execute(batch)).toThrow(CommandError);
    expect(doc.score).toBe(score);
    expect(doc.canUndo).toBe(false);
  });
});

describe('ScoreDocument undo/redo', () => {
  it('undoes and redoes, treating a batch as one step', () => {
    const { nextId, score } = setup();
    const doc = new ScoreDocument(score);
    const m1 = score.measures[0]!.id;
    const events = [note(nextId, 'C4'), note(nextId, 'D4'), note(nextId, 'E4')];
    const seen: number[] = [];
    doc.subscribe((s) => seen.push(s.measures[0]!.voices[voiceKey(S1)]?.length ?? 0));

    doc.execute({ type: 'batch', label: 'Accept proposal', commands: events.map((event) => ({ type: 'insertEvent', measureId: m1, voice: S1, event })) });
    expect(doc.score.measures[0]!.voices[voiceKey(S1)]).toHaveLength(3);
    expect(doc.undoLabel).toBe('Accept proposal');

    expect(doc.undo()).toBe(true);
    expect(doc.score).toBe(score);
    expect(doc.canRedo).toBe(true);
    expect(doc.redo()).toBe(true);
    expect(doc.score.measures[0]!.voices[voiceKey(S1)]).toHaveLength(3);
    expect(doc.undo() && doc.undo()).toBe(false);
    expect(seen).toEqual([3, 0, 3, 0]);
  });

  it('a new edit clears the redo stack', () => {
    const { nextId, score } = setup();
    const doc = new ScoreDocument(score);
    const m1 = score.measures[0]!.id;
    doc.execute({ type: 'insertEvent', measureId: m1, voice: S1, event: note(nextId, 'C4') });
    doc.undo();
    doc.execute({ type: 'insertEvent', measureId: m1, voice: S1, event: note(nextId, 'D4') });
    expect(doc.canRedo).toBe(false);
  });
});

describe('validation', () => {
  it('flags voices that do not fill their measure, and relaxes to warnings when configured', () => {
    const { nextId, score } = setup();
    const m1 = score.measures[0]!.id;
    let s: Score = score;
    for (let i = 0; i < 3; i++) s = applyCommand(s, { type: 'insertEvent', measureId: m1, voice: S1, event: note(nextId, 'C4') });
    const strict = validateScore(s);
    expect(strict).toHaveLength(1);
    expect(strict[0]).toMatchObject({ severity: 'error', measureNumber: 1 });
    expect(strict[0]!.message).toBe('m1 S1: duration 3 beats (quarter=1), expected 4');
    expect(validateScore(s, { strictMeasureDuration: false })[0]!.severity).toBe('warning');

    s = applyCommand(s, { type: 'insertEvent', measureId: m1, voice: S1, event: note(nextId, 'C4') });
    expect(validateScore(s)).toEqual([]);
  });

  it('respects time signature changes', () => {
    const { nextId, score } = setup();
    const m2 = score.measures[1]!.id;
    let s = applyCommand(score, { type: 'setTime', measureId: m2, time: { beats: 3, beatType: 4 } });
    for (let i = 0; i < 3; i++) s = applyCommand(s, { type: 'insertEvent', measureId: m2, voice: S1, event: note(nextId, 'G4') });
    expect(validateScore(s)).toEqual([]);
  });
});

describe('selection', () => {
  it('collects events and detects empty selections', () => {
    const { nextId, score } = setup();
    const n = note(nextId, 'C5');
    const s = applyCommand(score, { type: 'insertEvent', measureId: score.measures[1]!.id, voice: S1, event: n });
    const sel = { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 3, toMeasure: 0 }; // reversed on purpose
    expect(selectionEvents(s, sel).map((e) => e.id)).toEqual([n.id]);
    expect(isEmptySelection(s, { staves: [{ part: 'S1', staff: 0 }], fromMeasure: 2, toMeasure: 3 })).toBe(true);
    expect(isEmptySelection(s, { staves: [{ part: 'PNO', staff: 1 }], fromMeasure: 0, toMeasure: 3 })).toBe(true);
    expect(() => selectionEvents(s, { staves: [{ part: 'PNO', staff: 2 }], fromMeasure: 0, toMeasure: 1 })).toThrow('unknown staff');
    expect(() => selectionEvents(s, { staves: [], fromMeasure: 0, toMeasure: 1 })).toThrow('at least one staff');
  });
});

describe('sliceScore', () => {
  it('keeps chosen parts and measures, preserves ids, and carries key/time into the first measure', async () => {
    const { sliceScore } = await import('./index');
    const { nextId, score } = setup();
    const n = note(nextId, 'C5');
    let s = applyCommand(score, { type: 'insertEvent', measureId: score.measures[2]!.id, voice: S1, event: n });
    s = applyCommand(s, { type: 'setTime', measureId: score.measures[1]!.id, time: { beats: 3, beatType: 4 } });
    const sub = sliceScore(s, { fromMeasure: 2, toMeasure: 3, parts: ['S1'] });
    expect(sub.parts.map((p) => p.id)).toEqual(['S1']);
    expect(sub.measures.map((m) => m.id)).toEqual([score.measures[2]!.id, score.measures[3]!.id]);
    expect(sub.measures[0]!.time).toEqual({ beats: 3, beatType: 4 }); // in force at bar 3
    expect(sub.measures[0]!.voices[voiceKey(S1)]![0]!.id).toBe(n.id);
    expect(() => sliceScore(s, { fromMeasure: 0, toMeasure: 9 })).toThrow('Invalid measure range');
    expect(() => sliceScore(s, { fromMeasure: 0, toMeasure: 1, parts: ['X'] })).toThrow("Unknown part 'X'");
  });
});
