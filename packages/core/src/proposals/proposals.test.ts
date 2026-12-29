import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ProposalStore, ScoreDocument, applyNotation, createSequentialIds, diffScores, parseMusicXml, serializeNotation, voiceKey } from '../index';
import type { Score } from '../index';

const choir = (): Score => parseMusicXml(readFileSync(new URL('../../fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;
const range = { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] };
const S1 = voiceKey({ part: 'S1', staff: 0, voice: 1 });

function proposalFrom(score: Score, id: string, notation: string, nextId = createSequentialIds(9000)) {
  const r = applyNotation(score, notation, { nextId, range });
  expect(r.errors).toEqual([]);
  return { id, title: `Option ${id}`, range, commands: r.commands };
}
const rework = (score: Score, edit: string) => serializeNotation(score, range).replace(/^m5\nS1: .*$/m, `m5\nS1: ${edit}`);

describe('ProposalStore', () => {
  it('adds proposals without touching the score, with a diff and colour slots', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    const a = store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'B4q{-} D5q F#5h{-ri}')));
    const b = store.add(proposalFrom(doc.score, 'B', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    expect([a.slot, b.slot]).toEqual([0, 1]);
    expect(doc.canUndo).toBe(false); // nothing applied
    expect(a.diff.changed.length + a.diff.added.length).toBeGreaterThan(0);
    expect(a.preview.measures[4]!.voices[S1]).toHaveLength(3);
    expect(doc.score.measures[4]!.voices[S1]).toHaveLength(2);
  });

  it('shows and hides proposals; showOnly previews a single option', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    store.add(proposalFrom(doc.score, 'B', rework(doc.score, 'E5h{-} F#5h{-ri}')));
    store.show('A');
    store.show('B');
    expect(store.visible.map((p) => p.id)).toEqual(['A', 'B']);
    store.showOnly('B');
    expect(store.visible.map((p) => p.id)).toEqual(['B']);
    store.showOnly(null);
    expect(store.visible).toEqual([]);
    expect(() => store.show('Z')).toThrow("Unknown proposal 'Z'");
  });

  it('accepting applies one undo step and makes overlapping proposals stale', () => {
    const doc = new ScoreDocument(choir());
    const original = doc.score;
    const store = new ProposalStore(doc);
    store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    store.add(proposalFrom(doc.score, 'B', rework(doc.score, 'E5h{-} F#5h{-ri}')));
    expect(store.status('A')).toBe('fresh');

    store.accept('A');
    expect(doc.undoLabel).toBe('Accept: Option A');
    expect(store.proposals.map((p) => p.id)).toEqual(['B']);
    expect(store.status('B')).toBe('stale');
    expect(() => store.accept('B')).toThrow(/stale/);

    expect(doc.undo()).toBe(true);
    expect(doc.score).toBe(original);
    expect(store.status('B')).toBe('fresh'); // undo restored the range B was made against
  });

  it('a proposal stays fresh when unrelated parts of the score change', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    const bass = doc.score.measures[0]!.voices[voiceKey({ part: 'B2', staff: 0, voice: 1 })]![0]!;
    doc.execute({ type: 'setPitches', eventId: bass.id, pitches: [{ step: 'E', alter: 0, octave: 2 }] });
    expect(store.status('A')).toBe('fresh');
    store.accept('A');
    expect(doc.score.measures[4]!.voices[S1]![0]!.pitches[0]!.step).toBe('D');
  });

  it('supports editing inside a proposal and recomputes the diff', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    const p = store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    const first = p.preview.measures[4]!.voices[S1]![0]!;
    const edited = store.edit('A', { type: 'setPitches', eventId: first.id, pitches: [{ step: 'E', alter: 0, octave: 5 }] });
    expect(edited.preview.measures[4]!.voices[S1]![0]!.pitches[0]!.step).toBe('E');
    expect(edited.commands).toHaveLength(p.commands.length + 1);
    expect(edited.diff).toEqual(diffScores(p.base, edited.preview, p.range));
    store.accept('A');
    expect(doc.score.measures[4]!.voices[S1]![0]!.pitches[0]!.step).toBe('E');
  });

  it('previews with the instrument chosen after the idea arrived, until the idea no longer fits', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    const p = store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    const part = doc.score.parts[0]!.id;
    doc.execute({ type: 'setPartInstrument', partId: part, instrument: 'clarinet' });
    const now = store.previewScore('A');
    expect(now.parts[0]!.sound).toBe(doc.score.parts[0]!.sound);
    expect(now.parts[0]!.sound).not.toBe(p.preview.parts[0]!.sound);
    expect(now.measures[4]!.voices[S1]).toEqual(p.preview.measures[4]!.voices[S1]);
    expect(store.previewScore('A')).toBe(now);
    store.accept('A');
    expect(doc.score.measures[4]!.voices[S1]).toEqual(now.measures[4]!.voices[S1]);
  });

  it('rejects, clears, notifies, and refuses duplicates or invalid commands', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    let calls = 0;
    store.subscribe(() => calls++);
    const input = proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}'));
    store.add(input);
    expect(() => store.add(input)).toThrow('already exists');
    expect(() => store.add({ ...input, id: 'bad', commands: [{ type: 'deleteEvent', eventId: 'nope' }] })).toThrow();
    store.reject('A');
    expect(store.proposals).toEqual([]);
    store.add({ ...input, id: 'C' });
    store.clear();
    expect(store.proposals).toEqual([]);
    expect(calls).toBeGreaterThanOrEqual(4);
  });

  it('marks a proposal stale when its target event was deleted', () => {
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    store.add(proposalFrom(doc.score, 'A', rework(doc.score, 'D5h{-} F#5h{-ri}')));
    const target = doc.score.measures[4]!.voices[S1]![0]!;
    doc.execute({ type: 'deleteEvent', eventId: target.id });
    expect(store.status('A')).toBe('stale'); // the range changed
  });
});
