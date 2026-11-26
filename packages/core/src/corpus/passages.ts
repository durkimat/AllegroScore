/**
 * Learning from music, step 1 (docs/LEARNING-FROM-MUSIC.md): pick the passages of a score worth asking about, record what the engine can name in each, and keep them
 * in a backlog that people comment on. No model is involved. Nothing here says what technique a passage uses: it says why it was picked and what was measured.
 */
import { analyse, doubtfulChord, soundingNotes } from '../analysis/analyse';
import type { Analysis, SoundingNote } from '../analysis/analyse';
import type { Score } from '../model';

export type Reason = 'tune-returns' | 'texture-change' | 'unclear-harmony' | 'high-point' | 'ending';

export interface PickedPassage {
  reason: Reason;
  /** Bars counted from 1, the first bar (even a pick-up) being bar 1. */
  fromBar: number;
  toBar: number;
  /** Why it was picked, in plain words. */
  why: string;
  /** What the engine could name or measure here. */
  facts: string[];
}

export const QUESTIONS: Record<Reason, string[]> = {
  'tune-returns': ['Play both places. Does the second time feel different? How?', 'What do you think causes that: what is under the tune, how high it is, how busy or loud it is?'],
  'texture-change': ['What changes when you reach this point?', 'Does it feel like building up, calming down, a surprise, or a new section?'],
  'unclear-harmony': ['Does this stretch feel settled, tense, wandering, or something else?', 'Is there one moment that catches your ear? Which?'],
  'high-point': ['Does this feel like the high point of the song? If not, where is it?', 'What makes it feel that way, or stops it?'],
  ending: ['Does it feel finished? Completely, or left hanging?', 'How does the music tell you it is ending?'],
};

/** Drops the ranking figure a candidate was sorted by. */
const unweighted = (c: PickedPassage & { weight: number }): PickedPassage => ({ reason: c.reason, fromBar: c.fromBar, toBar: c.toBar, why: c.why, facts: c.facts });

interface Bar { voice: SoundingNote[]; others: SoundingNote[]; start: number }

const barsOf = (score: Score, notes: SoundingNote[]): Bar[] => {
  const voicePart = score.parts[0]!.id;
  return score.measures.map((_, i) => {
    const inBar = notes.filter((n) => n.bar === i);
    return { voice: inBar.filter((n) => n.part === voicePart).sort((a, b) => a.start - b.start), others: inBar.filter((n) => n.part !== voicePart), start: Math.min(...inBar.map((n) => n.start), Number.POSITIVE_INFINITY) };
  });
};

const span = (bars: Bar[], from: number, length: number) => ({ voice: bars.slice(from, from + length).flatMap((b) => b.voice), others: bars.slice(from, from + length).flatMap((b) => b.others) });
/** A tune's shape wherever it sits: each note's step from the one before, and its length. */
const shape = (v: SoundingNote[]): string => v.map((n, i) => `${i ? n.midi - v[i - 1]!.midi : 0}:${n.end - n.start}`).join(' ');
/**
 * How different the music under two appearances of a tune is: the share of notes (pitch, and when it starts counted from the tune's first note) that are in one and
 * not the other. Note lengths are ignored: one held or shortened note is not "different music".
 */
const difference = (a: { voice: SoundingNote[]; others: SoundingNote[] }, b: { voice: SoundingNote[]; others: SoundingNote[] }, moved: number): number => {
  const starts = (x: typeof a, shift: number) => new Set(x.others.map((n) => `${n.midi - shift}@${n.start - x.voice[0]!.start}`));
  const first = starts(a, 0);
  const second = starts(b, moved);
  const shared = [...first].filter((k) => second.has(k)).length;
  const all = first.size + second.size - shared;
  return all === 0 ? 0 : 1 - shared / all;
};

/** Below this share of differing notes, a tune at the same pitch is just a repeat. */
const REAL_CHANGE = 0.25;

/** A two-bar piece of tune that comes back later, either moved up or down, or with different music under it. The longest-separated, most changed come first. */
function returns(bars: Bar[]): PickedPassage[] {
  const found: (PickedPassage & { weight: number })[] = [];
  for (let a = 0; a + 2 <= bars.length; a++) {
    const first = span(bars, a, 2);
    // a real tune: enough notes, more than one pitch, and something in both bars
    if (first.voice.length < 5 || new Set(first.voice.map((n) => n.midi)).size < 3 || bars[a]!.voice.length === 0 || bars[a + 1]!.voice.length === 0) continue;
    for (let b = a + 2; b + 2 <= bars.length; b++) {
      const second = span(bars, b, 2);
      if (shape(first.voice) !== shape(second.voice)) continue;
      const moved = second.voice[0]!.midi - first.voice[0]!.midi;
      // compared after moving the second one back, so a plain transposition counts as the same music
      const changed = difference(first, second, moved);
      if (moved === 0 && changed < REAL_CHANGE) continue;
      const how = moved !== 0 ? `${Math.abs(moved)} semitones ${moved > 0 ? 'higher' : 'lower'}` : 'at the same pitch, with different music under it';
      found.push({ reason: 'tune-returns', fromBar: b + 1, toBar: b + 2, why: `The tune of bars ${a + 1}-${a + 2} comes back here ${how}. Compare the two places.`, facts: [`Same note lengths and steps as bars ${a + 1}-${a + 2}.`, `Under the tune: ${first.others.length} notes the first time, ${second.others.length} this time; about ${Math.round(100 * changed)}% differ in pitch or timing${moved !== 0 ? ', after allowing for the move' : ''}.`], weight: changed * 1000 + (moved !== 0 ? 300 : 0) + (b - a) });
      break;
    }
  }
  return found.sort((x, y) => y.weight - x.weight).map(unweighted);
}

/** Places where the music under the tune becomes much busier or thinner, or moves far up or down. */
function textureChanges(bars: Bar[]): PickedPassage[] {
  const found: (PickedPassage & { weight: number })[] = [];
  for (let i = 2; i + 2 <= bars.length; i++) {
    const before = span(bars, i - 2, 2).others;
    const after = span(bars, i, 2).others;
    if (before.length < 4 || after.length < 4) continue;
    const ratio = after.length / before.length;
    const low = (x: SoundingNote[]) => x.reduce((s, n) => s + n.midi, 0) / x.length;
    const shift = low(after) - low(before);
    const changes = [
      ...(ratio >= 1.75 ? [`much busier (${before.length} notes in the two bars before, ${after.length} here)`] : []),
      ...(ratio <= 0.57 ? [`much thinner (${before.length} notes in the two bars before, ${after.length} here)`] : []),
      ...(Math.abs(shift) >= 9 ? [`${shift > 0 ? 'higher' : 'lower'} by about ${Math.round(Math.abs(shift))} semitones on average`] : []),
    ];
    if (changes.length > 0) found.push({ reason: 'texture-change', fromBar: i, toBar: i + 2, why: `From bar ${i + 1} the accompaniment is ${changes.join(' and ')}.`, facts: [], weight: Math.abs(Math.log(ratio)) + Math.abs(shift) / 12 });
  }
  return found.sort((x, y) => y.weight - x.weight).map(unweighted);
}

/** The two bars where the engine is least sure what the harmony is. */
function unclear(bars: Bar[], a: Analysis): PickedPassage[] {
  const scored = bars.slice(0, -1).map((_, i) => {
    const chords = a.harmony.filter((h) => h.chord && (h.bar === i || h.bar === i + 1));
    const doubt = chords.filter(doubtfulChord).length;
    const odd = a.nonChordTones.filter((t) => t.kind === 'other' && (t.bar === i || t.bar === i + 1)).length;
    return { i, doubt, odd, chords: chords.length, score: chords.length >= 3 ? doubt / chords.length + odd / 20 : 0 };
  });
  return scored.filter((x) => x.doubt >= 3 && x.doubt / x.chords >= 0.6).sort((x, y) => y.score - x.score || y.doubt - x.doubt)
    .map((x) => ({ reason: 'unclear-harmony' as const, fromBar: x.i + 1, toBar: x.i + 2, why: 'The engine is unsure of most of the chords here. That can mean something interesting, or only that it reads this badly.', facts: [`${x.doubt} of ${x.chords} chord readings are doubtful; ${x.odd} notes outside its chords have no name.`] }));
}

function highPoint(bars: Bar[]): PickedPassage[] {
  const all = bars.flatMap((b, i) => b.voice.map((n) => ({ n, i })));
  if (all.length === 0) return [];
  const top = Math.max(...all.map((x) => x.n.midi));
  const times = all.filter((x) => x.n.midi === top);
  const at = times.at(-1)!.i;
  return [{ reason: 'high-point', fromBar: Math.max(1, at), toBar: Math.min(bars.length, at + 2), why: `The singer's highest note is here${times.length > 1 ? ` (it is reached ${times.length} times in the song; this is the last)` : ' and nowhere else'}.`, facts: [`${Math.round((100 * at) / bars.length)}% of the way through.`] }];
}

function ending(bars: Bar[]): PickedPassage[] {
  const lastSung = bars.reduce((last, b, i) => (b.voice.length > 0 ? i : last), -1);
  if (lastSung < 0) return [];
  const after = bars.length - 1 - lastSung;
  return [{ reason: 'ending', fromBar: Math.max(1, lastSung), toBar: bars.length, why: after >= 2 ? `The singer stops at bar ${lastSung + 1} and the instrument carries on for ${after} bars.` : 'The close of the song.', facts: [] }];
}

const QUOTA: [Reason, number][] = [['tune-returns', 2], ['texture-change', 2], ['unclear-harmony', 1], ['high-point', 1], ['ending', 1]];
const overlaps = (a: PickedPassage, b: PickedPassage) => a.fromBar <= b.toBar && b.fromBar <= a.toBar;

/** What the engine can name inside some bars. */
function named(a: Analysis, from: number, to: number): string[] {
  const inside = <T extends { bar: number }>(x: T) => x.bar >= from - 1 && x.bar <= to - 1;
  const cadences = a.cadences.filter(inside).map((c) => `${c.kind} cadence at bar ${c.bar + 1}`);
  const kinds = a.nonChordTones.filter(inside).filter((t) => t.kind !== 'other').reduce<Record<string, number>>((m, t) => ({ ...m, [t.kind]: (m[t.kind] ?? 0) + 1 }), {});
  const chords = a.harmony.filter((h) => h.symbol && inside(h)).map((h) => `${h.symbol}${doubtfulChord(h) ? '?' : ''}`);
  return [
    ...(cadences.length ? [`Cadences: ${cadences.join(', ')}.`] : []),
    ...(Object.keys(kinds).length ? [`Notes outside the chords: ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')}.`] : []),
    ...(chords.length ? [`Chords as the engine reads them (? = doubtful): ${chords.join(' ')}.`] : []),
  ];
}

export function interestingPassages(score: Score): PickedPassage[] {
  const a = analyse(score, { fromMeasure: 0, toMeasure: score.measures.length - 1 });
  const bars = barsOf(score, soundingNotes(score, 0, score.measures.length - 1));
  const candidates: Record<Reason, PickedPassage[]> = { 'tune-returns': returns(bars), 'texture-change': textureChanges(bars), 'unclear-harmony': unclear(bars, a), 'high-point': highPoint(bars), ending: ending(bars) };
  const picked: PickedPassage[] = [];
  for (const [reason, count] of QUOTA) {
    let taken = 0;
    for (const p of candidates[reason]) {
      if (taken === count) break;
      // the same bars are asked about once for each reason; two passages of one reason must not overlap
      if (picked.some((x) => x.reason === reason && overlaps(x, p))) continue;
      picked.push({ ...p, facts: [...p.facts, ...named(a, p.fromBar, p.toBar)] });
      taken++;
    }
  }
  return picked.sort((x, y) => x.fromBar - y.fromBar);
}

/* ---- the backlog ---- */

export type Status = 'new' | 'heard' | 'matched' | 'confirmed' | 'rejected' | 'for a professional';

export interface BacklogItem extends PickedPassage {
  id: string;
  piece: string;
  file: string;
  status: Status;
  /** Added later; a model's idea of what is going on, always with the model's name. */
  modelGuess: { model: string; text: string; entry?: string } | null;
  comments: { by: string; text: string; date: string }[];
  /** Library entries someone has matched to this passage. */
  matches: string[];
  /** Set when a later run no longer picks a passage that people had already worked on. */
  noLongerPicked?: boolean;
}

export function backlogItems(piece: string, file: string, passages: PickedPassage[]): BacklogItem[] {
  return passages.map((p) => ({ id: `${file}:${p.reason}:${p.fromBar}-${p.toBar}`, piece, file, ...p, status: 'new' as const, modelGuess: null, comments: [], matches: [] }));
}

const touched = (i: BacklogItem) => i.status !== 'new' || i.comments.length > 0 || i.matches.length > 0 || i.modelGuess !== null;

/** A new run refreshes the facts but never loses what people have added. */
export function mergeBacklog(old: BacklogItem[], fresh: BacklogItem[]): BacklogItem[] {
  const before = new Map(old.map((i) => [i.id, i]));
  const now = new Set(fresh.map((i) => i.id));
  const merged = fresh.map((i) => {
    const was = before.get(i.id);
    return was ? { ...i, status: was.status, comments: was.comments, matches: was.matches, modelGuess: was.modelGuess } : i;
  });
  return [...merged, ...old.filter((i) => !now.has(i.id) && touched(i)).map((i) => ({ ...i, noLongerPicked: true }))];
}

export function backlogReport(items: BacklogItem[]): string {
  const out = ['# What is going on here? Passages to listen to', '',
    'Open the song in the app (files are in `benchmarks/learning/scores/`), go to the bars and play them. Answer in your own words: no theory terms are needed, and "I can\'t tell" is a useful answer. Bar numbers count the first bar, even a pick-up, as bar 1.', '',
    'The engine did not choose these because it knows what technique is used. It chose them because something measurable happens there.', ''];
  for (const file of [...new Set(items.map((i) => i.file))]) {
    const mine = items.filter((i) => i.file === file);
    out.push(`## ${mine[0]!.piece}`, `File: \`scores/${file}\``, '');
    for (const i of mine) {
      out.push(`### Bars ${i.fromBar}-${i.toBar}${i.noLongerPicked ? ' (no longer picked)' : ''}`, i.why, '', ...QUESTIONS[i.reason].map((q) => `- ${q}`), '', '**Your answer:** ', '',
        '<details><summary>What the engine measured and could name (read after listening)</summary>', '', ...(i.facts.length ? i.facts.map((f) => `- ${f}`) : ['- Nothing it can name.']), '', '</details>', '',
        ...i.comments.map((c) => `> ${c.by}, ${c.date}: ${c.text}`), '');
    }
  }
  return out.join('\n');
}
