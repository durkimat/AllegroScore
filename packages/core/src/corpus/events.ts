/**
 * A flat list of the notes in a piece, the same shape whether it came from one of our scores or from a file in another format (MuseScore).
 * Corpus statistics and comparisons work on this list, so pieces from different sources are measured by the same code.
 */
export interface NoteEvent {
  /** What the part is: a singer, a keyboard, or anything else. */
  role: 'voice' | 'keys' | 'other';
  part: string;
  staff: number;
  voice: number;
  /** 0-based bar. */
  bar: number;
  /** Ticks from the start of the piece (960 to a quarter note). */
  start: number;
  /** Sounding length in ticks. */
  dur: number;
  /** MIDI pitches; empty for a rest. */
  pitches: number[];
  /** Part of a tuplet (triplet, quintuplet...). */
  tuplet: boolean;
  dots: number;
  /** The second or later note of a tie: not a new attack. */
  tiedFromPrev: boolean;
  grace: boolean;
}

export interface EventPiece {
  events: NoteEvent[];
  /** Length of each bar in ticks. */
  barLengths: number[];
  /** Ticks at which each bar starts. */
  barStarts: number[];
}

