/**
 * Helpers for the commonest model mistake: a bar whose notes do not add up. Everything here works on the reply text and on the
 * validator's own error lines ("m4 A: duration 6 beats (quarter=1), expected 4"), so it needs no knowledge of the score.
 */

const ERROR = /^m(\d+) (\S+): duration ([\d.]+) beats \(quarter=1\), expected ([\d.]+)/;
const BASE: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };
const TOKEN = /\[[^\]]*\]\S*|\S+/g;
const EVENT = /^\(*(?:\[[^\]]*\]|[A-G](?:##|bb|#|b|n)?-?\d+|R)([whqest])(\.{0,2})/;

const strip = (n: number) => (Math.round(n * 1000) / 1000).toString();

/** Beats (quarter = 1) of one event token, or undefined if it is not a plain note, chord or rest. */
function tokenBeats(token: string): number | undefined {
  const m = EVENT.exec(token);
  if (!m) return undefined;
  const dots = m[2]!.length;
  return BASE[m[1]!]! * (dots === 0 ? 1 : dots === 1 ? 1.5 : 1.75);
}

/** Finds the line "<label>: ..." inside bar `bar` of the notation: its index in `lines`, or -1. */
function findLine(lines: string[], bar: number, label: string): number {
  let inBar = false;
  for (let i = 0; i < lines.length; i++) {
    const head = /^m(\d+)(\s|$)/.exec(lines[i]!);
    if (head) inBar = Number(head[1]) === bar;
    else if (inBar && lines[i]!.startsWith(`${label}:`)) return i;
  }
  return -1;
}

/** Adds, to each "duration" error, how the line adds up note by note, so the model can see where it went wrong. */
export function annotateDurationErrors(notation: string, errors: string[]): string[] {
  const lines = notation.split(/\r?\n/);
  return errors.map((err) => {
    const m = ERROR.exec(err);
    if (!m) return err;
    const at = findLine(lines, Number(m[1]), m[2]!);
    if (at < 0) return err;
    const body = lines[at]!.slice(m[2]!.length + 1);
    if (/[<>]|!grace|!appog/.test(body)) return err; // tuplets and grace notes do not add up simply
    let total = 0;
    const parts: string[] = [];
    for (const tok of body.match(TOKEN) ?? []) {
      const b = tokenBeats(tok);
      if (b === undefined) continue;
      total += b;
      parts.push(`${tok.replace(/\{[^}]*\}/g, '')}=${strip(total)}`);
    }
    return `${err}. Running total of your line: ${parts.join(' ')}. The bar must total exactly ${m[4]}.`;
  });
}

const REST_STEPS: [number, string][] = [[4, 'Rw'], [3, 'Rh.'], [2, 'Rh'], [1.5, 'Rq.'], [1, 'Rq'], [0.75, 'Re.'], [0.5, 'Re'], [0.25, 'Rs'], [0.125, 'Rt']];

/** Rests that add up to `beats` (quarter = 1), or undefined if that cannot be written. */
export function restsFor(beats: number): string[] | undefined {
  const out: string[] = [];
  let left = Math.round(beats * 1000) / 1000;
  for (const [v, text] of REST_STEPS) {
    while (left >= v - 1e-9) {
      out.push(text);
      left = Math.round((left - v) * 1000) / 1000;
    }
  }
  return left === 0 && out.length > 0 ? out : undefined;
}

/**
 * If every complaint is that a bar is too SHORT, pads the end of each short line with rests and returns the new notation and which lines were padded.
 * Silence is the one repair that cannot add wrong notes. Too-long bars are never touched.
 */
export function padShortBars(notation: string, errors: string[]): { notation: string; padded: string[] } | undefined {
  if (errors.length === 0) return undefined;
  const lines = notation.split(/\r?\n/);
  const padded: string[] = [];
  for (const err of errors) {
    const m = ERROR.exec(err);
    if (!m) return undefined;
    const have = Number(m[3]);
    const need = Number(m[4]);
    if (!(have < need)) return undefined;
    const rests = restsFor(need - have);
    const at = findLine(lines, Number(m[1]), m[2]!);
    if (!rests || at < 0) return undefined;
    lines[at] = `${lines[at]!.trimEnd()} ${rests.join(' ')}`;
    padded.push(`bar ${m[1]} ${m[2]}`);
  }
  return { notation: lines.join('\n'), padded };
}
