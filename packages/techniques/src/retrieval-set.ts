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
  { text: 'add an amen ending after the final chord', expect: ['harmony.cadence.plagal', 'form.coda-and-endings'], topic: 'plagal cadence' },
  { text: 'a gentle warm close, subdominant to tonic', expect: ['harmony.cadence.plagal'], topic: 'plagal cadence' },
  { text: 'end the first phrase so it sounds open and unfinished', expect: ['harmony.cadence.half'], topic: 'half cadence' },
  { text: 'I need a question and answer phrase pair', expect: ['harmony.cadence.half', 'form.antecedent-consequent'], topic: 'half cadence' },
  // dissonance and decoration
  { text: 'add a suspension before the cadence', expect: ['suspension.4-3', 'suspension.7-6'], topic: 'suspension' },
  { text: 'add tension by holding a note over the chord change', expect: ['suspension.4-3', 'suspension.7-6'], topic: 'suspension' },
  { text: 'a chain of suspensions over a moving bass', expect: ['suspension.7-6', 'suspension.chain'], topic: 'suspension chain' },
  { text: 'fill the gap between two notes with a stepwise passing note', expect: ['melody.passing-tones'], topic: 'passing tone' },
  { text: 'decorate the held note by stepping away and back', expect: ['melody.neighbour-tones'], topic: 'neighbour tone' },
  // harmonising and texture
  { text: 'harmonise this melody in four parts', expect: ['harmony.harmonise-chorale-melody'], topic: 'harmonising' },
  { text: 'write the alto tenor and bass under the soprano tune', expect: ['harmony.harmonise-chorale-melody'], topic: 'harmonising' },
  { text: 'piano accompaniment pattern for the left hand', expect: ['accompaniment.alberti-bass', 'texture.piano-bass-patterns'], topic: 'accompaniment' },
  { text: 'a broken chord figure in the piano under the voices', expect: ['accompaniment.alberti-bass', 'texture.piano-arpeggiated-accompaniment'], topic: 'accompaniment' },
  { text: 'two voice counterpoint note against note', expect: ['counterpoint.first-species'], topic: 'first species' },
  // not covered yet: the to-do list for the choral piece
  { text: 'modulate to the dominant key smoothly', expect: ['harmony.modulation-to-dominant'], topic: 'modulation' },
  { text: 'use a secondary dominant to add colour', expect: ['harmony.secondary-dominant'], topic: 'secondary dominants' },
  { text: 'a repeated sequence rising by step', expect: ['melody.sequence'], topic: 'sequences' },
  { text: 'imitation between the sopranos and the basses', expect: ['texture.imitation'], topic: 'imitation and canon' },
  { text: 'hold a pedal note in the bass under changing chords', expect: ['harmony.pedal-point'], topic: 'pedal point' },
  { text: 'set the words so the stressed syllables fall on strong beats', expect: ['choral.word-setting'], topic: 'word setting' },
  { text: 'a melisma on the last syllable', expect: ['choral.melisma'], topic: 'melisma' },
  { text: 'divide the sopranos into two parts', expect: ['choral.eight-part-writing'], topic: 'divisi and eight-part writing' },
  { text: 'double choir antiphonal writing', expect: ['texture.antiphonal-writing', 'choral.eight-part-writing'], topic: 'divisi and eight-part writing' },
  { text: 'build a climax with a crescendo and rising line', expect: ['form.climax-and-dynamics', 'rhythm.acceleration'], topic: 'climax and dynamics' },
  { text: 'end on a major chord in a minor piece', expect: ['harmony.picardy-third'], topic: 'picardy third' },
  { text: 'cadential six-four chord before the dominant', expect: ['harmony.cadential-six-four'], topic: 'cadential 6-4' },
  { text: 'an appoggiatura on the strong beat', expect: ['melody.appoggiatura'], topic: 'appoggiatura' },
  { text: 'chromatic passing notes in the inner voices', expect: ['voice-leading.chromatic-line'], topic: 'chromatic voice leading' },
  { text: 'circle of fifths progression', expect: ['harmony.circle-of-fifths'], topic: 'harmonic progressions' },
  { text: 'unison opening that opens out into harmony', expect: ['texture.unison-to-harmony'], topic: 'texture contrast' },
  { text: 'make the harmony more colourful with seventh chords', expect: ['harmony.seventh-chords'], topic: 'seventh chords' },
  // not covered yet (next build list)
  { text: 'write a fugue exposition with a subject and answer', expect: ['counterpoint.fugal-exposition'], topic: 'fugue' },
  { text: 'a repeating ostinato under the melody', expect: ['texture.ostinato'], topic: 'ostinato' },
  { text: 'an augmented sixth chord before the dominant', expect: ['harmony.augmented-sixth'], topic: 'augmented sixth chords' },
  { text: 'write in a church mode instead of major or minor', expect: ['harmony.modal-writing'], topic: 'modal writing' },
  { text: 'a hemiola at the cadence', expect: ['rhythm.hemiola'], topic: 'hemiola' },
  { text: 'add jazz extensions to the chords', expect: ['harmony.jazz-extensions'], topic: 'jazz harmony' },
  { text: 'modulate to the relative minor', expect: ['harmony.modulation-to-relative'], topic: 'modulation to other keys' },
  { text: 'a bass line that walks in steps', expect: ['melody.bass-line-in-steps', 'texture.piano-bass-patterns'], topic: 'bass lines' },
  { text: 'call and response between solo and choir', expect: ['texture.call-and-response'], topic: 'call and response' },
  { text: 'a countermelody above the tune', expect: ['texture.countermelody'], topic: 'countermelody' },
  { text: 'suspension chain with a descending bass', expect: ['suspension.chain'], topic: 'suspension chains' },
  { text: 'a tierce de picardie at the end of the minor piece, soprano on the major third', expect: ['harmony.picardy-third'], topic: 'picardy third' },
  { text: 'write a coda that winds the piece down', expect: ['form.coda-and-endings'], topic: 'codas and endings' },
  { text: 'a transition that links two sections', expect: ['form.transition'], topic: 'transitions' },
  { text: 'a rhythmic motif that unifies the piece', expect: ['melody.motif-development'], topic: 'motif development' },
  { text: 'a lullaby feel with a gentle rocking pattern', expect: ['style.lullaby'], topic: 'character and genre' },
  { text: 'a march rhythm with a strong pulse', expect: ['style.march'], topic: 'character and genre' },
  { text: 'solo voice with piano accompaniment', expect: ['texture.voice-and-piano'], topic: 'voice and piano' },
  { text: 'a cappella ending that fades away', expect: ['form.coda-and-endings'], topic: 'codas and endings' },
  { text: 'let the harmony stay on the home chord at the start', expect: ['harmony.tonic-prolongation'], topic: 'tonic prolongation' },
  { text: 'prepare the dominant with a chord on the second degree', expect: ['harmony.predominant-ii6'], topic: 'predominant harmony' },
  { text: 'make the singers breathe in the right places', expect: ['choral.breath-and-phrasing'], topic: 'breath and phrasing' },
  { text: 'picture the words in the music, a falling line for sorrow', expect: ['choral.text-painting'], topic: 'word painting' },
  { text: 'escape tone or cambiata as decoration', expect: ['melody.escape-tone-cambiata'], topic: 'escape tone and cambiata' },
  { text: 'swap soprano and bass notes to change the inversion', expect: ['harmony.voice-exchange'], topic: 'voice exchange' },
  { text: 'a dance in three time with a waltz feel', expect: [], topic: 'dance forms' },
  { text: 'a gospel or spiritual feel with call and response', expect: ['texture.call-and-response'], topic: 'call and response' },
  { text: 'write a lyrical slow melody for the alto solo', expect: [], topic: 'lyrical melody writing' },
];
