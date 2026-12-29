import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ProposalStore, ScoreDocument, applyCommand, applyNotation, createScore, createSequentialIds, parseMusicXml, serializeNotation, setCrossStaff, writeMusicXml } from '@allegroscore/core';
import type { Score } from '@allegroscore/core';
import { DEFAULT_RENDER_OPTIONS, LruCache, ScoreRenderer, VerovioEngine, WorkerBackend, extractEventIds, handleRenderRequest, hashString } from './index';
import type { RenderBackend, RenderRequest, WorkerLike } from './index';

const choir = (): Score => parseMusicXml(readFileSync(new URL('../../core/fixtures/choir-gloria.musicxml', import.meta.url), 'utf8'), createSequentialIds(5000)).score;

let engine: VerovioEngine;
beforeAll(async () => {
  engine = await VerovioEngine.create();
}, 30000);

/** A backend that runs the real engine in-process and counts calls. */
function countingBackend() {
  const state = { calls: 0 };
  const backend: RenderBackend = {
    async render(req: RenderRequest) {
      state.calls++;
      return handleRenderRequest(engine, req);
    },
  };
  return { backend, state };
}

describe('LruCache and hashString', () => {
  it('evicts the least recently used entry', () => {
    const c = new LruCache<number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect([c.has('a'), c.has('b'), c.has('c')]).toEqual([true, false, true]);
    expect(() => new LruCache(0)).toThrow();
  });
  it('hashes differently for different input and identically for the same', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
    expect(hashString('abc')).toHaveLength(16);
  });
});

describe('VerovioEngine', () => {
  it('renders the choir fixture to one page and keeps every event ID in the SVG', () => {
    const score = choir();
    const { backend } = countingBackend();
    return new ScoreRenderer(backend).render(score).then((r) => {
      expect(r.pageCount).toBe(1);
      expect(r.svg.startsWith('<svg')).toBe(true);
      const expected = score.measures.flatMap((m) => Object.values(m.voices).flatMap((events) => events.map((e) => e.id)));
      const present = new Set(r.eventIds);
      // Chord notes (piano) are single events whose first note carries the event ID.
      expect(expected.filter((id) => !present.has(id))).toEqual([]);
    });
  });

  it('renders empty bars, and reports unloadable input as an error response', () => {
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 2 }, createSequentialIds());
    return new ScoreRenderer(countingBackend().backend).render(score).then((r) => {
      expect(r.pageCount).toBe(1);
      const bad = handleRenderRequest(engine, { id: 7, xml: 'not xml', options: { pageWidth: 2000, scale: 40 } });
      expect(bad).toMatchObject({ id: 7, ok: false });
    });
  });

  it('extractEventIds finds notes, rests and chords only', () => {
    expect(extractEventIds('<g id="a" class="note"></g><g id="b" class="rest"></g><g id="c" class="stem"></g><g id="d" class="chord">')).toEqual(['a', 'b', 'd']);
  });
});

describe('system breaks', () => {
  it('a bar marked "new system" starts a new line, and the break survives MusicXML', async () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 4 }, createSequentialIds());
    const systems = async (sc: Score) => ((await new ScoreRenderer(countingBackend().backend).render(sc)).svg.match(/class="system"/g) ?? []).length;
    expect(await systems(score)).toBe(1);
    score = applyCommand(score, { type: 'setMeasure', measureId: score.measures[2]!.id, patch: { systemBreak: true } });
    expect(await systems(score)).toBe(2);
    const back = parseMusicXml(writeMusicXml(score), createSequentialIds(900)).score;
    expect(back.measures.map((m) => Boolean(m.systemBreak))).toEqual([false, false, true, false]);
    // plain MusicXML from elsewhere also works
    expect(await systems(back)).toBe(2);
  });
});

describe('cross-staff notes', () => {
  it('a note marked for the other staff is drawn on it', async () => {
    const score0 = createScore({ parts: [{ id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }], measures: 1 }, createSequentialIds());
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }] };
    const r = applyNotation(score0, '#allegro 0.2\nm1\nPNO@1: C5q !staff2 E4q G5q C6q\nPNO@2: C3w', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    const doc = new ScoreDocument(score0);
    doc.execute({ type: 'batch', commands: r.commands });
    const events = doc.score.measures[0]!.voices['PNO:0:1']!;
    const out = await new ScoreRenderer(countingBackend().backend).render(doc.score);
    const plain = await new ScoreRenderer(countingBackend().backend).render(applyCommand(doc.score, setCrossStaff(doc.score, events[1]!.id, null)));
    // The note stays in its own voice, so Verovio keeps it in the first staff's group but draws it lower, on the second staff.
    const headY = (svg: string, id: string) => Number(new RegExp(`id="${id}"[\\s\\S]*?translate\\(-?[\\d.]+, (-?[\\d.]+)\\)`).exec(svg)![1]);
    expect(headY(out.svg, events[1]!.id)).toBeGreaterThan(headY(plain.svg, events[1]!.id) + 500);
    expect(headY(out.svg, events[0]!.id)).toBe(headY(plain.svg, events[0]!.id));
  });
});

describe('nested slurs', () => {
  it('draws a phrase slur over note slurs (three slurs in all)', async () => {
    const score0 = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
    const r = applyNotation(score0, '#allegro 0.2\nm1\nS1: (2(C5q D5q) (E5q F5q))2', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    const doc = new ScoreDocument(score0);
    doc.execute({ type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(doc.score);
    expect((out.svg.match(/class="slur"/g) ?? []).length).toBe(3);
  });
});

describe('print layout', () => {
  it('paginates to real pages, honours page breaks and heads the first page with the title; the editing view ignores page breaks', async () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 6, title: 'Printed piece' } as never, createSequentialIds());
    score = { ...score, title: 'Printed piece' };
    const renderer = new ScoreRenderer(countingBackend().backend);
    const a4 = { pageWidth: 4200, pageHeight: 5940, scale: 50 };
    const one = await renderer.render(score, a4);
    expect(one.pageCount).toBe(1);
    expect(one.pages).toHaveLength(1);
    expect(one.pages![0]).toContain('Printed piece');
    const broken = applyCommand(score, { type: 'setMeasure', measureId: score.measures[3]!.id, patch: { pageBreak: true } });
    const two = await renderer.render(broken, a4);
    expect(two.pageCount).toBe(2);
    expect(two.pages).toHaveLength(2);
    // the continuous editing view shows everything on one page whatever the page breaks say
    const edit = await renderer.render(broken);
    expect(edit.pageCount).toBe(1);
    expect(edit.pages).toBeUndefined();
    expect((edit.svg.match(/class="measure"/g) ?? []).length).toBe(6);
  });
});

describe('bar numbers in print', () => {
  it('number bars every N bars, continuing across page breaks', async () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 8 }, createSequentialIds());
    score = applyCommand(score, { type: 'setMeasure', measureId: score.measures[4]!.id, patch: { pageBreak: true } });
    const out = await new ScoreRenderer(countingBackend().backend).render(score, { pageWidth: 4200, pageHeight: 5940, scale: 50, barNumbers: 1 });
    expect(out.pageCount).toBe(2);
    const numbers = (svg: string) => [...svg.matchAll(/class="mNum[^"]*"[\s\S]*?<tspan[^>]*>(\d+)</g)].map((m) => Number(m[1]));
    expect(numbers(out.pages![1]!)).toEqual(expect.arrayContaining([6, 7, 8]));
    expect(numbers(out.pages![1]!)).not.toContain(1);
    const none = await new ScoreRenderer(countingBackend().backend).render(score, { pageWidth: 4200, pageHeight: 5940, scale: 50 });
    expect(numbers(none.pages![0]!).length).toBeLessThan(numbers(out.pages![0]!).length);
  });
});

describe('multi-bar rests', () => {
  it('collapses silent bars of a part into one rest with a number when asked', async () => {
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 6 }, createSequentialIds());
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: C5w\nm6\nS1: C5w', { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] } });
    const doc = new ScoreDocument(score);
    doc.execute({ type: 'batch', commands: r.commands });
    const renderer = new ScoreRenderer(countingBackend().backend);
    const plain = await renderer.render(doc.score);
    const collapsed = await renderer.render(doc.score, { ...DEFAULT_RENDER_OPTIONS, multiRests: true });
    expect((plain.svg.match(/class="measure"/g) ?? []).length).toBe(6);
    expect(collapsed.svg).toMatch(/class="multiRest"/);
    expect((collapsed.svg.match(/class="measure"/g) ?? []).length).toBeLessThan(6);
  });
});

describe('rendering marks', () => {
  it('renders dynamics, hairpins and slurs (Verovio accepts our MusicXML for them)', async () => {
    const nextId = createSequentialIds();
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }, { id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }], measures: 1 }, nextId);
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }, { part: 'PNO', staff: 0 }, { part: 'PNO', staff: 1 }] };
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: !mp (C5h D5h)\nPNO@1: !cresc E4h !end !f F4h\nPNO@2: C3w', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    const doc = new ScoreDocument(score);
    doc.execute({ type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(doc.score);
    expect(out.svg).toMatch(/class="dynam"/);
    expect(out.svg).toMatch(/class="hairpin"/);
    expect(out.svg).toMatch(/class="slur"/);
  });

  it('renders a rolled chord and a tremolo', async () => {
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: !arp [C5 E5 G5]h !trem2 D5h', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    const doc = new ScoreDocument(score);
    doc.execute({ type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(doc.score);
    expect(out.svg).toMatch(/class="arpeg"/);
    expect(out.svg).toMatch(/class="(bTrem|fTrem)"/);
  });

  it('renders articulations and a fermata', async () => {
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: !stacc C5h !acc !ferm D5h', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    const doc = new ScoreDocument(score);
    doc.execute({ type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(doc.score);
    expect(out.svg).toMatch(/class="artic"/);
    expect(out.svg).toMatch(/class="fermata"/);
  });

  it('shows empty bars as whole-bar rests on every staff, including piano, without changing the score', async () => {
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }, { id: 'PNO', name: 'Piano', clefs: ['treble', 'bass'] }], measures: 2, time: { beats: 3, beatType: 4 } }, createSequentialIds());
    const out = await new ScoreRenderer(countingBackend().backend).render(score);
    expect((out.svg.match(/class="mRest"/g) ?? []).length).toBe(2 * 3); // 2 bars x (S1 + 2 piano staves)
    expect(Object.keys(score.measures[0]!.voices)).toEqual([]);
  });

  it('renders repeats, endings, a rehearsal mark, a clef change, text and pedal', async () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 4 }, createSequentialIds());
    const patch = (i: number, p: Parameters<typeof applyCommand>[1] extends never ? never : object) => (score = applyCommand(score, { type: 'setMeasure', measureId: score.measures[i]!.id, patch: p as never }));
    patch(0, { repeatStart: true, rehearsal: 'A', tempo: { bpm: 80, beatUnit: 'quarter', text: 'Andante' } });
    patch(1, { ending: { numbers: '1', role: 'both' }, repeatEnd: true });
    patch(2, { ending: { numbers: '2', role: 'both' }, clefs: { 'S1:0': 'bass' }, barline: 'final' });
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: !ped "dolce" C5w', { nextId: createSequentialIds(100), range: { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] } });
    expect(r.errors).toEqual([]);
    score = applyCommand(score, { type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(score);
    // Verovio's own class names: reh = rehearsal mark, tempo = tempo marking, dir = directions such as "dolce", voltaBracket = endings
    for (const cls of ['reh', 'tempo', 'pedal', 'dir', 'ending', 'voltaBracket', 'barLine']) expect(out.svg, cls).toMatch(new RegExp(`class="([^"]* )?${cls}( [^"]*)?"`));
    expect((out.svg.match(/class="clef"/g) ?? []).length).toBeGreaterThanOrEqual(2); // the opening clef and the change to bass
  });

  it('renders ornaments, grace notes and a pick-up bar', async () => {
    let score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 3, time: { beats: 4, beatType: 4 } }, createSequentialIds());
    score = applyCommand(score, { type: 'setMeasure', measureId: score.measures[0]!.id, patch: { length: 960 } });
    const range = { fromMeasure: 0, toMeasure: 1, staves: [{ part: 'S1', staff: 0 }] };
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: G4q\nm2\nS1: !trill C5q !mord D5q !grace C#5e E5q !turn F5q', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    score = applyCommand(score, { type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(score);
    for (const cls of ['trill', 'mordent', 'turn']) expect(out.svg, cls).toMatch(new RegExp(`class="([^"]* )?${cls}( [^"]*)?"`));
    // Verovio draws grace notes as ordinary note groups (smaller), so check that every grace event ID made it into the SVG
    const graceIds = score.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.grace).map((e) => e.id);
    expect(graceIds).toHaveLength(1);
    for (const id of graceIds) expect(out.eventIds).toContain(id);
    expect(out.pageCount).toBe(1);
  });

  it('renders a triplet bracket', async () => {
    const score = createScore({ parts: [{ id: 'S1', name: 'S', clefs: ['treble'] }], measures: 1 }, createSequentialIds());
    const range = { fromMeasure: 0, toMeasure: 0, staves: [{ part: 'S1', staff: 0 }] };
    const r = applyNotation(score, '#allegro 0.2\nm1\nS1: 3:2< C5q D5q E5q > G5h', { nextId: createSequentialIds(100), range });
    expect(r.errors).toEqual([]);
    const doc = new ScoreDocument(score);
    doc.execute({ type: 'batch', commands: r.commands });
    const out = await new ScoreRenderer(countingBackend().backend).render(doc.score);
    expect(out.svg).toMatch(/class="tuplet"/);
  });
});

describe('ScoreRenderer caching', () => {
  it('serves repeat renders from cache and de-duplicates concurrent requests', async () => {
    const { backend, state } = countingBackend();
    const renderer = new ScoreRenderer(backend);
    const score = choir();
    const [a, b] = await Promise.all([renderer.render(score), renderer.render(score)]);
    expect(state.calls).toBe(1);
    expect(a.key).toBe(b.key);
    const again = await renderer.render(score);
    expect(again).toMatchObject({ fromCache: true, ms: 0 });
    expect(state.calls).toBe(1);
    await renderer.render(score, { pageWidth: 1500, scale: 46 });
    expect(state.calls).toBe(2); // different options = different cache entry
  });

  it('caches proposal previews, so switching between options is instant after the first render', async () => {
    const { backend, state } = countingBackend();
    const renderer = new ScoreRenderer(backend);
    const doc = new ScoreDocument(choir());
    const store = new ProposalStore(doc);
    const range = { fromMeasure: 4, toMeasure: 5, staves: [{ part: 'S1', staff: 0 }] };
    const text = serializeNotation(doc.score, range).replace(/^m5\nS1: .*$/m, 'm5\nS1: D5h{-} F#5h{-ri}');
    const r = applyNotation(doc.score, text, { nextId: createSequentialIds(9000), range });
    const p = store.add({ id: 'A', title: 'A', range, commands: r.commands });
    await renderer.render(doc.score);
    await renderer.render(p.preview);
    expect(state.calls).toBe(2);
    expect((await renderer.render(p.preview)).fromCache).toBe(true);
    expect((await renderer.render(doc.score)).fromCache).toBe(true);
    expect(state.calls).toBe(2);
  });

  it('renders a focus slice (fewer parts and bars) much smaller than the full score', async () => {
    const renderer = new ScoreRenderer(countingBackend().backend);
    const score = choir();
    const full = await renderer.render(score);
    const focus = await renderer.renderSlice(score, { fromMeasure: 3, toMeasure: 6, parts: ['S1', 'S2', 'A1', 'PNO'] });
    expect(focus.svg.length).toBeLessThan(full.svg.length / 2);
    expect(focus.eventIds).toContain('m5-S1-1');
    expect(focus.eventIds).not.toContain('m1-S1-1');
  });

  it('propagates render failures and does not cache them', async () => {
    let calls = 0;
    const failing: RenderBackend = { async render(req) { calls++; return { id: req.id, ok: false, error: 'boom' }; } };
    const renderer = new ScoreRenderer(failing);
    await expect(renderer.renderXml('<x/>', { pageWidth: 1, scale: 1 })).rejects.toThrow('Render failed: boom');
    await expect(renderer.renderXml('<x/>', { pageWidth: 1, scale: 1 })).rejects.toThrow('boom');
    expect(calls).toBe(2);
  });
});

describe('WorkerBackend', () => {
  function fakeWorker(): WorkerLike & { crash(): void } {
    const w: WorkerLike & { crash(): void } = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(req) {
        const res = handleRenderRequest(engine, req);
        queueMicrotask(() => w.onmessage?.({ data: res }));
      },
      crash() {
        w.onerror?.({ message: 'kaboom' });
      },
    };
    return w;
  }

  it('matches responses to requests by id', async () => {
    const backend = new WorkerBackend(fakeWorker());
    const renderer = new ScoreRenderer(backend);
    const r = await renderer.render(choir());
    expect(r.pageCount).toBe(1);
  });

  it('rejects pending requests if the worker crashes or is disposed', async () => {
    const w = fakeWorker();
    w.postMessage = () => {}; // never answers
    const backend = new WorkerBackend(w);
    const p1 = backend.render({ id: 1, xml: '', options: { pageWidth: 1, scale: 1 } });
    w.crash();
    await expect(p1).rejects.toThrow('Render worker crashed: kaboom');
    const p2 = backend.render({ id: 2, xml: '', options: { pageWidth: 1, scale: 1 } });
    backend.dispose();
    await expect(p2).rejects.toThrow('disposed');
  });
});
