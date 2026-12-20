import type { Duration } from '../duration';
import { ARTICULATIONS, MARK_ARTICULATION, MARK_ORNAMENT, isDynamic, isSupportedTuplet } from '../model';
import type { Articulation, ClefSign, Dynamic, GraceKind, Ornament, Hairpin, KeySignature, LyricSyllable, ScoreEvent, TimeSignature, TupletRatio } from '../model';
import { parsePitch } from '../pitch';
import type { Pitch } from '../pitch';
import { CLEFS, LETTER_DURATION, textToKey } from './shared';

/** An event as written in the notation: no ID yet (IDs are assigned or inherited when applying). */
export type ParsedEvent = Omit<ScoreEvent, 'id'>;

export interface NotationVoice {
  label: string;
  events: ParsedEvent[];
}

export interface NotationMeasure {
  /** 1-based measure number as written (`m5`). */
  number: number;
  key?: KeySignature;
  time?: TimeSignature;
  tempo?: number;
  tempoText?: string;
  /** Clef changes by staff label. */
  clefs?: Record<string, ClefSign>;
  repeatStart?: boolean;
  systemBreak?: boolean;
  repeatEnd?: boolean;
  barline?: 'double' | 'final';
  ending?: { numbers: string; role: 'start' | 'stop' | 'both' };
  rehearsal?: string;
  /** The `chords="C Am@3"` text of the bar, unparsed (beats are 1-based; no @ means beat 1). */
  chords?: string;
  /** Bar length in ticks when it differs from the time signature (pick-up bars). */
  length?: number;
  voices: NotationVoice[];
}

export interface NotationDoc {
  version: string;
  key?: KeySignature;
  time?: TimeSignature;
  tempo?: number;
  staves: { label: string; clef: ClefSign }[];
  measures: NotationMeasure[];
}

export interface ParseResult {
  doc: NotationDoc;
  /** Prompt-ready messages, e.g. `m3 T1: bad token 'H4q'`. Empty if the text is valid. */
  errors: string[];
}

/** A token is any run of plain characters, `[chord]` groups and `{lyric}` groups with no whitespace between them (spaces inside brackets/braces are kept). */
const TOKEN = /(?:\[[^\]]*\]|\{[^}]*\}|"[^"]*"|[^\s[\]{}"]+)+|\S/g;
const NOTE = /^([A-G](?:##|bb|#|b|n)?-?\d)([whqest])(\.{0,2})(~?)(\{[^}]*\})?$/;
const CHORD = /^\[([^\]]+)\]([whqest])(\.{0,2})(~?)(\{[^}]*\})?$/;
const REST = /^R([whqest])(\.{0,2})$/;

function durationOf(letter: string, dots: string): Duration {
  return { base: LETTER_DURATION[letter]!, dots: dots.length as 0 | 1 | 2 };
}

/** Parses the `{Glo-|Lux}` lyric block (one segment per verse; empty segment = no lyric on that verse). */
export function parseLyrics(block: string): Record<number, LyricSyllable> | string {
  const inner = block.slice(1, -1);
  const lyrics: Record<number, LyricSyllable> = {};
  const segs = inner.split('|');
  for (let i = 0; i < segs.length; i++) {
    let seg = segs[i]!;
    if (seg === '') continue;
    let melisma = false;
    if (seg.endsWith('_') && seg.length > 1) {
      melisma = true;
      seg = seg.slice(0, -1);
    }
    const lead = seg.startsWith('-') && seg.length > 1;
    const trail = seg.endsWith('-') && seg.length > 1;
    const text = seg.slice(lead ? 1 : 0, trail ? -1 : undefined);
    if (text === '' || /[\s{}|]/.test(text)) return `bad lyric '${seg}'`;
    const syllabic = lead && trail ? 'middle' : trail ? 'begin' : lead ? 'end' : 'single';
    lyrics[i + 1] = melisma ? { text, syllabic, melisma } : { text, syllabic };
  }
  return lyrics;
}

function parseEvent(raw: string): ParsedEvent | string {
  // Slur marks wrap the event: `(E4q` starts a slur, `F4q)` ends one. A `)` inside a lyric block is not a slur mark.
  let token = raw;
  const slur2Start = token.startsWith('(2');
  if (slur2Start) token = token.slice(2);
  const slurStart = token.startsWith('(');
  if (slurStart) token = token.slice(1);
  const slur2Stop = token.endsWith(')2') && !/\{[^}]*$/.test(token.slice(0, -2));
  if (slur2Stop) token = token.slice(0, -2);
  const slurStop = token.endsWith(')') && !/\{[^}]*$/.test(token.slice(0, -1));
  if (slurStop) token = token.slice(0, -1);
  const e = parseBareEvent(token, raw);
  if (typeof e === 'string') return e;
  if (slurStart) e.slurStart = true;
  if (slurStop) e.slurStop = true;
  if (slur2Start) e.slur2Start = true;
  if (slur2Stop) e.slur2Stop = true;
  return e;
}

function parseBareEvent(token: string, raw: string): ParsedEvent | string {
  let m = REST.exec(token);
  if (m) return { duration: durationOf(m[1]!, m[2]!), pitches: [], tieToNext: false, lyrics: {} };
  m = NOTE.exec(token);
  const chord = m ? undefined : CHORD.exec(token);
  const g = m ?? chord;
  if (!g) {
    return `bad token '${raw}'`;
  }
  let pitches: Pitch[];
  try {
    pitches = m ? [parsePitch(m[1]!)] : g[1]!.trim().split(/\s+/).map(parsePitch);
  } catch (e) {
    return `bad pitch in '${token}': ${(e as Error).message}`;
  }
  const lyrics = g[5] ? parseLyrics(g[5]) : {};
  if (typeof lyrics === 'string') return `${lyrics} in '${token}'`;
  return { duration: durationOf(g[2]!, g[3]!), pitches, tieToNext: g[4] === '~', lyrics };
}

export function parseNotation(text: string): ParseResult {
  const errors: string[] = [];
  const doc: NotationDoc = { version: '', staves: [], measures: [] };
  let current: NotationMeasure | undefined;

  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) return;
    const at = `line ${i + 1}`;
    let m: RegExpExecArray | null;

    if ((m = /^#allegro\s+(\S+)$/.exec(line))) {
      doc.version = m[1]!;
    } else if (line.startsWith('#')) {
      errors.push(`${at}: unknown directive '${line}'`);
    } else if (!current && (m = /^key:\s*([A-G][#b]?)\s+(\w+)$/.exec(line))) {
      const key = textToKey(m[1]!, m[2]!);
      if (key) doc.key = key;
      else errors.push(`${at}: bad key '${m[1]} ${m[2]}'`);
    } else if (!current && (m = /^time:\s*(\d+)\/(\d+)$/.exec(line))) {
      doc.time = { beats: Number(m[1]), beatType: Number(m[2]) };
    } else if (!current && (m = /^tempo:\s*q=(\d+)$/.exec(line))) {
      doc.tempo = Number(m[1]);
    } else if (!current && (m = /^parts:\s*(.+)$/.exec(line))) {
      for (const def of m[1]!.split(/\s+/)) {
        const [label, clef] = def.split('=');
        if (!label || !clef || !(CLEFS as readonly string[]).includes(clef)) errors.push(`${at}: bad staff definition '${def}'`);
        else doc.staves.push({ label, clef: clef as ClefSign });
      }
    } else if ((m = /^m(\d+)(?:\s+(.*))?$/.exec(line))) {
      current = { number: Number(m[1]), voices: [] };
      doc.measures.push(current);
      const changes = m[2] ?? '';
      const k = /key=([A-G][#b]?) (major|minor)/.exec(changes);
      const t = /time=(\d+)\/(\d+)/.exec(changes);
      const tp = /tempo=q=(\d+)/.exec(changes);
      if (k) {
        const key = textToKey(k[1]!, k[2]!);
        if (key) current.key = key;
        else errors.push(`m${current.number}: bad key '${k[1]} ${k[2]}'`);
      }
      if (t) current.time = { beats: Number(t[1]), beatType: Number(t[2]) };
      if (tp) current.tempo = Number(tp[1]);
      const tt = /tempo-text="([^"]*)"/.exec(changes);
      if (tt) current.tempoText = tt[1]!;
      const ln = /length=(\d+(?:\.\d+)?)/.exec(changes);
      if (ln) {
        const ticks = Math.round(Number(ln[1]) * 960);
        if (ticks > 0 && ticks % 120 === 0) current.length = ticks;
        else errors.push(`m${current.number}: bad bar length '${ln[1]}' (in quarter notes, a multiple of a 32nd note)`);
      }
      const rh = /rehearsal="([^"]*)"/.exec(changes);
      if (rh) current.rehearsal = rh[1]!;
      const ch = /chords="([^"]*)"/.exec(changes);
      if (ch) current.chords = ch[1]!;
      if (/(^|\s)break=system(\s|$)/.test(changes)) current.systemBreak = true;
      if (/(^|\s)repeat-start(\s|$)/.test(changes)) current.repeatStart = true;
      if (/(^|\s)repeat-end(\s|$)/.test(changes)) current.repeatEnd = true;
      const bl = /barline=(double|final)/.exec(changes);
      if (bl) current.barline = bl[1] as 'double' | 'final';
      const en = /ending=([\w,.]+):(start|stop|both)/.exec(changes);
      if (en) current.ending = { numbers: en[1]!, role: en[2] as 'start' | 'stop' | 'both' };
      for (const cm of changes.matchAll(/clef\.([A-Za-z][A-Za-z0-9_@-]*)=(\w+)/g)) {
        if ((CLEFS as readonly string[]).includes(cm[2]!)) (current.clefs ??= {})[cm[1]!] = cm[2] as ClefSign;
        else errors.push(`m${current.number}: bad clef '${cm[2]}'`);
      }
      const rest = changes
        .replace(/key=[A-G][#b]? (?:major|minor)|time=\d+\/\d+|tempo=q=\d+|tempo-text="[^"]*"|length=\d+(?:\.\d+)?|rehearsal="[^"]*"|chords="[^"]*"|break=system|repeat-start|repeat-end|barline=(?:double|final)|ending=[\w,.]+:(?:start|stop|both)|clef\.[A-Za-z][A-Za-z0-9_@-]*=\w+/g, '')
        .trim();
      if (rest) errors.push(`m${current.number}: unexpected '${rest}'`);
    } else if (current && (m = /^([A-Za-z][A-Za-z0-9_@.-]*):\s*(.*)$/.exec(line))) {
      const label = m[1]!;
      const events: ParsedEvent[] = [];
      let dynamic: Dynamic | undefined;
      let hairpin: Hairpin | undefined;
      let tuplet: { ratio: TupletRatio; members: ParsedEvent[] } | undefined;
      let articulations: Articulation[] = [];
      let text: string | undefined;
      let ornament: Ornament | undefined;
      let crossStaff: number | undefined;
      let grace: GraceKind | undefined;
      let pedal: 'start' | 'stop' | 'change' | undefined;
      for (const token of m[2]!.match(TOKEN) ?? []) {
        // Tuplets: `3:2<` opens a group (3 notes in the time of 2), `>` closes it. Durations inside are written values.
        const open = /^(\d+):(\d+)<$/.exec(token);
        if (open) {
          const ratio = { actual: Number(open[1]), normal: Number(open[2]) };
          if (tuplet) errors.push(`m${current.number} ${label}: tuplets cannot be nested ('${token}' inside an open tuplet)`);
          else if (!isSupportedTuplet(ratio)) errors.push(`m${current.number} ${label}: tuplet ${ratio.actual}:${ratio.normal} is not supported (use e.g. 3:2, 5:4, 6:4, 2:3, 4:3)`);
          else tuplet = { ratio, members: [] };
          continue;
        }
        if (token === '>') {
          if (!tuplet) errors.push(`m${current.number} ${label}: '>' closes a tuplet that was not opened`);
          else if (tuplet.members.length === 0) errors.push(`m${current.number} ${label}: empty tuplet`);
          else tuplet.members.at(-1)!.tupletStop = true;
          tuplet = undefined;
          continue;
        }
        // A quoted string is text above the next note; marks like `!mf`, `!cresc`, `!dim`, `!end`, `!ped` apply to the next event in the voice.
        if (token.startsWith('"')) {
          if (token.length < 3 || !token.endsWith('"')) errors.push(`m${current.number} ${label}: bad text ${token}`);
          else text = token.slice(1, -1);
          continue;
        }
        if (token.startsWith('!')) {
          const name = token.slice(1);
          if (isDynamic(name)) dynamic = name;
          else if (name === 'cresc' || name === 'dim') hairpin = name;
          else if (name === 'end') hairpin = 'stop';
          else if (name === 'ped') pedal = 'start';
          else if (name === 'ped-end') pedal = 'stop';
          else if (name === 'ped-change') pedal = 'change';
          else if (MARK_ARTICULATION[name]) articulations.push(MARK_ARTICULATION[name]!);
          else if (MARK_ORNAMENT[name]) ornament = MARK_ORNAMENT[name];
          else if (/^staff[1-9]$/.test(name)) crossStaff = Number(name.slice(5)) - 1;
          else if (name === 'grace') grace = 'acciaccatura';
          else if (name === 'appog') grace = 'appoggiatura';
          else errors.push(`m${current.number} ${label}: unknown mark '${token}' (use !pp !p !mp !mf !f !ff !fp !sfz !cresc !dim !end !stacc !acc !ten !marc !ferm !ped !ped-end !ped-change !trill !mord !imord !turn !arp !trem1 !trem2 !trem3 !staff1 !staff2 !grace !appog)`);
          continue;
        }
        const e = parseEvent(token);
        if (typeof e === 'string') {
          errors.push(`m${current.number} ${label}: ${e}`);
        } else {
          if (dynamic) e.dynamic = dynamic;
          if (hairpin) e.hairpin = hairpin;
          if (text) e.text = text;
          if (pedal) e.pedal = pedal;
          if (ornament) e.ornament = ornament;
          if (crossStaff !== undefined) e.crossStaff = crossStaff;
          if (grace) e.grace = grace;
          if (articulations.length > 0) e.articulations = ARTICULATIONS.filter((a) => articulations.includes(a));
          dynamic = undefined;
          hairpin = undefined;
          text = undefined;
          pedal = undefined;
          ornament = undefined;
          crossStaff = undefined;
          grace = undefined;
          articulations = [];
          if (tuplet) {
            e.tuplet = tuplet.ratio;
            if (tuplet.members.length === 0) e.tupletStart = true;
            tuplet.members.push(e);
          }
          events.push(e);
        }
      }
      if (tuplet) errors.push(`m${current.number} ${label}: tuplet '${tuplet.ratio.actual}:${tuplet.ratio.normal}<' is never closed with '>'`);
      if (dynamic || hairpin || text || pedal || ornament || crossStaff !== undefined || grace || articulations.length > 0) errors.push(`m${current.number} ${label}: a !mark at the end of the bar has no note to attach to`);
      current.voices.push({ label, events });
    } else {
      errors.push(`${at}: cannot parse '${line}'`);
    }
  });

  if (!doc.version) errors.unshift('missing #allegro header');
  return { doc, errors };
}
