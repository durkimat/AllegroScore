import { TICKS_PER_QUARTER, durationTicks } from '../duration';
import type { Dots, Duration, DurationBase } from '../duration';
import type { IdGenerator } from '../ids';
import { isValidId } from '../ids';
import type { PartMix, ClefSign, KeySignature, LyricSyllable, Measure, Part, PartTransposition, Score, ScoreEvent, TimeSignature } from '../model';
import { ARTICULATIONS, cleanMix, eventTicks, isDynamic, isSupportedTuplet, measureLength, staffKey, voiceKey } from '../model';
import type { Articulation, Dynamic, Hairpin, Ornament, TupletRatio } from '../model';
import { isStep, spellMidi } from '../pitch';
import { drumAtPosition } from '../drums';
import { soundingKey, soundingPitch } from '../written';
import { soundForProgram } from '../sounds';
import { styleInfo } from '../knowledge';
import { chordKindFromXml, formatChordSymbol } from '../chords';
import type { ChordRoot } from '../chords';
import { sanitizePassages } from '../passages';
import type { Passage } from '../passages';
import type { Pitch } from '../pitch';
import { child, childText, childrenNamed, parseXml } from './xml';
import type { El } from './xml';

export interface ImportWarning {
  /** Short machine-readable category, e.g. `ignored-element`. */
  code: string;
  message: string;
  /** Where in the score: part id and 1-based measure number when known. */
  part?: string;
  measure?: number;
}

export class MusicXmlImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MusicXmlImportError';
  }
}

/** A dynamic/hairpin direction waiting for the next note on its staff (and voice, if the direction names one). */
interface PendingDirection {
  staff: number;
  voice?: string;
  dynamic?: Dynamic;
  hairpin?: Hairpin | undefined;
  text?: string;
  pedal?: 'start' | 'stop' | 'change';
  ottava?: '8va' | '8vb';
}

export interface ImportResult {
  score: Score;
  /** Things in the file that the model cannot represent (yet) and were therefore dropped. Never silent. */
  warnings: ImportWarning[];
}

const TYPE_TO_BASE: Record<string, DurationBase | undefined> = { whole: 'whole', half: 'half', quarter: 'quarter', eighth: 'eighth', '16th': '16th', '32nd': '32nd' };
const BASES: DurationBase[] = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd'];
const DOTS: Dots[] = [0, 1, 2];
const TICKS_TO_DURATION = new Map<number, Duration>();
for (const base of BASES) for (const dots of DOTS) TICKS_TO_DURATION.set(durationTicks({ base, dots }), { base, dots });

/** Measure-level elements we knowingly do not import yet; each kind produces one warning per part. */
const IGNORED_MEASURE_ELEMENTS = new Set(['figured-bass', 'grouping', 'link', 'bookmark']);

function clefFrom(el: El | undefined): ClefSign {
  if (!el) return 'treble';
  const sign = childText(el, 'sign');
  const octave = Number(childText(el, 'clef-octave-change') ?? 0);
  if (sign === 'G') return octave < 0 ? 'treble8vb' : octave > 0 ? 'treble8va' : 'treble';
  if (sign === 'F') return 'bass';
  if (sign === 'C') return childText(el, 'line') === '4' ? 'tenor' : 'alto';
  if (sign === 'percussion') return 'percussion';
  return 'treble';
}

/**
 * Imports partwise MusicXML into the score model.
 * - Supported: parts, staves, voices, notes, chords, rests, ties, dots, lyrics, key/time/clef, tempo (`<sound tempo>`).
 * - Unsupported content is reported in `warnings`. Rhythms that cannot be represented (tuplets, odd durations) are an error:
 *   the import fails loudly rather than corrupting the rhythm.
 * - Compressed `.mxl` must be unzipped by the caller first.
 */
export function parseMusicXml(xml: string, nextId: IdGenerator): ImportResult {
  const root = parseXml(xml);
  if (root.name === 'score-timewise') throw new MusicXmlImportError('Timewise MusicXML is not supported; export as partwise');
  if (root.name !== 'score-partwise') throw new MusicXmlImportError(`Expected <score-partwise>, found <${root.name}>`);

  const warnings: ImportWarning[] = [];
  const warned = new Set<string>();
  const warnOnce = (code: string, message: string, part?: string, measure?: number) => {
    const key = `${code}|${part ?? ''}|${message}`;
    if (warned.has(key)) return;
    warned.add(key);
    const w: ImportWarning = { code, message };
    if (part !== undefined) w.part = part;
    if (measure !== undefined) w.measure = measure;
    warnings.push(w);
  };

  const partNames = new Map<string, string>();
  const partSounds = new Map<string, string>();
  const drumInstruments = new Map<string, Map<string, number>>();
  const partList = child(root, 'part-list');
  if (!partList) throw new MusicXmlImportError('Missing <part-list>');
  for (const sp of childrenNamed(partList, 'score-part')) {
    const id = sp.attrs.id;
    if (!id) throw new MusicXmlImportError('<score-part> without id');
    partNames.set(id, childText(sp, 'part-name') ?? id);
    const program = Number(childText(child(sp, 'midi-instrument') ?? { name: '', attrs: {}, children: [], text: '' }, 'midi-program'));
    const sound = Number.isInteger(program) && program > 0 ? soundForProgram(program) : undefined;
    if (sound) partSounds.set(id, sound);
    // drums: each instrument names its General MIDI drum (midi-unpitched is 1-based)
    const byInstrument = new Map<string, number>();
    for (const mi of childrenNamed(sp, 'midi-instrument')) {
      const u = Number(childText(mi, 'midi-unpitched'));
      if (mi.attrs.id && Number.isInteger(u) && u >= 1 && u <= 128) byInstrument.set(mi.attrs.id, u - 1);
    }
    if (byInstrument.size > 0) drumInstruments.set(id, byInstrument);
  }
  const xmlParts = childrenNamed(root, 'part');
  if (xmlParts.length === 0) throw new MusicXmlImportError('Score has no <part> elements');
  const measureCount = Math.max(...xmlParts.map((p) => childrenNamed(p, 'measure').length));
  if (measureCount === 0) throw new MusicXmlImportError('Score has no measures');

  const measures: Measure[] = Array.from({ length: measureCount }, () => ({ id: '', voices: {} }));
  const implicitBars = new Set<number>();
  const parts: Part[] = [];
  const usedIds = new Set<string>();
  const takeId = (candidate: string | undefined, kind: Parameters<IdGenerator>[0]): string => {
    if (candidate && isValidId(candidate) && !usedIds.has(candidate)) {
      usedIds.add(candidate);
      return candidate;
    }
    let id = nextId(kind);
    while (usedIds.has(id)) id = nextId(kind);
    usedIds.add(id);
    return id;
  };

  const tempo = (el: El | undefined) => (el?.attrs.tempo ? Number(el.attrs.tempo) : undefined);

  xmlParts.forEach((xp, partIndex) => {
    const partId = xp.attrs.id;
    if (!partId) throw new MusicXmlImportError('<part> without id');
    if (!partNames.has(partId)) throw new MusicXmlImportError(`<part id="${partId}"> is not declared in <part-list>`);
    const xmlMeasures = childrenNamed(xp, 'measure');

    // Pass 1: staves/clefs from the first measure's attributes.
    let staffCount = 1;
    const clefs = new Map<number, ClefSign>();
    for (const m of xmlMeasures) {
      for (const attr of childrenNamed(m, 'attributes')) {
        const s = childText(attr, 'staves');
        if (s) staffCount = Math.max(staffCount, Number(s));
        for (const c of childrenNamed(attr, 'clef')) {
          const n = Number(c.attrs.number ?? 1) - 1;
          if (!clefs.has(n)) clefs.set(n, clefFrom(c));
        }
      }
      if (clefs.size > 0) break;
    }
    // A transposing instrument: the file holds written pitch; the score holds sounding pitch (sounding = written + transpose).
    let transposeEl: El | undefined;
    for (const m of xmlMeasures) {
      for (const attr of childrenNamed(m, 'attributes')) transposeEl ??= child(attr, 'transpose');
      if (transposeEl) break;
    }
    const oc = transposeEl ? Number(childText(transposeEl, 'octave-change') ?? 0) : 0;
    const transpose: PartTransposition | undefined = transposeEl
      ? { steps: Number(childText(transposeEl, 'diatonic') ?? 0) + 7 * oc, semitones: Number(childText(transposeEl, 'chromatic') ?? 0) + 12 * oc }
      : undefined;
    const isDrumXml = drumInstruments.has(partId) || xmlMeasures.some((m) => childrenNamed(m, 'note').some((n) => child(n, 'unpitched')));
    const partTranspose = transpose && (transpose.steps !== 0 || transpose.semitones !== 0) ? { transpose } : {};
    parts.push({
      id: partId,
      name: partNames.get(partId)!,
      ...partTranspose,
      ...(isDrumXml ? { sound: 'drums' } : partSounds.has(partId) ? { sound: partSounds.get(partId)! } : {}),
      staves: Array.from({ length: staffCount }, (_, i) => ({ id: `${partId}.${i}`, clef: clefs.get(i) ?? 'treble' })),
    });

    const lastOnStaff = new Map<number, ScoreEvent>();
    // Voice number mapping per staff (see xmlVoiceNumber): use convention if the file follows it, else rank.
    const voiceMap = buildVoiceMap(xmlMeasures);

    let divisions = 0;
    const pending: PendingDirection[] = [];
    const clefState = new Map<number, ClefSign>(clefs);
    xmlMeasures.forEach((xm, mi) => {
      const target = measures[mi]!;
      if (partIndex === 0) target.id = takeId(xm.attrs.id, 'measure');
      const measureNo = mi + 1;
      if (xm.attrs.implicit === 'yes') implicitBars.add(mi);
      const crossHome = crossStaffHomes(xm);

      for (const el of xm.children) {
        if (el.name === 'attributes') {
          const d = childText(el, 'divisions');
          if (d) divisions = Number(d);
          const key = child(el, 'key');
          if (key && partIndex === 0) {
            const fifths = Number(childText(key, 'fifths') ?? 0);
            const mode = childText(key, 'mode') === 'minor' ? 'minor' : 'major';
            target.key = soundingKey({ fifths, mode } satisfies KeySignature, partTranspose);
          }
          if (mi > 0) {
            for (const c of childrenNamed(el, 'clef')) {
              const n = Number(c.attrs.number ?? 1) - 1;
              const clef = clefFrom(c);
              if (clefState.get(n) !== clef) {
                (target.clefs ??= {})[staffKey(partId, n)] = clef;
                clefState.set(n, clef);
              }
            }
          }
          const time = child(el, 'time');
          if (time && partIndex === 0) {
            target.time = { beats: Number(childText(time, 'beats')), beatType: Number(childText(time, 'beat-type')) } satisfies TimeSignature;
          }
        } else if (el.name === 'harmony') {
          if (partIndex === 0) {
            const mark = readHarmony(el, positionOf(xm, el), divisions);
            if (mark === 'unreadable') warnOnce('ignored-element', 'A chord symbol that is not a standard kind was not imported', partId, measureNo);
            else if (mark) (target.harmony ??= []).push(mark);
          }
        } else if (el.name === 'direction') {
          const bpm = tempo(child(el, 'sound'));
          if (bpm && partIndex === 0) target.tempo = { bpm, beatUnit: 'quarter' };
          if (partIndex === 0) readSigns(el, target);
        } else if (el.name === 'print') {
          if (partIndex === 0 && mi > 0) {
            if (el.attrs['new-page'] === 'yes') target.pageBreak = true;
            else if (el.attrs['new-system'] === 'yes') target.systemBreak = true;
          }
        } else if (el.name === 'barline') {
          if (partIndex !== 0) continue;
          const location = el.attrs.location ?? 'right';
          const style = childText(el, 'bar-style');
          const repeat = child(el, 'repeat');
          if (repeat?.attrs.direction === 'forward') target.repeatStart = true;
          if (repeat?.attrs.direction === 'backward') target.repeatEnd = true;
          const ending = child(el, 'ending');
          if (ending) {
            const type = ending.attrs.type;
            const prev = target.ending;
            if (type === 'start') target.ending = { numbers: ending.attrs.number ?? '1', role: prev?.role === 'stop' ? 'both' : 'start' };
            else target.ending = { numbers: ending.attrs.number ?? prev?.numbers ?? '1', role: prev?.role === 'start' ? 'both' : 'stop' };
          }
          if (!repeat && location === 'right') {
            if (style === 'light-light') target.barline = 'double';
            else if (style === 'light-heavy') target.barline = 'final';
            else if (style && !['regular', 'none'].includes(style)) warnOnce('ignored-element', `Barline style '${style}' is not imported yet`, partId, measureNo);
          }
        } else if (IGNORED_MEASURE_ELEMENTS.has(el.name)) {
          warnOnce('ignored-element', `<${el.name}> is not imported yet`, partId, measureNo);
        }
      }

      // Notes: track the previous event per voice for chords.
      const lastByVoice = new Map<string, ScoreEvent>();
      // where we are in the bar (ticks), and how far each voice has been filled: a voice that starts late, or skips with <forward>, is padded with rests
      let cursor = 0;
      const filled = new Map<string, number>();
      const restsFor = (ticks: number): Duration[] => {
        const sizes = [...TICKS_TO_DURATION.keys()].sort((x, y) => y - x);
        const out: Duration[] = [];
        let left = ticks;
        for (let size = sizes.find((x) => x <= left); size !== undefined; size = sizes.find((x) => x <= left)) {
          out.push(TICKS_TO_DURATION.get(size)!);
          left -= size;
        }
        return out;
      };
      for (const el of xm.children) {
        if (el.name === 'direction') {
          const pend: PendingDirection = { staff: Number(childText(el, 'staff') ?? 1) - 1 };
          const xv = childText(el, 'voice');
          if (xv !== undefined) pend.voice = xv;
          const directionBpm = tempo(child(el, 'sound'));
          let understood = Boolean(directionBpm);
          if (isSignDirection(el)) continue;
          for (const dt of childrenNamed(el, 'direction-type')) {
            for (const item of dt.children) {
              if (item.name === 'dynamics') {
                const name = item.children[0]?.name;
                if (name && isDynamic(name)) {
                  pend.dynamic = name;
                  understood = true;
                } else warnOnce('ignored-element', `Dynamic <${name ?? '?'}> is not imported yet`, partId, measureNo);
              } else if (item.name === 'wedge') {
                const t = item.attrs.type;
                pend.hairpin = t === 'crescendo' ? 'cresc' : t === 'diminuendo' ? 'dim' : t === 'stop' ? 'stop' : undefined;
                understood = understood || pend.hairpin !== undefined;
              } else if (item.name === 'octave-shift') {
                const t = item.attrs.type;
                if (t === 'stop') {
                  // the line ends after the last note read on this staff
                  const last = lastOnStaff.get(Number(childText(el, 'staff') ?? 1) - 1);
                  if (last) last.ottavaStop = true;
                } else if ((t === 'down' || t === 'up') && (item.attrs.size ?? '8') === '8') pend.ottava = t === 'down' ? '8va' : '8vb';
                else warnOnce('ignored-element', 'Only one-octave lines (8va, 8vb) are imported', partId, measureNo);
                understood = true;
              } else if (item.name === 'segno' || item.name === 'coda') {
                understood = true;
              } else if (item.name === 'metronome') {
                understood = true;
              } else if (item.name === 'rehearsal') {
                if (partIndex === 0 && item.text) target.rehearsal = item.text;
                understood = true;
              } else if (item.name === 'words') {
                understood = true;
                if (directionBpm) {
                  if (partIndex === 0 && item.text && target.tempo) target.tempo.text = item.text;
                } else if (item.text) pend.text = item.text;
              } else if (item.name === 'pedal') {
                const t = item.attrs.type;
                if (t === 'start' || t === 'stop' || t === 'change') pend.pedal = t;
                understood = true;
              } else {
                warnOnce('ignored-element', `Direction <${item.name}> is not imported yet`, partId, measureNo);
              }
            }
          }
          if (pend.dynamic || pend.hairpin || pend.text || pend.pedal || pend.ottava) pending.push(pend);
          if (!understood && el.children.every((c) => c.name !== 'direction-type')) warnOnce('ignored-element', 'Direction without a known type is not imported', partId, measureNo);
          continue;
        }
        if (el.name === 'backup' || el.name === 'forward') {
          const step = divisions ? (Number(childText(el, 'duration') ?? 0) * TICKS_PER_QUARTER) / divisions : 0;
          if (Number.isFinite(step)) cursor += el.name === 'forward' ? step : -step;
          continue;
        }
        if (el.name !== 'note') continue;
        if (!divisions) throw new MusicXmlImportError(`Missing <divisions> before first note (part ${partId}, measure ${measureNo})`);
        const graceEl = child(el, 'grace');
        if (graceEl && !child(el, 'pitch')) {
          warnOnce('ignored-element', 'Grace rests are not imported', partId, measureNo);
          continue;
        }
        for (const c of el.children) {
          if (c.name === 'notations') {
            for (const n of c.children) {
              if (n.name === 'slur') {
                if (Number(n.attrs.number ?? 1) > 2) warnOnce('simplified', 'Slurs nested more than two deep are simplified to two levels', partId, measureNo);
              } else if (!['tied', 'tuplet', 'fermata', 'articulations', 'ornaments', 'arpeggiate', 'glissando', 'slide'].includes(n.name)) {
                warnOnce('ignored-element', `Notation <${n.name}> (articulations, ornaments, ...) is not imported yet`, partId, measureNo);
              }
            }
          }
        }

        const declaredStaff = Number(childText(el, 'staff') ?? 1) - 1;
        const homeStaff = crossHome.get(el);
        const staff = homeStaff ?? declaredStaff;
        if (declaredStaff < 0 || declaredStaff >= staffCount) throw new MusicXmlImportError(`Note on unknown staff ${declaredStaff + 1} (part ${partId}, measure ${measureNo})`);
        const xmlVoice = childText(el, 'voice') ?? '1';
        const voice = voiceMap.get(`${staff}:${xmlVoice}`) ?? 1;
        const key = voiceKey({ part: partId, staff, voice });

        const isChord = Boolean(child(el, 'chord'));
        const pitchEl = child(el, 'pitch');
        const unpitchedEl = child(el, 'unpitched');
        let pitch = pitchEl ? soundingPitch(readPitch(pitchEl, partId, measureNo), partTranspose) : undefined;
        if (unpitchedEl) {
          // a drum hit: the instrument it names, else the drum usually written at that staff position
          const named = drumInstruments.get(partId)?.get(child(el, 'instrument')?.attrs.id ?? '');
          const shown = drumAtPosition(childText(unpitchedEl, 'display-step') ?? '', Number(childText(unpitchedEl, 'display-octave')));
          const number = named ?? shown;
          if (number === undefined) warnOnce('ignored-element', 'A percussion note with no known drum was imported as a snare drum hit', partId, measureNo);
          pitch = spellMidi(number ?? 38, 0);
        }
        const tieStart = childrenNamed(el, 'tie').some((t) => t.attrs.type === 'start');

        if (isChord) {
          const prev = lastByVoice.get(key);
          if (!prev || !pitch) throw new MusicXmlImportError(`<chord/> without a preceding note (part ${partId}, measure ${measureNo})`);
          prev.pitches.push(pitch);
          if (tieStart !== prev.tieToNext) warnOnce('partial-tie', 'Chords with only some notes tied are imported with the first note\'s tie', partId, measureNo);
          continue;
        }

        const gap = cursor - (filled.get(key) ?? 0);
        if (gap >= 120) {
          for (const piece of restsFor(gap)) {
            const rest: ScoreEvent = { id: takeId(undefined, 'rest'), duration: piece, pitches: [], tieToNext: false, lyrics: {} };
            (target.voices[key] ??= []).push(rest);
          }
          filled.set(key, cursor);
        }

        // A grace note has no <duration>: its written value comes from <type> and <dot/>.
        const graceBase = graceEl ? TYPE_TO_BASE[childText(el, 'type') ?? 'eighth'] : undefined;
        if (graceEl && !graceBase) throw new MusicXmlImportError(`Unsupported grace note type (part ${partId}, measure ${measureNo})`);
        const rawDuration = graceEl ? 0 : Number(childText(el, 'duration'));
        const ticks = graceEl ? 0 : (rawDuration * TICKS_PER_QUARTER) / divisions;
        const tm = child(el, 'time-modification');
        let tuplet: TupletRatio | undefined;
        if (tm) {
          tuplet = { actual: Number(childText(tm, 'actual-notes')), normal: Number(childText(tm, 'normal-notes')) };
          if (!isSupportedTuplet(tuplet)) {
            throw new MusicXmlImportError(`Unsupported tuplet ${tuplet.actual}:${tuplet.normal} (part ${partId}, measure ${measureNo})`);
          }
        }
        const writtenTicks = tuplet ? (ticks * tuplet.actual) / tuplet.normal : ticks;
        const duration = graceEl ? { base: graceBase!, dots: Math.min(2, childrenNamed(el, 'dot').length) as Dots } : TICKS_TO_DURATION.get(writtenTicks);
        if (!duration && !pitch && !tuplet && !graceEl && Number.isFinite(ticks) && ticks > 0) {
          // A rest that is not one note value (a whole-bar rest in 5/4, say) becomes the fewest plain rests that add up to it.
          const sizes = [...TICKS_TO_DURATION.keys()].sort((x, y) => y - x);
          let left = ticks;
          const pieces: Duration[] = [];
          while (left > 0) {
            const size = sizes.find((x) => x <= left);
            if (size === undefined) throw new MusicXmlImportError(`Unsupported duration ${rawDuration}/${divisions} quarter notes (part ${partId}, measure ${measureNo})`);
            pieces.push(TICKS_TO_DURATION.get(size)!);
            left -= size;
          }
          for (const piece of pieces) {
            const rest: ScoreEvent = { id: takeId(undefined, 'rest'), duration: piece, pitches: [], tieToNext: false, lyrics: {} };
            (target.voices[key] ??= []).push(rest);
            lastByVoice.set(key, rest);
          }
          warnOnce('split-rest', 'A rest that is not one plain note value was split into several rests', partId, measureNo);
          cursor += ticks;
          filled.set(key, cursor);
          continue;
        }
        if (!Number.isFinite(ticks) || !duration) {
          throw new MusicXmlImportError(`Unsupported duration ${rawDuration}/${divisions} quarter notes (part ${partId}, measure ${measureNo})`);
        }

        const event: ScoreEvent = {
          id: takeId(el.attrs.id, pitch ? 'note' : 'rest'),
          duration,
          pitches: pitch ? [pitch] : [],
          tieToNext: tieStart,
          lyrics: {},
          ...(homeStaff !== undefined && pitch ? { crossStaff: declaredStaff } : {}),
        };
        for (const lyric of childrenNamed(el, 'lyric')) {
          const verse = Number(lyric.attrs.number ?? 1);
          if (!Number.isInteger(verse) || verse < 1) {
            warnOnce('ignored-element', `Lyric with non-numeric verse '${lyric.attrs.number}' is not imported`, partId, measureNo);
            continue;
          }
          const text = childText(lyric, 'text');
          if (text === undefined) continue;
          const syllabic = (childText(lyric, 'syllabic') ?? 'single') as LyricSyllable['syllabic'];
          const l: LyricSyllable = { text, syllabic };
          if (child(lyric, 'extend')) l.melisma = true;
          event.lyrics[verse] = l;
        }
        if (tuplet) event.tuplet = tuplet;
        if (pitch && (child(el, 'cue') || child(el, 'type')?.attrs.size === 'cue')) event.cue = true;
        if (graceEl) event.grace = graceEl.attrs.slash === 'yes' ? 'acciaccatura' : 'appoggiatura';
        // (articulations are collected below, then put in canonical order)
        const notations = child(el, 'notations');
        for (const n of notations?.children ?? []) {
          if (n.name === 'slur') {
            const level = Number(n.attrs.number ?? 1) >= 2 ? 2 : 1;
            if (n.attrs.type === 'start') {
              if (level === 2) event.slur2Start = true;
              else event.slurStart = true;
            }
            if (n.attrs.type === 'stop') {
              if (level === 2) event.slur2Stop = true;
              else event.slurStop = true;
            }
          } else if (n.name === 'tuplet') {
            if (n.attrs.type === 'start') event.tupletStart = true;
            if (n.attrs.type === 'stop') event.tupletStop = true;
          } else if (n.name === 'ornaments') {
            for (const o of n.children) {
              const trem = o.name === 'tremolo' && (o.attrs.type ?? 'single') === 'single' ? Number(o.text) : 0;
              const near: Partial<Record<string, Ornament>> = { 'inverted-turn': 'turn', 'delayed-turn': 'turn', shake: 'trill', 'wavy-line': 'trill' };
              if (near[o.name] && !event.ornament) {
                event.ornament = near[o.name]!;
                warnOnce('simplified', `Ornament <${o.name}> is shown as the nearest one (${near[o.name]})`, partId, measureNo);
                continue;
              }
              const mapped: Ornament | undefined = trem >= 1 && trem <= 3 ? (`tremolo${trem}` as Ornament) : o.name === 'trill-mark' ? 'trill' : (['mordent', 'inverted-mordent', 'turn'] as const).find((x) => x === o.name);
              if (mapped) event.ornament = mapped;
              else if (o.name !== 'accidental-mark') warnOnce('ignored-element', `Ornament <${o.name}> is not imported yet`, partId, measureNo);
            }
          } else if ((n.name === 'glissando' || n.name === 'slide') && n.attrs.type === 'start') {
            event.gliss = true;
          } else if (n.name === 'arpeggiate') {
            if (!event.ornament) event.ornament = 'arpeggio';
          } else if (n.name === 'fermata') {
            (event.articulations ??= []).push('fermata');
          } else if (n.name === 'articulations') {
            for (const a of n.children) {
              const near: Partial<Record<string, Articulation[]>> = { staccatissimo: ['staccato'], spiccato: ['staccato'], 'detached-legato': ['staccato', 'tenuto'] };
              if (near[a.name]) {
                for (const x of near[a.name]!) if (!event.articulations?.includes(x)) (event.articulations ??= []).push(x);
                warnOnce('simplified', `Articulation <${a.name}> is shown as ${near[a.name]!.join(' and ')}`, partId, measureNo);
                continue;
              }
              const mapped: Articulation | undefined = a.name === 'strong-accent' ? 'marcato' : a.name === 'breath-mark' ? 'breath' : (['staccato', 'accent', 'tenuto', 'caesura'] as const).find((x) => x === a.name);
              if (mapped) (event.articulations ??= []).push(mapped);
              else warnOnce('ignored-element', `Articulation <${a.name}> is not imported yet`, partId, measureNo);
            }
          }
        }
        if (event.articulations) event.articulations = ARTICULATIONS.filter((a) => event.articulations!.includes(a));
        // Attach every pending dynamic/hairpin for this staff (and voice, when the direction names one).
        for (let i = pending.length - 1; i >= 0; i--) {
          const p = pending[i]!;
          if (p.staff !== staff || (p.voice !== undefined && p.voice !== xmlVoice)) continue;
          if (p.dynamic) event.dynamic = p.dynamic;
          if (p.hairpin) event.hairpin = p.hairpin;
          if (p.ottava) event.ottava = p.ottava;
          if (p.text) event.text = p.text;
          if (p.pedal) event.pedal = p.pedal;
          pending.splice(i, 1);
        }
        (target.voices[key] ??= []).push(event);
        cursor += ticks;
        filled.set(key, cursor);
        lastOnStaff.set(staff, event);
        lastByVoice.set(key, event);
      }
    });
  });

  for (const m of measures) if (!m.id) m.id = takeId(undefined, 'measure');
  // Pick-up and short bars: an implicit bar (or a short first/last bar) whose voices all have the same shorter length keeps that length.
  const probe: Score = { id: '', title: '', parts, measures };
  measures.forEach((m, mi) => {
    if (!(implicitBars.has(mi) || mi === 0 || mi === measures.length - 1)) return;
    const totals = Object.values(m.voices).filter((v) => v.length > 0).map((v) => v.reduce((s, e) => s + eventTicks(e), 0));
    if (totals.length === 0 || totals.some((t) => t !== totals[0])) return;
    if (totals[0]! < measureLength(probe, mi)) m.length = totals[0]!;
  });
  const work = child(root, 'work');
  const title = (work ? childText(work, 'work-title') : undefined) ?? childText(root, 'movement-title') ?? 'Untitled';
  const composer = childrenNamed(child(root, 'identification') ?? { name: '', attrs: {}, children: [], text: '' }, 'creator').find((c) => c.attrs.type === 'composer')?.text.trim();
  const styleField = childrenNamed(child(child(root, 'identification') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous-field').find((f) => f.attrs.name === 'allegroscore-style');
  const style = styleField && styleInfo(styleField.text) ? styleField.text : undefined;
  const passageField = childrenNamed(child(child(root, 'identification') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous-field').find((f) => f.attrs.name === 'allegroscore-passages');
  let passages: Passage[] | undefined;
  if (passageField) {
    const { kept, dropped } = sanitizePassages(passageField.text, new Set(measures.map((m) => m.id)));
    if (kept.length > 0) passages = kept;
    if (dropped > 0) warnings.push({ code: 'passages-dropped', message: `${dropped} saved passage${dropped > 1 ? 's' : ''} could not be restored (damaged, or their bars are missing)` });
  }
  const gradeField = childrenNamed(child(child(root, 'identification') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous-field').find((f) => f.attrs.name === 'allegroscore-grades');
  if (gradeField) {
    try {
      const saved = JSON.parse(gradeField.text) as Record<string, unknown>;
      let lost = 0;
      for (const [id, g] of Object.entries(saved)) {
        const part = parts.find((p) => p.id === id);
        if (part && typeof g === 'number' && Number.isInteger(g) && g >= 1 && g <= 8) part.grade = g;
        else lost++;
      }
      if (lost > 0) warnings.push({ code: 'grades-dropped', message: `${lost} saved part grade${lost > 1 ? 's' : ''} could not be restored` });
    } catch {
      warnings.push({ code: 'grades-dropped', message: 'The saved part grades could not be read and were left out' });
    }
  }
  const score: Score = { id: takeId(undefined, 'part'), title, ...(composer ? { composer } : {}), ...(style ? { style } : {}), ...(passages ? { passages } : {}), parts, measures };
  const mixField = childrenNamed(child(child(root, 'identification') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous-field').find((f) => f.attrs.name === 'allegroscore-mix');
  if (mixField) {
    const mix = readMix(mixField.text, new Set(parts.map((p) => p.id)));
    if (mix === undefined) warnings.push({ code: 'mix-dropped', message: 'The saved mixer settings were damaged and could not be restored' });
    else if (Object.keys(mix).length > 0) score.mix = mix;
  }
  const layoutField = childrenNamed(child(child(root, 'identification') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous') ?? { name: '', attrs: {}, children: [], text: '' }, 'miscellaneous-field').find((f) => f.attrs.name === 'allegroscore-layout');
  if (layoutField) applyLayout(layoutField.text, score, warnings);
  return { score, warnings };
}

/** Segno, coda, Fine, To Coda and D.C./D.S. from a direction: the sound attributes say what it does, the words which way it ends. */
function readSigns(el: El, target: Measure): void {
  const sound = child(el, 'sound');
  const items = childrenNamed(el, 'direction-type').flatMap((d) => d.children);
  const words = items.filter((x) => x.name === 'words').map((x) => x.text).join(' ');
  if (sound?.attrs.fine) target.fine = true;
  if (sound?.attrs.tocoda) target.toCoda = true;
  if (items.some((x) => x.name === 'segno') && !sound?.attrs.dalsegno) target.segno = true;
  if (items.some((x) => x.name === 'coda') && !sound?.attrs.tocoda) target.coda = true;
  const from = sound?.attrs.dacapo === 'yes' ? 'dc' : sound?.attrs.dalsegno ? 'ds' : undefined;
  if (from) target.jump = /al\s+fine/i.test(words) ? `${from}-fine` : /al\s+coda/i.test(words) ? `${from}-coda` : from;
}

/** True for a direction that only carries one of the jump signs, whose words are not a note's text. */
const isSignDirection = (el: El): boolean => {
  const a = child(el, 'sound')?.attrs;
  return Boolean(a && (a.dacapo || a.dalsegno || a.fine || a.tocoda));
};

/** The saved mixer settings, for parts that exist; undefined when the text is not what was written. */
function readMix(text: string, partIds: Set<string>): Record<string, PartMix> | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, PartMix> = {};
  for (const [id, value] of Object.entries(raw)) {
    const m = partIds.has(id) && typeof value === 'object' && value !== null ? cleanMix(value as PartMix) : undefined;
    if (m) out[id] = m;
  }
  return out;
}

/** Puts the chosen stem and beam settings back on their notes. */
function applyLayout(text: string, score: Score, warnings: ImportWarning[]): void {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    warnings.push({ code: 'layout-dropped', message: 'The saved stem and beam settings were damaged and could not be restored' });
    return;
  }
  const chosen = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, { stem?: unknown; beam?: unknown }>;
  for (const m of score.measures) for (const events of Object.values(m.voices)) for (const e of events) {
    const c = Object.prototype.hasOwnProperty.call(chosen, e.id) ? chosen[e.id] : undefined;
    if (c?.stem === 'up' || c?.stem === 'down') e.stem = c.stem;
    if (c?.beam === 'break' || c?.beam === 'none') e.beam = c.beam;
  }
}

function readPitch(el: El, part: string, measure: number): Pitch {
  const step = childText(el, 'step') ?? '';
  const octave = Number(childText(el, 'octave'));
  const alter = Number(childText(el, 'alter') ?? 0);
  if (!isStep(step) || !Number.isInteger(octave) || !Number.isInteger(alter)) {
    // Microtonal alter (e.g. 0.5) is not representable.
    throw new MusicXmlImportError(`Unsupported pitch '${step}' alter=${childText(el, 'alter')} octave=${childText(el, 'octave')} (part ${part}, measure ${measure})`);
  }
  return { step, alter, octave };
}

/**
 * Maps (staff, xml voice number) to a model voice number (1-based, per staff).
 * If every voice follows the convention staff*4 + voice, that convention is inverted exactly (round-trips our own export).
 * Otherwise voices are ranked within each staff by their XML number.
 */
function buildVoiceMap(measures: El[]): Map<string, number> {
  const perStaff = new Map<number, Set<number>>();
  for (const m of measures) {
    const homes = crossStaffHomes(m);
    for (const n of childrenNamed(m, 'note')) {
      const staff = homes.get(n) ?? Number(childText(n, 'staff') ?? 1) - 1;
      const v = Number(childText(n, 'voice') ?? 1);
      (perStaff.get(staff) ?? perStaff.set(staff, new Set()).get(staff)!).add(v);
    }
  }
  const result = new Map<string, number>();
  for (const [staff, voices] of perStaff) {
    const sorted = [...voices].sort((a, b) => a - b);
    const conventional = sorted.every((v) => Math.floor((v - 1) / 4) === staff);
    sorted.forEach((v, rank) => result.set(`${staff}:${v}`, conventional ? ((v - 1) % 4) + 1 : rank + 1));
  }
  return result;
}

/**
 * Finds cross-staff notes in one bar: a voice whose notes sit on more than one staff but never at the same time is ONE line that
 * hops between staves (the notes on the other staff are cross-staff). Voices that merely reuse a number on each staff overlap in time
 * and are left alone. Returns, for each cross-staff note, the staff its voice belongs to (where most of it is).
 */
function crossStaffHomes(measure: El): Map<El, number> {
  interface N { el: El; voice: string; staff: number; start: number; end: number }
  const notes: N[] = [];
  let cursor = 0;
  let last: N | undefined;
  for (const el of measure.children) {
    if (el.name === 'backup') cursor -= Number(childText(el, 'duration') ?? 0);
    else if (el.name === 'forward') cursor += Number(childText(el, 'duration') ?? 0);
    else if (el.name === 'note') {
      const dur = Number(childText(el, 'duration') ?? 0);
      const staff = Number(childText(el, 'staff') ?? 1) - 1;
      const voice = childText(el, 'voice') ?? '1';
      if (child(el, 'chord') && last) {
        notes.push({ el, voice, staff, start: last.start, end: last.end });
        continue;
      }
      last = { el, voice, staff, start: cursor, end: cursor + dur };
      notes.push(last);
      cursor += dur;
    }
  }
  const out = new Map<El, number>();
  const byVoice = new Map<string, N[]>();
  for (const n of notes) (byVoice.get(n.voice) ?? byVoice.set(n.voice, []).get(n.voice)!).push(n);
  for (const list of byVoice.values()) {
    const staves = new Set(list.map((n) => n.staff));
    if (staves.size < 2) continue;
    const overlaps = list.some((a) => list.some((b) => a.staff !== b.staff && a.start < b.end && b.start < a.end && a.end > a.start && b.end > b.start));
    if (overlaps) continue;
    const weight = new Map<number, number>();
    for (const n of list) weight.set(n.staff, (weight.get(n.staff) ?? 0) + (n.end - n.start));
    const home = [...weight.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
    for (const n of list) if (n.staff !== home) out.set(n.el, home);
  }
  return out;
}

/** Where an element sits in its bar, in divisions: the notes and moves before it (chord and grace notes take no time). */
function positionOf(measure: El, target: El): number {
  let cursor = 0;
  for (const el of measure.children) {
    if (el === target) return cursor;
    if (el.name === 'backup') cursor -= Number(childText(el, 'duration') ?? 0);
    else if (el.name === 'forward') cursor += Number(childText(el, 'duration') ?? 0);
    else if (el.name === 'note' && !child(el, 'chord') && !child(el, 'grace')) cursor += Number(childText(el, 'duration') ?? 0);
  }
  return cursor;
}

/** A `<harmony>` as a chord mark, or 'unreadable' when it uses a kind or root we do not model, or undefined when it holds no chord. */
function readHarmony(el: El, position: number, divisions: number): { at: number; symbol: string } | 'unreadable' | undefined {
  const rootEl = child(el, 'root');
  if (!rootEl) return child(el, 'function') ? 'unreadable' : undefined;
  const pitchOf = (e: El, prefix: string): ChordRoot | undefined => {
    const step = childText(e, `${prefix}-step`);
    if (!step || !isStep(step)) return undefined;
    return { step, alter: Number(childText(e, `${prefix}-alter`) ?? 0) };
  };
  const root = pitchOf(rootEl, 'root');
  const kindEl = child(el, 'kind');
  if (!root || !kindEl) return 'unreadable';
  const added = childrenNamed(el, 'degree').some((d) => childText(d, 'degree-value') === '9' && childText(d, 'degree-type') === 'add');
  const kind = chordKindFromXml((kindEl.text ?? '').trim(), added);
  if (!kind || Math.abs(root.alter) > 2) return 'unreadable';
  const bassEl = child(el, 'bass');
  const bass = bassEl ? pitchOf(bassEl, 'bass') : undefined;
  if (!divisions) return 'unreadable';
  const at = Math.round(((position + Number(childText(el, 'offset') ?? 0)) * TICKS_PER_QUARTER) / divisions);
  return { at: Math.max(0, at), symbol: formatChordSymbol({ root, kind, ...(bass ? { bass } : {}) }) };
}
