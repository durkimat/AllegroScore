/**
 * Realistic requests a composer might make, each with the techniques that would be a good answer (any one counts). Entries with
 * `expect: []` are topics the library does not cover yet: they are the to-do list for building it, and keep the score honest.
 * Retrieval is scored on the covered ones (see retrieval.test.ts); the gaps are listed in docs/LIBRARY-COVERAGE.md.
 */
export interface RetrievalCase {
  text: string;
  expect: string[];
  /** The topic, for gaps. */
  topic: string;
  style?: string;
}

export const RETRIEVAL_SET: RetrievalCase[] = [
  // voice leading
  { text: 'my alto and bass are moving in parallel fifths', expect: ['voice-leading.avoid-parallel-perfects'], topic: 'parallel perfects' },
  { text: 'parallel octaves between soprano and bass, how do I fix them', expect: ['voice-leading.avoid-parallel-perfects'], topic: 'parallel perfects' },
  { text: 'the tenor and alto are too far apart', expect: ['voice-leading.spacing-and-range'], topic: 'spacing' },
  { text: 'is this too high for the altos', expect: ['voice-leading.spacing-and-range'], topic: 'range' },
  { text: 'two voices have crossed over each other', expect: ['voice-leading.spacing-and-range'], topic: 'crossing' },
  { text: 'the leading tone leaps down, what should it do', expect: ['melody.leading-tone-resolution'], topic: 'leading tone' },
  { text: 'I doubled the leading tone in the chord', expect: ['melody.leading-tone-resolution'], topic: 'leading tone' },
  { text: 'the melody has an awkward tritone leap', expect: ['melody.stepwise-contour'], topic: 'melodic leaps' },
  { text: 'make the tenor line more singable and smooth', expect: ['melody.stepwise-contour'], topic: 'melodic smoothness' },
  // cadences
  { text: 'end the phrase with a strong cadence', expect: ['harmony.cadence.authentic'], topic: 'authentic cadence' },
  { text: 'give me a perfect cadence to finish', expect: ['harmony.cadence.authentic'], topic: 'authentic cadence' },
  { text: 'make the ending less predictable, a surprise', expect: ['harmony.cadence.deceptive'], topic: 'deceptive cadence' },
  { text: 'avoid the expected resolution to the tonic at the end', expect: ['harmony.cadence.deceptive'], topic: 'deceptive cadence' },
  { text: 'add an amen ending after the final chord', expect: ['harmony.cadence.plagal'], topic: 'plagal cadence' },
  { text: 'a gentle warm close, subdominant to tonic', expect: ['harmony.cadence.plagal'], topic: 'plagal cadence' },
  { text: 'end the first phrase so it sounds open and unfinished', expect: ['harmony.cadence.half'], topic: 'half cadence' },
  { text: 'I need a question and answer phrase pair', expect: ['harmony.cadence.half'], topic: 'half cadence' },
  // dissonance and decoration
  { text: 'add a suspension before the cadence', expect: ['suspension.4-3', 'suspension.7-6'], topic: 'suspension' },
  { text: 'add tension by holding a note over the chord change', expect: ['suspension.4-3', 'suspension.7-6'], topic: 'suspension' },
  { text: 'a chain of suspensions over a moving bass', expect: ['suspension.7-6'], topic: 'suspension chain' },
  { text: 'fill the gap between two notes with a stepwise passing note', expect: ['melody.passing-tones'], topic: 'passing tone' },
  { text: 'decorate the held note by stepping away and back', expect: ['melody.neighbour-tones'], topic: 'neighbour tone' },
  // harmonising and texture
  { text: 'harmonise this melody in four parts', expect: ['harmony.harmonise-chorale-melody'], topic: 'harmonising' },
  { text: 'write the alto tenor and bass under the soprano tune', expect: ['harmony.harmonise-chorale-melody'], topic: 'harmonising' },
  { text: 'piano accompaniment pattern for the left hand', expect: ['accompaniment.alberti-bass'], topic: 'accompaniment' },
  { text: 'a broken chord figure in the piano under the voices', expect: ['accompaniment.alberti-bass'], topic: 'accompaniment' },
  { text: 'two voice counterpoint note against note', expect: ['counterpoint.first-species'], topic: 'first species' },
  // not covered yet: the to-do list for the choral piece
  { text: 'modulate to the dominant key smoothly', expect: [], topic: 'modulation' },
  { text: 'use a secondary dominant to add colour', expect: [], topic: 'secondary dominants' },
  { text: 'a repeated sequence rising by step', expect: [], topic: 'sequences' },
  { text: 'imitation between the sopranos and the basses', expect: [], topic: 'imitation and canon' },
  { text: 'hold a pedal note in the bass under changing chords', expect: [], topic: 'pedal point' },
  { text: 'set the words so the stressed syllables fall on strong beats', expect: [], topic: 'word setting' },
  { text: 'a melisma on the last syllable', expect: [], topic: 'melisma' },
  { text: 'divide the sopranos into two parts', expect: [], topic: 'divisi and eight-part writing' },
  { text: 'double choir antiphonal writing', expect: [], topic: 'divisi and eight-part writing' },
  { text: 'build a climax with a crescendo and rising line', expect: [], topic: 'climax and dynamics' },
  { text: 'end on a major chord in a minor piece', expect: [], topic: 'picardy third' },
  { text: 'cadential six-four chord before the dominant', expect: [], topic: 'cadential 6-4' },
  { text: 'an appoggiatura on the strong beat', expect: [], topic: 'appoggiatura' },
  { text: 'chromatic passing notes in the inner voices', expect: [], topic: 'chromatic voice leading' },
  { text: 'circle of fifths progression', expect: [], topic: 'harmonic progressions' },
  { text: 'unison opening that opens out into harmony', expect: [], topic: 'texture contrast' },
  { text: 'make the harmony more colourful with seventh chords', expect: [], topic: 'seventh chords' },
];
