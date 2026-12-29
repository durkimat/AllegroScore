import { looseSlurs } from '../slurs';
import { keyAlter } from '../entry';
import { beamBeatTicks, beamPlan } from './beams';
import { multiRestRuns } from '../parts';
import { TICKS_PER_QUARTER } from '../duration';
import type { Duration } from '../duration';
import { JUMP_WORDS, clefAt, voiceKey, eventTicks, keyAt, measureLength, parseVoiceKey, findPart, staffKey, timeAt } from '../model';
import { soundInfo } from '../sounds';
import { DRUMS, isDrumPart } from '../drums';
import { toMidi } from '../pitch';
import { isTransposing, writtenEvent, writtenKey } from '../written';
import type { ClefSign, Score, ScoreEvent } from '../model';
import { escapeXml } from './xml';
import { chordXmlKind, parseChordSymbol } from '../chords';

const CLEF: Record<ClefSign, { sign: string; line: number; octave?: number }> = {
  treble: { sign: 'G', line: 2 },
  bass: { sign: 'F', line: 4 },
  alto: { sign: 'C', line: 3 },
  tenor: { sign: 'C', line: 4 },
  treble8vb: { sign: 'G', line: 2, octave: -1 },
  treble8va: { sign: 'G', line: 2, octave: 1 },
  percussion: { sign: 'percussion', line: 2 },
};

const TYPE: Record<Duration['base'], string> = { whole: 'whole', half: 'half', quarter: 'quarter', eighth: 'eighth', '16th': '16th', '32nd': '32nd' };

/** MusicXML voice number for a model voice: staff 0 -> 1..4, staff 1 -> 5..8 (the common convention for piano). */
export const xmlVoiceNumber = (staff: number, voice: number): number => staff * 4 + voice;

/**
 * Writes a score as MusicXML 3.1 (partwise). Divisions are 960 per quarter, so durations are exact.
 * Event IDs are written as `id` attributes on notes so they survive a round trip through the renderer.
 * Empty measures are written as empty `<measure>` elements.
 */
export interface WriteOptions {
  /**
   * For display only: write a whole-bar rest on every staff that has no music in a bar, so empty bars show as rests.
   * These rests carry no IDs and are not part of the score; leave this off for saving files.
   */
  fillEmptyBars?: boolean;
  /**
   * Keep AllegroScore's own data in the file: the score style and the passages (notes, decision log). Default false, so anything
   * written for distribution or for the renderer is plain MusicXML. Project saves and autosave turn this on.
   */
  extended?: boolean;
  /** Write note and measure IDs as `id` attributes. Default true (the renderer needs them); distribution exports turn it off. */
  ids?: boolean;
  /**
   * Write runs of silent bars (per part) as multi-bar rests (`<multiple-rest>`), as printed parts do. For display and print of an extracted part;
   * the bars still exist, they are just drawn as one.
   */
  multiRests?: boolean;
  /** Write page breaks (`<print new-page>`). Default true; the continuous editing view turns it off so one page shows everything. */
  pageBreaks?: boolean;
  /** Write the title as a page heading (for printing). */
  credits?: boolean;
  /** The printed number of this score's first bar (for a section of a longer score). Default: 1 (or 0 for a pick-up bar). */
  firstBarNumber?: number;
}

export function writeMusicXml(score: Score, options: WriteOptions = {}): string {
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<score-partwise version="3.1">');
  out.push(`<work><work-title>${escapeXml(score.title)}</work-title></work>`);
  if (options.credits) out.push(`<credit page="1"><credit-type>title</credit-type><credit-words default-x="600" default-y="1500" justify="center" valign="top" font-size="22">${escapeXml(score.title)}</credit-words></credit>`);
  if (options.credits && score.composer) out.push(`<credit page="1"><credit-type>composer</credit-type><credit-words default-x="1150" default-y="1430" justify="right" valign="top" font-size="12">${escapeXml(score.composer)}</credit-words></credit>`);
  const fields: string[] = [];
  if (options.extended && score.style) fields.push(`<miscellaneous-field name="allegroscore-style">${escapeXml(score.style)}</miscellaneous-field>`);
  // Passages (notes and decision log) are kept in the file as JSON so they travel with the score.
  if (options.extended && score.passages && score.passages.length > 0) fields.push(`<miscellaneous-field name="allegroscore-passages">${escapeXml(JSON.stringify(score.passages))}</miscellaneous-field>`);
  // Stem and beam choices, by note: other programs read the <stem> and <beam> elements; this is how we know which ones were chosen.
  const chosen = Object.fromEntries(score.measures.flatMap((m) => Object.values(m.voices).flat()).filter((e) => e.stem || e.beam).map((e) => [e.id, { ...(e.stem ? { stem: e.stem } : {}), ...(e.beam ? { beam: e.beam } : {}) }]));
  if (options.extended && Object.keys(chosen).length > 0) fields.push(`<miscellaneous-field name="allegroscore-layout">${escapeXml(JSON.stringify(chosen))}</miscellaneous-field>`);
  // The mixer: volume and left/right of each part.
  if (options.extended && score.mix) fields.push(`<miscellaneous-field name="allegroscore-mix">${escapeXml(JSON.stringify(score.mix))}</miscellaneous-field>`);
  // Difficulty grades of the parts (1 to 8), by part id.
  const grades = Object.fromEntries(score.parts.filter((p) => p.grade !== undefined).map((p) => [p.id, p.grade]));
  if (options.extended && Object.keys(grades).length > 0) fields.push(`<miscellaneous-field name="allegroscore-grades">${escapeXml(JSON.stringify(grades))}</miscellaneous-field>`);
  const creator = score.composer ? `<creator type="composer">${escapeXml(score.composer)}</creator>` : '';
  const misc = fields.length > 0 ? `<miscellaneous>${fields.join('')}</miscellaneous>` : '';
  if (creator || misc) out.push(`<identification>${creator}${misc}</identification>`);
  out.push('<part-list>');
  score.parts.forEach((p, pi) => {
    const info = p.sound ? soundInfo(p.sound) : undefined;
    if (isDrumPart(p)) {
      // each drum used becomes its own instrument on the drum channel (MIDI channel 10), as MusicXML does it
      const used = [...new Set(score.measures.flatMap((m) => Object.entries(m.voices).filter(([k]) => parseVoiceKey(k).part === p.id).flatMap(([, ev]) => ev.flatMap((e) => e.pitches.map(toMidi)))))].sort((a, b) => a - b);
      const insts = used.map((n) => `<score-instrument id="${escapeXml(p.id)}-D${n}"><instrument-name>${escapeXml(DRUMS[n]?.name ?? `Percussion ${n}`)}</instrument-name></score-instrument>`).join('');
      const midis = used.map((n) => `<midi-instrument id="${escapeXml(p.id)}-D${n}"><midi-channel>10</midi-channel><midi-program>1</midi-program><midi-unpitched>${n + 1}</midi-unpitched></midi-instrument>`).join('');
      out.push(`<score-part id="${escapeXml(p.id)}"><part-name>${escapeXml(p.name)}</part-name>${insts}${midis}</score-part>`);
      return;
    }
    // MIDI channels run 1-16 and channel 10 is percussion, so skip it; parts beyond 15 share channels (fine for playback).
    const channel = ((pi % 15) + 1 >= 10 ? (pi % 15) + 2 : (pi % 15) + 1);
    const instrument = info
      ? `<score-instrument id="${escapeXml(p.id)}-I1"><instrument-name>${escapeXml(info.name)}</instrument-name></score-instrument><midi-instrument id="${escapeXml(p.id)}-I1"><midi-channel>${channel}</midi-channel><midi-program>${info.program}</midi-program></midi-instrument>`
      : '';
    out.push(`<score-part id="${escapeXml(p.id)}"><part-name>${escapeXml(p.name)}</part-name>${instrument}</score-part>`);
  });
  out.push('</part-list>');

  const loose = looseSlurs(score);
  const runsByPart = new Map(score.parts.map((p) => [p.id, options.multiRests ? multiRestRuns(score, p.id) : []]));
  for (const part of score.parts) {
    out.push(`<part id="${escapeXml(part.id)}">`);
    score.measures.forEach((measure, mi) => {
      // A pick-up bar is numbered 0 and marked implicit, so the next bar is bar 1.
      const pickup = score.measures[0]!.length !== undefined;
      out.push(`<measure number="${options.firstBarNumber !== undefined ? options.firstBarNumber + mi : pickup ? mi : mi + 1}"${measure.length !== undefined ? ' implicit="yes"' : ''} id="${escapeXml(measure.id)}">`);
      if (measure.pageBreak && mi > 0 && options.pageBreaks !== false) out.push('<print new-page="yes"/>');
      else if (measure.systemBreak && mi > 0) out.push('<print new-system="yes"/>');
      const attrs: string[] = [];
      if (mi === 0) attrs.push(`<divisions>${TICKS_PER_QUARTER}</divisions>`);
      // A transposing part states its key as it writes it; the score itself holds the sounding key.
      const transposing = isTransposing(part);
      const keyToWrite = measure.key ?? (transposing && mi === 0 ? keyAt(score, 0) : undefined);
      if (keyToWrite) {
        const k = writtenKey(keyToWrite, part);
        attrs.push(`<key><fifths>${k.fifths}</fifths><mode>${k.mode}</mode></key>`);
      }
      if (measure.time) attrs.push(`<time><beats>${measure.time.beats}</beats><beat-type>${measure.time.beatType}</beat-type></time>`);
      if (mi === 0 && part.staves.length > 1) attrs.push(`<staves>${part.staves.length}</staves>`);
      part.staves.forEach((_, si) => {
        // The first bar always states each staff's clef; later bars only where it changes.
        if (mi > 0 && !measure.clefs?.[staffKey(part.id, si)]) return;
        const c = CLEF[clefAt(score, part.id, si, mi)];
        const number = part.staves.length > 1 ? ` number="${si + 1}"` : '';
        attrs.push(`<clef${number}><sign>${c.sign}</sign><line>${c.line}</line>${c.octave ? `<clef-octave-change>${c.octave}</clef-octave-change>` : ''}</clef>`);
      });
      if (mi === 0 && transposing && part.transpose) {
        const { steps, semitones } = part.transpose;
        const oc = Math.trunc(steps / 7);
        attrs.push(`<transpose><diatonic>${steps - 7 * oc}</diatonic><chromatic>${semitones - 12 * oc}</chromatic>${oc ? `<octave-change>${oc}</octave-change>` : ''}</transpose>`);
      }
      const run = options.multiRests ? runsByPart.get(part.id)?.find((r) => r.from === mi) : undefined;
      if (run) attrs.push(`<measure-style><multiple-rest>${run.to - run.from + 1}</multiple-rest></measure-style>`);
      if (attrs.length) out.push(`<attributes>${attrs.join('')}</attributes>`);
      if (measure.rehearsal && part === score.parts[0]) {
        out.push(`<direction placement="above"><direction-type><rehearsal>${escapeXml(measure.rehearsal)}</rehearsal></direction-type></direction>`);
      }
      if (measure.tempo && part === score.parts[0]) {
        const words = measure.tempo.text ? `<direction-type><words>${escapeXml(measure.tempo.text)}</words></direction-type>` : '';
        out.push(`<direction placement="above">${words}<direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${measure.tempo.bpm}</per-minute></metronome></direction-type><sound tempo="${measure.tempo.bpm}"/></direction>`);
      }
      if (measure.harmony && part === score.parts[0]) {
        for (const h of measure.harmony) {
          const xml = harmonyXml(h.symbol, h.at);
          if (xml) out.push(xml);
        }
      }
      const sign = (type: string, sound: string, placement = 'above') => `<direction placement="${placement}"><direction-type>${type}</direction-type>${sound}</direction>`;
      if (part === score.parts[0]) {
        if (measure.segno) out.push(sign('<segno/>', '<sound segno="segno"/>'));
        if (measure.coda) out.push(sign('<coda/>', '<sound coda="coda"/>'));
      }
      const leftBar = [
        measure.repeatStart ? '<bar-style>heavy-light</bar-style>' : '',
        measure.ending && measure.ending.role !== 'stop' ? `<ending number="${escapeXml(measure.ending.numbers)}" type="start"/>` : '',
        measure.repeatStart ? '<repeat direction="forward"/>' : '',
      ].join('');
      if (leftBar) out.push(`<barline location="left">${leftBar}</barline>`);

      // Voices belonging to this part, in staff then voice order; backup between them to return to the bar start.
      const barLen = measureLength(score, mi);
      const voices: { ref: ReturnType<typeof parseVoiceKey>; events: ScoreEvent[]; wholeBarRest?: boolean }[] = Object.entries(measure.voices)
        .map(([key, events]) => ({ ref: parseVoiceKey(key), events }))
        .filter((v) => v.ref.part === part.id && v.events.length > 0);
      if (options.fillEmptyBars || (options.multiRests && runsByPart.get(part.id)?.some((r) => mi >= r.from && mi <= r.to))) {
        part.staves.forEach((_, si) => {
          if (!voices.some((v) => v.ref.staff === si)) voices.push({ ref: { part: part.id, staff: si, voice: 1 }, events: [], wholeBarRest: true });
        });
      }
      voices.sort((a, b) => a.ref.staff - b.ref.staff || a.ref.voice - b.ref.voice);
      const tiedInto = tiesInto(score, mi, voices);
      const shownAccidentals = isDrumPart(part) ? new Map<string, string[]>() : accidentalsInBar(score, part, mi, voices, tiedInto);
      const lengthOf = (v: (typeof voices)[number]) => (v.wholeBarRest ? barLen : v.events.reduce((s, e) => s + eventTicks(e), 0));
      voices.forEach((v, vi) => {
        if (vi > 0) out.push(`<backup><duration>${lengthOf(voices[vi - 1]!)}</duration></backup>`);
        const staffTag = findPart(score, part.id).staves.length > 1 ? `<staff>${v.ref.staff + 1}</staff>` : '';
        const voiceNo = xmlVoiceNumber(v.ref.staff, v.ref.voice);
        if (v.wholeBarRest) {
          out.push(`<note><rest measure="yes"/><duration>${barLen}</duration><voice>${voiceNo}</voice>${staffTag}</note>`);
          return;
        }
        const beams = beamPlan(v.events, beamBeatTicks(timeAt(score, mi)));
        v.events.forEach((e, k) => out.push(...writeEvent(writtenEvent(withoutLooseSlurs(withoutLooseTie(score, mi, v, k), loose), part), voiceNo, staffTag, beams[k]!, isDrumPart(part) ? part.id : undefined, glissInto(score, measure, v.ref, k), shownAccidentals.get(e.id), tiedInto.get(e.id))));
      });
      // "To Coda", "Fine" and the jump stand at the end of the bar, after the notes
      if (part === score.parts[0]) {
        if (measure.toCoda) out.push(sign('<words>To Coda</words>', '<sound tocoda="coda"/>'));
        if (measure.fine) out.push(sign('<words>Fine</words>', '<sound fine="yes"/>'));
        if (measure.jump) out.push(sign(`<words>${JUMP_WORDS[measure.jump]}</words>`, measure.jump.startsWith('dc') ? '<sound dacapo="yes"/>' : '<sound dalsegno="segno"/>'));
      }
      const rightStyle = measure.repeatEnd ? 'light-heavy' : measure.barline === 'double' ? 'light-light' : measure.barline === 'final' ? 'light-heavy' : '';
      const rightBar = [
        rightStyle ? `<bar-style>${rightStyle}</bar-style>` : '',
        measure.ending && measure.ending.role !== 'start' ? `<ending number="${escapeXml(measure.ending.numbers)}" type="${measure.repeatEnd ? 'discontinue' : 'stop'}"/>` : '',
        measure.repeatEnd ? '<repeat direction="backward"/>' : '',
      ].join('');
      if (rightBar) out.push(`<barline location="right">${rightBar}</barline>`);
      out.push('</measure>');
    });
    out.push('</part>');
  }
  out.push('</score-partwise>');
  const xml = out.join('\n');
  // Distribution exports carry no AllegroScore IDs (part IDs stay: MusicXML needs them).
  return options.ids === false ? xml.replace(/(<(?:note|measure)\b[^>]*?) id="[^"]*"/g, '$1') : xml;
}

const ACCIDENTAL_NAME: Record<number, string> = { [-2]: 'flat-flat', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };

type BarVoices = { ref: ReturnType<typeof parseVoiceKey>; events: ScoreEvent[] }[];

/**
 * A tie left on a note whose partner has since been changed or removed is neither heard nor drawn. (At the last bar there is nothing to
 * compare with, so it stays: the music may continue beyond what is being written.)
 */
function withoutLooseTie(score: Score, mi: number, v: BarVoices[number], k: number): ScoreEvent {
  const e = v.events[k]!;
  if (!e.tieToNext) return e;
  const later = v.events.slice(k + 1).find((x) => !x.grace);
  if (!later && mi === score.measures.length - 1) return e;
  const next = later ?? score.measures[mi + 1]!.voices[voiceKey(v.ref)]?.find((x) => !x.grace);
  const matches = next && next.pitches.length === e.pitches.length && e.pitches.every((p, i) => p.step === next.pitches[i]!.step && p.alter === next.pitches[i]!.alter && p.octave === next.pitches[i]!.octave);
  return matches ? e : { ...e, tieToNext: false };
}

function withoutLooseSlurs(e: ScoreEvent, loose: Set<string>): ScoreEvent {
  const gone = (['slurStart', 'slurStop', 'slur2Start', 'slur2Stop'] as const).filter((f) => e[f] && loose.has(`${e.id}:${f}`));
  return gone.length === 0 ? e : { ...e, ...Object.fromEntries(gone.map((f) => [f, undefined])) };
}

/** For each event in the bar that a tie arrives at, which of its pitches (by position in the chord) it arrives on. */
function tiesInto(score: Score, mi: number, voices: BarVoices): Map<string, boolean[]> {
  const out = new Map<string, boolean[]>();
  for (const v of voices) {
    let previous = mi > 0 ? score.measures[mi - 1]!.voices[voiceKey(v.ref)]?.filter((e) => !e.grace).at(-1) : undefined;
    for (const e of v.events) {
      if (e.grace) continue;
      const from = previous?.tieToNext ? previous.pitches : [];
      const tied = e.pitches.map((p) => from.some((t) => t.step === p.step && t.octave === p.octave && t.alter === p.alter));
      if (tied.includes(true)) out.set(e.id, tied);
      previous = e;
    }
  }
  return out;
}

/**
 * The sharp, flat or natural signs to draw in one bar of a part, by event id and pitch: a note needs one when its pitch differs from
 * what the key signature, or an earlier note on the same line or space of the same staff in this bar, has set. A note tied from the one
 * before carries its pitch over without a sign, and does not set it for later notes in the new bar.
 */
function accidentalsInBar(score: Score, part: Score['parts'][number], mi: number, voices: BarVoices, tiedInto: Map<string, boolean[]>): Map<string, string[]> {
  const key = writtenKey(keyAt(score, mi), part);
  const notes: { at: number; order: number; staff: number; event: ScoreEvent }[] = [];
  for (const v of voices) {
    let at = 0;
    for (const e of v.events) {
      notes.push({ at, order: notes.length, staff: e.crossStaff ?? v.ref.staff, event: writtenEvent(e, part) });
      at += eventTicks(e);
    }
  }
  notes.sort((a, b) => a.at - b.at || a.order - b.order);
  const state = new Map<string, number>();
  const shown = new Map<string, string[]>();
  for (const { staff, event } of notes) {
    event.pitches.forEach((p, i) => {
      if (tiedInto.get(event.id)?.[i]) return;
      const line = `${staff}:${p.step}${p.octave}`;
      if ((state.get(line) ?? keyAlter(key, p.step)) === p.alter) return;
      state.set(line, p.alter);
      const names = shown.get(event.id) ?? [];
      names[i] = ACCIDENTAL_NAME[p.alter]!;
      shown.set(event.id, names);
    });
  }
  return shown;
}

const WEDGE: Record<NonNullable<ScoreEvent['hairpin']>, string> = { cresc: 'crescendo', dim: 'diminuendo', stop: 'stop' };

function writeDirections(e: ScoreEvent, voiceNo: number, staffTag: string): string[] {
  const out: string[] = [];
  const tail = `<voice>${voiceNo}</voice>${staffTag}`;
  if (e.hairpin) out.push(`<direction placement="below"><direction-type><wedge type="${WEDGE[e.hairpin]}"/></direction-type>${tail}</direction>`);
  if (e.pedal) out.push(`<direction placement="below"><direction-type><pedal type="${e.pedal}" line="no"/></direction-type>${tail}</direction>`);
  if (e.text) out.push(`<direction placement="above"><direction-type><words>${escapeXml(e.text)}</words></direction-type>${tail}</direction>`);
  if (e.dynamic) out.push(`<direction placement="below"><direction-type><dynamics><${e.dynamic}/></dynamics></direction-type>${tail}</direction>`);
  return out;
}

/** Whether the note before this one in its voice starts a glissando, so this one ends it. */
function glissInto(score: Score, measure: Score['measures'][number], ref: ReturnType<typeof parseVoiceKey>, index: number): boolean {
  const key = voiceKey(ref);
  if (index > 0) return Boolean(measure.voices[key]![index - 1]!.gliss);
  const at = score.measures.indexOf(measure);
  return at > 0 && Boolean(score.measures[at - 1]!.voices[key]?.at(-1)?.gliss);
}

function writeEvent(e: ScoreEvent, voiceNo: number, staffTag: string, beamXml = '', drum?: string, glissStop = false, accidentals: string[] = [], tiedFrom: boolean[] = []): string[] {
  // A cross-staff note stays in its own staff's voice but is drawn on the other staff; dynamics and the like stay with the home staff.
  const noteTag = e.crossStaff !== undefined && staffTag ? `<staff>${e.crossStaff + 1}</staff>` : staffTag;
  const octave = (type: string) => `<direction placement="${type === 'up' ? 'below' : 'above'}"><direction-type><octave-shift type="${type}" size="8"/></direction-type><voice>${voiceNo}</voice>${staffTag}</direction>`;
  // MusicXML: "down" means the notes are written lower than they sound (8va)
  return [...writeDirections(e, voiceNo, staffTag), ...(e.ottava ? [octave(e.ottava === '8va' ? 'down' : 'up')] : []), ...writeNotes(e, voiceNo, noteTag, beamXml, drum, glissStop, accidentals, tiedFrom), ...(e.ottavaStop ? [octave('stop')] : [])];
}

function writeNotes(e: ScoreEvent, voiceNo: number, staffTag: string, beamXml = '', drum?: string, glissStop = false, accidentals: string[] = [], tiedFrom: boolean[] = []): string[] {
  const common = () => (e.grace ? '' : `<duration>${eventTicks(e)}</duration>`);
  const timeMod = e.tuplet ? `<time-modification><actual-notes>${e.tuplet.actual}</actual-notes><normal-notes>${e.tuplet.normal}</normal-notes></time-modification>` : '';
  const typeXml = `<type${e.cue ? ' size="cue"' : ''}>${TYPE[e.duration.base]}</type>${'<dot/>'.repeat(e.duration.dots)}`;
  const afterDots = `${timeMod}${e.stem ? `<stem>${e.stem}</stem>` : ''}`;
  const typeAndDots = `${typeXml}${afterDots}`;
  const graceTag = e.grace ? `<grace${e.grace === 'acciaccatura' ? ' slash="yes"' : ''}/>` : '';
  const tupletMarks = `${e.tupletStop ? '<tuplet type="stop" number="1"/>' : ''}${e.tupletStart ? '<tuplet type="start" number="1" bracket="yes"/>' : ''}`;
  if (e.pitches.length === 0) {
    const restNotations = tupletMarks ? `<notations>${tupletMarks}</notations>` : '';
    return [`<note id="${escapeXml(e.id)}"><rest/>${common()}<voice>${voiceNo}</voice>${typeAndDots}${staffTag}${restNotations}</note>`];
  }
  return e.pitches.map((p, i) => {
    const id = i === 0 ? e.id : `${e.id}-c${i}`;
    const alter = p.alter !== 0 ? `<alter>${p.alter}</alter>` : '';
    const tie = `${tiedFrom[i] ? '<tie type="stop"/>' : ''}${e.tieToNext ? '<tie type="start"/>' : ''}`;
    const arts = i === 0 ? (e.articulations ?? []) : [];
    const orn = e.ornament;
    const tremolo = orn?.startsWith('tremolo') ? Number(orn.slice(-1)) : 0;
    const ornamentXml = i === 0 && orn && orn !== 'arpeggio'
      ? `<ornaments>${tremolo ? `<tremolo type="single">${tremolo}</tremolo>` : `<${orn === 'trill' ? 'trill-mark' : orn}/>`}</ornaments>`
      : '';
    const arpeggioXml = orn === 'arpeggio' && e.pitches.length > 1 ? '<arpeggiate/>' : '';
    const artXml = arts.filter((a) => a !== 'fermata').map((a) => `<${a === 'marcato' ? 'strong-accent' : a === 'breath' ? 'breath-mark' : a}/>`).join('');
    const articulationXml = `${artXml ? `<articulations>${artXml}</articulations>` : ''}${ornamentXml}${arts.includes('fermata') ? '<fermata/>' : ''}${arpeggioXml}`;
    const marks = [articulationXml, tiedFrom[i] ? '<tied type="stop"/>' : '', e.tieToNext ? '<tied type="start"/>' : '', i === 0 && e.slurStop ? '<slur type="stop" number="1"/>' : '', i === 0 && e.slur2Stop ? '<slur type="stop" number="2"/>' : '', i === 0 && e.slur2Start ? '<slur type="start" number="2"/>' : '', i === 0 && e.slurStart ? '<slur type="start" number="1"/>' : '', i === 0 ? tupletMarks : '', i === 0 && glissStop ? '<glissando type="stop" number="1"/>' : '', i === 0 && e.gliss ? '<glissando type="start" number="1" line-type="solid"/>' : ''].join('');
    const notations = marks ? `<notations>${marks}</notations>` : '';
    const lyrics =
      i === 0
        ? Object.entries(e.lyrics)
            .map(([verse, l]) => `<lyric number="${verse}"><syllabic>${l.syllabic}</syllabic><text>${escapeXml(l.text)}</text>${l.melisma ? '<extend/>' : ''}</lyric>`)
            .join('')
        : '';
    if (drum) {
      const n = toMidi(p);
      const d = DRUMS[n];
      const head = d?.notehead ? `<notehead>${d.notehead}</notehead>` : '';
      return `<note id="${escapeXml(id)}">${i === 0 ? graceTag : ''}${i > 0 ? '<chord/>' : ''}<unpitched><display-step>${d?.step ?? 'C'}</display-step><display-octave>${d?.octave ?? 5}</display-octave></unpitched>${common()}${tie}<instrument id="${escapeXml(drum)}-D${n}"/><voice>${voiceNo}</voice>${typeAndDots}${head}${staffTag}${i === 0 ? beamXml : ''}${notations}${lyrics}</note>`;
    }
    return `<note id="${escapeXml(id)}">${i === 0 ? graceTag : ''}${i > 0 ? '<chord/>' : ''}<pitch><step>${p.step}</step>${alter}<octave>${p.octave}</octave></pitch>${common()}${tie}<voice>${voiceNo}</voice>${typeXml}${accidentals[i] ? `<accidental>${accidentals[i]}</accidental>` : ''}${afterDots}${staffTag}${i === 0 ? beamXml : ''}${notations}${lyrics}</note>`;
  });
}

/**
 * A chord symbol as a MusicXML `<harmony>`. It is written at the start of the bar with an `<offset>` (in divisions, which are ticks here)
 * so it lands on the right beat whatever the voices do. A symbol we cannot read is skipped; `setChords` never stores one.
 */
function harmonyXml(symbol: string, at: number): string {
  const chord = parseChordSymbol(symbol);
  if (!chord) return '';
  const name = chordXmlKind(chord.kind);
  const degrees = chord.kind === 'add9' ? [9] : [];
  const root = `<root><root-step>${chord.root.step}</root-step>${chord.root.alter ? `<root-alter>${chord.root.alter}</root-alter>` : ''}</root>`;
  const bass = chord.bass ? `<bass><bass-step>${chord.bass.step}</bass-step>${chord.bass.alter ? `<bass-alter>${chord.bass.alter}</bass-alter>` : ''}</bass>` : '';
  const deg = degrees.map((d) => `<degree><degree-value>${d}</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree>`).join('');
  return `<harmony placement="above">${root}<kind text="${escapeXml(symbol)}">${name}</kind>${bass}${deg}${at ? `<offset>${at}</offset>` : ''}</harmony>`;
}
