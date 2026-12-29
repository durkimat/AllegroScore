// The rules engine reports in theory shorthand ("m2 A1/T1: parallel fifths (D4-G3 to E4-A3)"), which suits the AI and the tests.
// On screen it is said in words first, with the theory term kept, and a short reason for those who ask.

export interface Plain {
  /** "Bar 2", or "Bars 2 to 3". Empty when the message does not say. */
  where: string;
  /** What happened, naming the parts. */
  title: string;
  /** The notes or numbers concerned. */
  notes?: string;
  /** Why it matters, in one or two ordinary sentences. */
  why?: string;
}

type Say = (who: string[], m: RegExpExecArray) => { title: string; notes?: string; why: string };

const and = (who: string[]) => (who.length === 2 && who[0] === who[1] ? `Two ${who[0]} voices` : who.join(' and '));
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const beats = (n: string) => `${n} quarter-note beat${n === '1' ? '' : 's'}`;

const SAYINGS: [RegExp, Say][] = [
  [/^parallel (fifths|octaves) \((.+) to (.+)\)/, (w, m) => ({ title: `${and(w)} move in parallel ${m[1]}`, notes: `${m[2]}, then ${m[3]}`, why: `Both parts move the same way and stay ${m[1] === 'fifths' ? 'a fifth' : 'an octave'} apart, so for a moment they stop sounding like two separate lines.` })],
  [/^double each other in (\w+) for (\d+) notes/, (w, m) => ({ title: `${and(w)} sing or play the same line in ${m[1]}`, notes: `${m[2]} notes in a row`, why: 'This is fine if you mean one part to reinforce the other. If not, you have one line fewer than you think.' })],
  [/^hidden (fifth|octave)/, (w, m) => ({ title: `${and(w)} move the same way into ${m[1] === 'fifth' ? 'a fifth' : 'an octave'}`, notes: `"hidden ${m[1]}" between the top and bottom parts`, why: 'Arriving like this draws the ear to the interval, much as parallel fifths or octaves do. Moving the parts in opposite directions avoids it.' })],
  [/^voices cross \((\S+) is below (\S+)\)/, (w, m) => ({ title: `${and(w)} cross over`, notes: `${m[1]} is below ${m[2]}`, why: 'The part that should be higher goes underneath, which makes each line harder to follow by ear.' })],
  [/^more than an octave apart \((\d+) semitones\)/, (w, m) => ({ title: `${and(w)} are more than an octave apart`, notes: `${m[1]} semitones`, why: 'A wide gap between neighbouring upper parts can leave a hole in the sound.' })],
  [/^(\S+) is outside the usual \S+ range \((.+)\)/, (w, m) => ({ title: `${and(w)}: ${m[1]} is outside the comfortable range`, notes: `usual range ${m[2]!.replace('-', ' to ')}`, why: 'Most singers or players of this part would find the note hard or impossible.' })],
  [/^(a .*(?:leap|tritone).*)/, (w, m) => ({ title: `${and(w)}: a hard jump between notes`, notes: m[1]!, why: 'Big or awkward jumps are hard to sing in tune and can break up a melody.' })],
  [/^the note (\S+) is repeated (\d+) times/, (w, m) => ({ title: `${and(w)} stays on one note`, notes: `${m[1]}, ${m[2]} times in a row`, why: 'A line that does not move for a long time can sound static. It may be what you want.' })],
  [/^the leading tone (\S+) leaps to (\S+);/, (w, m) => ({ title: `${and(w)}: the 7th note of the key does not rise to the home note`, notes: `leading tone ${m[1]} jumps to ${m[2]}`, why: 'The 7th note of the scale pulls strongly up to the home note, so the ear expects it to go there.' })],
  [/^the leading tone is doubled \((\S+) and (\S+)\)/, (w, m) => ({ title: `${and(w)} both have the 7th note of the key`, notes: `doubled leading tone, ${m[1]} and ${m[2]}`, why: 'That note wants to rise to the home note. If both parts follow it you get parallel octaves; if one does not, it sounds unfinished.' })],
  [/^(right|left) hand: (.+?) is a stretch of (.+?); (.+)$/, (w, m) => ({ title: `${and(w)}, ${m[1]} hand: a wide stretch`, notes: `${m[2]} is ${m[3]}`, why: `${capital(m[4]!)}.` })],
  [/^(right|left) hand: (.+?); (.+)$/, (w, m) => ({ title: `${and(w)}, ${m[1]} hand: ${m[2]!.replace(/ \(.*\)$/, '')}`, ...(/\((.*)\)$/.exec(m[2]!) ? { notes: /\((.*)\)$/.exec(m[2]!)![1]! } : {}), why: `${capital(m[3]!)}.` })],
  [/^(\S+) is held into a dissonance with (.+?) but then goes to (\S+);/, (w, m) => ({ title: `${and(w)}: a held, clashing note does not step down`, notes: `suspension: ${m[1]} against ${m[2]}, then ${m[3]}`, why: 'A note held over so that it clashes (a suspension) sounds settled when it moves down to the next note of the scale.' })],
  [/^duration ([\d.]+) beats \(quarter=1\), expected ([\d.]+)/, (w, m) => ({ title: `${and(w)}: the bar does not add up`, notes: `it has ${beats(m[1]!)} and needs ${m[2]}`, why: 'Every bar has to last as long as the time signature says.' })],
];

/** `names` maps the part ids used in messages to the names on the score. Anything not recognised is passed through unchanged. */
export function plain(message: string, names: ReadonlyMap<string, string> = new Map()): Plain {
  const head = /^m(\d+)(?:-(\d+))? ([^\s:]+):? (.*)$/s.exec(message);
  if (!head) return { where: '', title: message };
  const [, from, to, ids, rest] = head;
  const where = to ? `Bars ${from} to ${to}` : `Bar ${from}`;
  const who = ids!.split('/').map((id) => names.get(id) ?? id);
  for (const [pattern, say] of SAYINGS) {
    const m = pattern.exec(rest!);
    if (m) return { where, ...say(who, m) };
  }
  return { where, title: `${and(who)}: ${capital(rest!)}` };
}

/** The same as one line, for lists where there is no room for more. */
export function plainLine(message: string, names?: ReadonlyMap<string, string>): string {
  const p = plain(message, names);
  return p.where ? `${p.where}: ${p.title}${p.notes ? ` (${p.notes})` : ''}` : p.title;
}
