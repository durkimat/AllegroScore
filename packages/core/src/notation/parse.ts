import type { Duration } from '../duration';
import type { ClefSign, KeySignature, LyricSyllable, ScoreEvent, TimeSignature } from '../model';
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
const TOKEN = /(?:\[[^\]]*\]|\{[^}]*\}|[^\s[\]{}]+)+|\S/g;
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

function parseEvent(token: string): ParsedEvent | string {
  let m = REST.exec(token);
  if (m) return { duration: durationOf(m[1]!, m[2]!), pitches: [], tieToNext: false, lyrics: {} };
  m = NOTE.exec(token);
  const chord = m ? undefined : CHORD.exec(token);
  const g = m ?? chord;
  if (!g) {
    if (token.startsWith('!') || token.startsWith('(') || token.endsWith(')')) return `'${token}' (dynamics and slurs) are not supported yet`;
    return `bad token '${token}'`;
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
      const rest = changes.replace(/key=[A-G][#b]? (?:major|minor)|time=\d+\/\d+|tempo=q=\d+/g, '').trim();
      if (rest) errors.push(`m${current.number}: unexpected '${rest}'`);
    } else if (current && (m = /^([A-Za-z][A-Za-z0-9_@.-]*):\s*(.*)$/.exec(line))) {
      const label = m[1]!;
      const events: ParsedEvent[] = [];
      for (const token of m[2]!.match(TOKEN) ?? []) {
        const e = parseEvent(token);
        if (typeof e === 'string') errors.push(`m${current.number} ${label}: ${e}`);
        else events.push(e);
      }
      current.voices.push({ label, events });
    } else {
      errors.push(`${at}: cannot parse '${line}'`);
    }
  });

  if (!doc.version) errors.unshift('missing #allegro header');
  return { doc, errors };
}
