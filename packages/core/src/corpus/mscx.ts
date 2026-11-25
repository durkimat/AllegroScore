import { parseXml } from '../musicxml/xml';
import type { El } from '../musicxml/xml';
import type { EventPiece, NoteEvent } from './events';

const BASE: Record<string, number> = { long: 15360, breve: 7680, whole: 3840, half: 1920, quarter: 960, eighth: 480, '16th': 240, '32nd': 120, '64th': 60, '128th': 30 };
/** Spells a note from its MIDI number and MuseScore's pitch-spelling code (14 is C, each step up is a fifth): `Eb4`. */
export function spellMscx(midi: number, tpc: number): string {
  const letters = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = letters[((tpc + 1) % 7 + 7) % 7]!;
  const acc = Math.floor((tpc + 1) / 7) - 2;
  const octave = Math.floor((midi - acc - base[letter]!) / 12) - 1;
  return `${letter}${acc > 0 ? '#'.repeat(acc) : 'b'.repeat(-acc)}${octave}`;
}
const kid = (e: El, name: string): El | undefined => e.children.find((c) => c.name === name);
const kids = (e: El, name: string): El[] => e.children.filter((c) => c.name === name);
const frac = (s: string): number => { const [a, b] = s.split('/').map(Number); return b ? (a ?? 0) / b : Number(a); };

/**
 * Reads a MuseScore file (.mscx, versions 3 and 4) into the flat note list. Only what statistics need: notes, rests, durations, dots, tuplets, ties,
 * grace notes and the kind of each part. Returns undefined if the file has no readable music.
 */
export function readMscx(xml: string): EventPiece | undefined {
  let root: El;
  try { root = parseXml(xml); } catch { return undefined; }
  const score = root.name === 'museScore' ? kid(root, 'Score') : undefined;
  if (!score) return undefined;
  // which staves belong to which part, and what kind of part it is
  const staffRole = new Map<string, { role: NoteEvent['role']; part: string }>();
  kids(score, 'Part').forEach((part, pi) => {
    const id = (kid(kid(part, 'Instrument') ?? part, 'instrumentId')?.text ?? '').toLowerCase();
    const name = (kid(part, 'trackName')?.text ?? '').toLowerCase();
    const role: NoteEvent['role'] = id.startsWith('voice') || /voice|soprano|alto|tenor|bass|choir/.test(name) ? 'voice' : id.startsWith('keyboard') || /piano|organ|keyboard|harp/.test(name) ? 'keys' : 'other';
    for (const s of kids(part, 'Staff')) staffRole.set(s.attrs.id ?? '', { role, part: `P${pi + 1}` });
  });
  const staves = kids(score, 'Staff');
  if (staves.length === 0) return undefined;

  // bar lengths from the first staff: a measure's own length if it has one (pick-ups, odd bars), otherwise the time signature in force
  let sig = { n: 4, d: 4 };
  let keyFifths: number | undefined;
  let firstSig: { n: number; d: number } | undefined;
  const barLengths: number[] = [];
  for (const m of kids(staves[0]!, 'Measure')) {
    for (const v of kids(m, 'voice')) {
      const ts = kid(v, 'TimeSig');
      if (ts) { sig = { n: Number(kid(ts, 'sigN')?.text ?? sig.n), d: Number(kid(ts, 'sigD')?.text ?? sig.d) }; firstSig ??= sig; }
      const ks = kid(v, 'KeySig');
      if (ks && keyFifths === undefined) keyFifths = Number(kid(ks, 'accidental')?.text ?? 0);
    }
    barLengths.push(Math.round((m.attrs.len ? frac(m.attrs.len) : sig.n / sig.d) * 3840));
  }
  const barStarts: number[] = [];
  let at = 0;
  for (const l of barLengths) { barStarts.push(at); at += l; }

  const events: NoteEvent[] = [];
  for (const staff of staves) {
    const who = staffRole.get(staff.attrs.id ?? '') ?? { role: 'other' as const, part: 'P0' };
    kids(staff, 'Measure').forEach((m, bar) => {
      if (bar >= barLengths.length) return;
      kids(m, 'voice').forEach((v, vi) => {
        let offset = 0;
        const tuplets: { n: number; a: number }[] = [];
        for (const el of v.children) {
          if (el.name === 'Tuplet') tuplets.push({ n: Number(kid(el, 'normalNotes')?.text ?? 2), a: Number(kid(el, 'actualNotes')?.text ?? 3) });
          else if (el.name === 'endTuplet') tuplets.pop();
          else if (el.name === 'Rest' || el.name === 'Chord') {
            const type = kid(el, 'durationType')?.text ?? 'quarter';
            const dots = Number(kid(el, 'dots')?.text ?? 0);
            let dur = type === 'measure' ? (kid(el, 'duration') ? frac(kid(el, 'duration')!.text) * 3840 : barLengths[bar]!) : (BASE[type] ?? 960) * (2 - 0.5 ** dots);
            for (const t of tuplets) dur = (dur * t.n) / t.a;
            const grace = el.children.some((c) => /^(acciaccatura|appoggiatura|grace\d+.*)$/.test(c.name));
            const notes = el.name === 'Chord' ? kids(el, 'Note') : [];
            const tiedFromPrev = notes.length > 0 && notes.every((n) => kids(n, 'Spanner').some((s) => s.attrs.type === 'Tie' && kid(s, 'prev')));
            events.push({ role: who.role, part: who.part, staff: Number(staff.attrs.id ?? 0), voice: vi, bar, start: barStarts[bar]! + offset, dur: grace ? 0 : dur, pitches: notes.map((n) => Number(kid(n, 'pitch')?.text ?? 0)).filter((p) => p > 0), tuplet: tuplets.length > 0, dots, tiedFromPrev, grace, names: notes.filter((n) => Number(kid(n, 'pitch')?.text ?? 0) > 0).map((n) => spellMscx(Number(kid(n, 'pitch')!.text), Number(kid(n, 'tpc')?.text ?? 14))) });
            if (!grace) offset += dur;
          }
        }
      });
    });
  }
  return events.some((e) => e.pitches.length > 0) ? { events, barLengths, barStarts, ...(keyFifths !== undefined ? { keyFifths } : {}), ...(firstSig ? { time: { beats: firstSig.n, beatType: firstSig.d } } : {}) } : undefined;
}
