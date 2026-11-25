// The curriculum coverage matrix: every topic from the public curricula we use as a checklist, mapped to library entries, with what is missing.
// Run: node tools/curriculum-matrix.mjs   (writes docs/coverage/curriculum-matrix.json and docs/CURRICULUM-COVERAGE.md)
// Sources are used as TOPIC LISTS only (facts about what is taught), never copied text. See docs/PROF-SOURCES-SURVEY.md for licence rules.
import { readdirSync, writeFileSync } from 'node:fs';

const AP = 'AP Music Theory Course and Exam Description (College Board, 2026 edition), course framework topics';
const RCM = 'Royal Conservatory of Music, Theory Syllabus 2016 edition, Levels 9-10 Harmony & Counterpoint, ARCT Harmony & Counterpoint, ARCT Analysis';
const OMT = 'Open Music Theory v2 (CC BY-SA 4.0), table of contents read via the Internet Archive';
const UMN = 'Music Composition & Theory, Justin Henry Rubin, University of Minnesota Duluth (CC BY 4.0), contents';
const OWN = 'Found by listening to Prof outputs (2026-11-25), not from a curriculum';

// kind: fundamental = notation facts the engine must know (not a technique); technique = something a composer applies.
// status: covered | partial | gap | parked (deliberately not now: jazz, pop, orchestration) | engine (fundamental, handled by the engine) | engine-gap (fundamental the engine does not yet model)
const T = (source, ref, label, kind, status, ids = [], note = '') => ({ source, ref, label, kind, status, ids, note });
const items = [
  // ---- AP Music Theory ----
  T(AP, '1.1', 'Pitch and pitch notation', 'fundamental', 'engine'),
  T(AP, '1.2', 'Rhythmic values', 'fundamental', 'engine'),
  T(AP, '1.3', 'Half steps and whole steps', 'fundamental', 'engine'),
  T(AP, '1.4', 'Major scales and scale degrees', 'fundamental', 'engine'),
  T(AP, '1.5', 'Major keys and key signatures', 'fundamental', 'engine'),
  T(AP, '1.6', 'Simple and compound beat division', 'technique', 'gap', [], 'Writing in compound time (6/8, 12/8) and its feel; triplet subdivision of the beat.'),
  T(AP, '1.7', 'Meter and time signature', 'fundamental', 'engine'),
  T(AP, '1.8', 'Rhythmic patterns', 'technique', 'partial', ['rhythm.syncopation', 'rhythm.hemiola', 'rhythm.layering'], 'Missing: dotted and swung patterns, triplet patterns, anacrusis, rhythmic motifs as a device.'),
  T(AP, '1.9', 'Tempo', 'technique', 'gap', [], 'Tempo choice, rubato, ritardando and accelerando as expressive devices.'),
  T(AP, '1.10', 'Dynamics and articulation', 'technique', 'partial', ['form.climax-and-dynamics'], 'Missing: articulation (staccato, legato, accent) as a technique and shaping phrases with dynamics.'),
  T(AP, '2.1', 'Minor scales: natural, harmonic, melodic', 'fundamental', 'engine'),
  T(AP, '2.2', 'Relative keys', 'fundamental', 'engine'),
  T(AP, '2.3', 'Key relationships: parallel, closely and distantly related', 'technique', 'partial', ['harmony.modulation-to-dominant', 'harmony.modulation-to-relative', 'harmony.borrowed-chord'], 'Missing: moving to the parallel key, distant key relationships.'),
  T(AP, '2.4', 'Other scales: chromatic, whole-tone, pentatonic', 'technique', 'partial', ['melody.pentatonic', 'voice-leading.chromatic-line'], 'Missing: whole-tone, octatonic, blues scale.'),
  T(AP, '2.5', 'Interval size and quality', 'fundamental', 'engine'),
  T(AP, '2.6', 'Interval inversion and compound intervals', 'fundamental', 'engine'),
  T(AP, '2.7', 'Transposing instruments', 'fundamental', 'engine-gap', [], 'Out of scope until orchestration beyond choir and piano.'),
  T(AP, '2.8', 'Timbre', 'technique', 'gap', [], 'Choice of voices and registers for colour (choir and piano only for now).'),
  T(AP, '2.9', 'Melodic features', 'technique', 'covered', ['melody.contour-and-climax', 'melody.stepwise-contour', 'melody.leading-tone-resolution']),
  T(AP, '2.10', 'Melodic transposition', 'technique', 'covered', ['melody.sequence', 'melody.motif-transformation']),
  T(AP, '2.11', 'Texture and texture types', 'technique', 'covered', ['texture.change-of-texture', 'texture.unison-to-harmony', 'choral.homophonic-chorale-texture', 'texture.voice-and-piano']),
  T(AP, '2.12', 'Texture devices', 'technique', 'covered', ['texture.imitation', 'texture.ostinato', 'texture.drone', 'texture.countermelody', 'texture.call-and-response']),
  T(AP, '2.13', 'Rhythmic devices', 'technique', 'partial', ['rhythm.syncopation', 'rhythm.hemiola', 'rhythm.augmentation-diminution', 'rhythm.cross-rhythm', 'rhythm.complementary-rhythm'], 'Missing: hocket as a named device, ties across the bar, rhythmic ostinato.'),
  T(AP, '3.1', 'Triad and chord qualities', 'fundamental', 'engine'),
  T(AP, '3.2', 'Diatonic chords and Roman numerals', 'fundamental', 'engine'),
  T(AP, '3.3', 'Chord inversions and figured bass', 'technique', 'partial', ['harmony.first-inversion-chords', 'harmony.cadential-six-four'], 'Missing: second inversion beyond the cadential, figured bass notation and realisation.'),
  T(AP, '3.4', 'Seventh chords', 'technique', 'covered', ['harmony.seventh-chords']),
  T(AP, '3.5', 'Seventh chord inversions and figures', 'technique', 'partial', ['harmony.seventh-chords'], 'Inversions are not treated separately.'),
  T(AP, '4.1', 'Soprano-bass counterpoint', 'technique', 'covered', ['counterpoint.first-species', 'voice-leading.contrary-motion', 'melody.bass-line-in-steps']),
  T(AP, '4.2', 'SATB voice leading', 'technique', 'covered', ['voice-leading.avoid-parallel-perfects', 'voice-leading.spacing-and-range', 'voice-leading.common-tones', 'voice-leading.hidden-perfects']),
  T(AP, '4.3', 'Harmonic progression, functional harmony and cadences', 'technique', 'covered', ['harmony.cadence.authentic', 'harmony.cadence.half', 'harmony.cadence.plagal', 'harmony.cadence.deceptive', 'harmony.tonic-prolongation', 'harmony.circle-of-fifths']),
  T(AP, '4.4', 'Voice leading with seventh chords', 'technique', 'partial', ['harmony.seventh-chords'], 'Resolution of the seventh is mentioned; no dedicated voice-leading entry.'),
  T(AP, '4.5', 'Voice leading with seventh chords in inversions', 'technique', 'gap'),
  T(AP, '5.1', 'Predominant function: IV and ii', 'technique', 'partial', ['harmony.predominant-ii6'], 'IV is not covered on its own.'),
  T(AP, '5.2', 'The vi chord', 'technique', 'partial', ['harmony.cadence.deceptive'], 'vi as a tonic substitute is not covered.'),
  T(AP, '5.3', 'Predominant seventh chords', 'technique', 'partial', ['harmony.seventh-chords']),
  T(AP, '5.4', 'The iii chord', 'technique', 'gap'),
  T(AP, '5.5', 'Cadences and predominant function', 'technique', 'covered', ['harmony.cadence.authentic', 'harmony.predominant-ii6']),
  T(AP, '5.6', 'Cadential 6-4', 'technique', 'covered', ['harmony.cadential-six-four']),
  T(AP, '5.7', 'Additional 6-4 chords (passing, pedal, arpeggiated)', 'technique', 'gap'),
  T(AP, '6.1', 'Passing and neighbour tones (identify)', 'technique', 'covered', ['melody.passing-tones', 'melody.neighbour-tones']),
  T(AP, '6.2', 'Passing and neighbour tones (write)', 'technique', 'covered', ['melody.passing-tones', 'melody.neighbour-tones', 'melody.embellishment-and-diminution']),
  T(AP, '6.3', 'Anticipation, escape tone, appoggiatura, pedal', 'technique', 'covered', ['melody.anticipation', 'melody.escape-tone-cambiata', 'melody.appoggiatura', 'harmony.pedal-point']),
  T(AP, '6.4', 'Suspensions and retardations', 'technique', 'covered', ['suspension.4-3', 'suspension.7-6', 'suspension.9-8', 'suspension.chain', 'suspension.retardation']),
  T(AP, '6.5', 'Motive and motivic transformation', 'technique', 'covered', ['melody.motif-development', 'melody.motif-transformation', 'melody.fragmentation']),
  T(AP, '6.6', 'Melodic sequence', 'technique', 'covered', ['melody.sequence']),
  T(AP, '6.7', 'Harmonic sequence', 'technique', 'partial', ['harmony.circle-of-fifths', 'harmony.sequential-modulation'], 'Missing: ascending fifths, descending 5-6, ascending 5-6, descending thirds, parallel 6-3.'),
  T(AP, '7.1', 'Tonicisation through secondary dominants', 'technique', 'covered', ['harmony.secondary-dominant']),
  T(AP, '7.2', 'Part writing of secondary dominants', 'technique', 'partial', ['harmony.secondary-dominant']),
  T(AP, '7.3', 'Tonicisation through secondary leading-tone chords', 'technique', 'partial', ['harmony.diminished-seventh']),
  T(AP, '7.4', 'Part writing of secondary leading-tone chords', 'technique', 'partial', ['harmony.diminished-seventh']),
  T(AP, '8.1', 'Modes', 'technique', 'partial', ['harmony.modal-writing'], 'Each mode (Dorian, Phrygian, Lydian, Mixolydian) and its characteristic notes could have its own entry.'),
  T(AP, '8.2', 'Phrase relationships', 'technique', 'partial', ['form.antecedent-consequent', 'form.sentence', 'form.phrase-extension-and-elision'], 'Missing: parallel versus contrasting period as separate entries, phrase group, double period.'),
  T(AP, '8.3', 'Common formal sections', 'technique', 'partial', ['form.binary-and-ternary', 'form.transition', 'form.coda-and-endings', 'form.variation'], 'Missing: introduction, retransition, verse and refrain, strophic and through-composed.'),
  // ---- Royal Conservatory (advanced) ----
  T(RCM, 'L9 genres', 'Dance types: sarabande, gigue, minuet, bourree, gavotte', 'technique', 'gap', [], 'Rhythm and phrase profile of each dance.'),
  T(RCM, 'L9 form', 'Balanced and rounded binary form', 'technique', 'partial', ['form.binary-and-ternary']),
  T(RCM, 'L9 counterpoint', 'Two-part contrapuntal composition over a bass; invention', 'technique', 'partial', ['counterpoint.first-species', 'counterpoint.fifth-species', 'texture.imitation'], 'No entry for the two-part invention or free two-part counterpoint.'),
  T(RCM, 'L10 harmony', 'Dominant 9th and 13th chords', 'technique', 'covered', ['harmony.dominant-ninth-thirteenth', 'harmony.jazz-extensions']),
  T(RCM, 'L10 harmony', 'Chords from the melodic minor scale', 'technique', 'gap'),
  T(RCM, 'L10 procedures', 'Descending and ascending 5-6 sequences', 'technique', 'gap'),
  T(RCM, 'L10 procedures', 'Ascending fifths sequence', 'technique', 'gap'),
  T(RCM, 'L10 form', 'Sonata form: exposition, bridge, development, dominant preparation, recapitulation, coda', 'technique', 'gap'),
  T(RCM, 'L10 form', 'Compound ternary form', 'technique', 'gap'),
  T(RCM, 'L10 form', 'Five-part rondo and sonata-rondo', 'technique', 'gap'),
  T(RCM, 'L10 fugue', 'Fugal exposition: subject, tonal and real answer, countersubject', 'technique', 'covered', ['counterpoint.fugal-exposition', 'counterpoint.fugue-answer-and-countersubject']),
  T(RCM, 'L10 fugue', 'Stretto and invertible counterpoint', 'technique', 'covered', ['counterpoint.stretto', 'counterpoint.invertible']),
  T(RCM, 'ARCT fugue', 'Redundant entry, link or codetta, episode, counter-exposition', 'technique', 'gap'),
  T(RCM, 'ARCT harmony', 'Neapolitan chord', 'technique', 'covered', ['harmony.neapolitan-sixth']),
  T(RCM, 'ARCT harmony', 'Augmented sixth chords (Italian, French, German)', 'technique', 'covered', ['harmony.augmented-sixth']),
  T(RCM, 'ARCT harmony', 'Common-tone diminished seventh chords', 'technique', 'partial', ['harmony.diminished-seventh']),
  T(RCM, 'ARCT harmony', 'Altered dominants (flat 9, flat 13)', 'technique', 'gap'),
  T(RCM, 'ARCT harmony', 'Chords from modal mixture', 'technique', 'covered', ['harmony.borrowed-chord']),
  T(RCM, 'ARCT harmony', 'Modulation to any key: pivot chord, common-tone and enharmonic', 'technique', 'partial', ['harmony.sequential-modulation', 'harmony.modulation-to-dominant', 'harmony.modulation-to-relative'], 'Missing: pivot-chord modulation, direct and enharmonic modulation.'),
  T(RCM, 'ARCT harmony', 'Figured bass realisation', 'technique', 'gap'),
  T(RCM, 'ARCT harmony', 'Chorale harmonisation in the style of Bach', 'technique', 'covered', ['harmony.harmonise-chorale-melody', 'choral.homophonic-chorale-texture']),
  T(RCM, 'ARCT analysis', 'Fugue devices: inversion, augmentation, diminution', 'technique', 'covered', ['rhythm.augmentation-diminution', 'melody.motif-transformation']),
  T(RCM, 'ARCT analysis', '19th-century art song structure: strophic, modified strophic, through-composed', 'technique', 'gap', [], 'Related: text and music (choral.text-painting).'),
  T(RCM, 'ARCT analysis', 'Post-1900 scales: whole-tone, octatonic, blues, modes', 'technique', 'gap'),
  T(RCM, 'ARCT analysis', 'Post-1900 chords: quartal, quintal, polychords, clusters, added-note chords', 'technique', 'partial', ['harmony.quartal-chords', 'harmony.clusters-and-seconds', 'harmony.added-note-chords'], 'Missing: quintal chords and polychords.'),
  T(RCM, 'ARCT analysis', 'Post-1900 procedures: ostinato, imitation, pedal', 'technique', 'covered', ['texture.ostinato', 'texture.imitation', 'harmony.pedal-point']),
  T(RCM, 'ARCT analysis', 'Non-tonal organisation: transposition, inversion, retrograde, twelve-tone rows', 'technique', 'gap'),

  // ---- Open Music Theory (technique-level topics; the fundamentals chapters are covered by the engine) ----
  T(OMT, 'II species', 'Species counterpoint, first to fifth species', 'technique', 'covered', ['counterpoint.first-species', 'counterpoint.second-species', 'counterpoint.third-species', 'counterpoint.fourth-species', 'counterpoint.fifth-species']),
  T(OMT, 'II 16th c.', '16th-century contrapuntal style: imitation, melody, rhythm, text setting, texture, harmony', 'technique', 'gap', [], 'Renaissance polyphony as a style (modal, imitative, even note flow).'),
  T(OMT, 'II fugue', 'High Baroque fugal exposition: subject, answer, countersubject, free counterpoint, links', 'technique', 'covered', ['counterpoint.fugal-exposition', 'counterpoint.fugue-answer-and-countersubject']),
  T(OMT, 'II ground', 'Ground bass and multiple harmonisations of a given bass', 'technique', 'partial', ['texture.ground-bass'], 'Missing: harmonising one bass in several ways.'),
  T(OMT, 'II galant', 'Galant schemas: Meyer, Prinner, Romanesca and others', 'technique', 'gap', [], 'Stock opening and closing patterns of the 18th century, each a bass and melody pair.'),
  T(OMT, 'II octave', 'Rule of the octave and harmonising the scale with sequences', 'technique', 'gap'),
  T(OMT, 'III phrase', 'Phrase archetypes: sentence and period', 'technique', 'covered', ['form.sentence', 'form.antecedent-consequent']),
  T(OMT, 'III phrase', 'Repeated phrase, compound and hybrid phrase-level forms', 'technique', 'gap'),
  T(OMT, 'III expansion', 'Expansion and contraction of phrases', 'technique', 'partial', ['form.phrase-extension-and-elision'], 'Contraction (shortening a phrase) is not covered.'),
  T(OMT, 'III sections', 'Formal sections: core and auxiliary (introduction, transition, retransition, closing, coda)', 'technique', 'partial', ['form.transition', 'form.coda-and-endings'], 'Introduction and retransition missing.'),
  T(OMT, 'III binary', 'Binary form: rounded, simple, balanced', 'technique', 'partial', ['form.binary-and-ternary'], 'The three binary types are not separated.'),
  T(OMT, 'III ternary', 'Ternary form: simple and compound, contrasting B section', 'technique', 'partial', ['form.binary-and-ternary']),
  T(OMT, 'III sonata', 'Sonata form: exposition, development, recapitulation, MC, EEC, ESC', 'technique', 'gap'),
  T(OMT, 'III rondo', 'Rondo: refrains, episodes, five-part and sonata rondo', 'technique', 'gap'),
  T(OMT, 'III song', 'Strophic and AABA forms; verse-chorus form', 'technique', 'gap'),
  T(OMT, 'IV cadences', 'Authentic and half cadences, cadential strength, imperfect authentic', 'technique', 'covered', ['harmony.cadence.authentic', 'harmony.cadence.half']),
  T(OMT, 'IV predom', 'Strong predominants: ii6, IV, root position ii, ii7 and other predominant sevenths', 'technique', 'partial', ['harmony.predominant-ii6', 'harmony.seventh-chords']),
  T(OMT, 'IV tonic', 'Prolonging tonic: V6, inverted V7s, leading-tone chord, plagal motion', 'technique', 'partial', ['harmony.tonic-prolongation', 'harmony.cadence.plagal']),
  T(OMT, 'IV 6/4', '6/4 chords: cadential, passing, pedal, arpeggiated', 'technique', 'partial', ['harmony.cadential-six-four']),
  T(OMT, 'IV la', 'Scale degree 6 in the bass; the iii chord with 3 in the bass', 'technique', 'gap'),
  T(OMT, 'IV tonic.', 'Tonicisation and extended tonicisation; modulation to closely related keys with pivot chords', 'technique', 'partial', ['harmony.secondary-dominant', 'harmony.modulation-to-dominant', 'harmony.modulation-to-relative'], 'Pivot-chord technique missing.'),
  T(OMT, 'V mixture', 'Modal mixture and the Picardy third', 'technique', 'covered', ['harmony.borrowed-chord', 'harmony.picardy-third']),
  T(OMT, 'V chords', 'Neapolitan sixth; augmented sixth chords', 'technique', 'covered', ['harmony.neapolitan-sixth', 'harmony.augmented-sixth']),
  T(OMT, 'V ct', 'Common-tone chords (CTo7, CT+6) and harmonic elision', 'technique', 'partial', ['harmony.diminished-seventh'], 'Harmonic elision missing.'),
  T(OMT, 'V modulation', 'Chromatic modulation: enharmonic reinterpretation, equal divisions of the octave', 'technique', 'gap'),
  T(OMT, 'V sequences', 'Chromatic sequences: descending fifths, 5-6 (ascending and descending), parallel 6/3', 'technique', 'partial', ['harmony.circle-of-fifths'], '5-6 and parallel 6/3 missing.'),
  T(OMT, 'V omnibus', 'The omnibus progression', 'technique', 'gap'),
  T(OMT, 'V altered', 'Altered and extended chords', 'technique', 'partial', ['harmony.dominant-ninth-thirteenth', 'harmony.jazz-extensions'], 'Altered dominants missing.'),
  T(OMT, 'V neoR', 'Neo-Riemannian transformations (P, L, R) and the Tonnetz', 'technique', 'gap'),
  T(OMT, 'V mediants', 'Diatonic and chromatic mediants', 'technique', 'partial', ['harmony.chromatic-mediant'], 'Diatonic and doubly-chromatic mediants missing.'),
  T(OMT, 'VI jazz', 'Jazz: swing, chord symbols, voicings, ii-V-I, substitutions, chord-scale theory, blues', 'technique', 'parked', ['harmony.jazz-extensions'], 'Parked on purpose (a large area).'),
  T(OMT, 'VII pop', 'Popular music: rhythm and meter, forms, texture layers, harmonic schemas', 'technique', 'parked', [], 'Parked for now.'),
  T(OMT, 'VIII rhythm', 'Twentieth-century rhythm: asymmetrical meter, ametric, changing meter, polymeter, metric modulation', 'technique', 'gap'),
  T(OMT, 'VIII sets', 'Pitch-class sets, normal order, prime form, interval-class vectors', 'technique', 'gap'),
  T(OMT, 'VIII collections', 'Pandiatonicism and scale collections: whole-tone, octatonic, hexatonic, acoustic', 'technique', 'gap'),
  T(OMT, 'VIII modes', 'Diatonic modes in the 20th century and globally', 'technique', 'partial', ['harmony.modal-writing']),
  T(OMT, 'IX twelve-tone', 'Twelve-tone rows, operations, matrices, composing with a row', 'technique', 'gap'),
  T(OMT, 'X orch', 'Orchestration: combinations, color changes, transcription from piano', 'technique', 'parked', [], 'Beyond choir and piano.'),
  // ---- Music Composition & Theory (Rubin, UMN) ----
  T(UMN, 'Part I ch.1', 'Composing a basso ostinato', 'technique', 'covered', ['texture.ground-bass', 'texture.ostinato']),
  T(UMN, 'Part I ch.2', 'Composing in binary forms', 'technique', 'partial', ['form.binary-and-ternary']),
  T(UMN, 'Part I ch.3', 'Composing in ternary forms', 'technique', 'partial', ['form.binary-and-ternary']),
  T(UMN, 'Part I ch.4', 'Composing a sonata', 'technique', 'gap'),
  T(UMN, 'Part I ch.5', 'Composing canons', 'technique', 'covered', ['counterpoint.canon', 'counterpoint.stretto']),
  T(UMN, 'Part I ch.6', 'Composing a fugue', 'technique', 'partial', ['counterpoint.fugal-exposition', 'counterpoint.fugue-answer-and-countersubject'], 'Beyond the exposition: episodes, development, final entries.'),
  T(UMN, 'Part I ch.7', 'Composing chorale settings', 'technique', 'covered', ['harmony.harmonise-chorale-melody', 'choral.homophonic-chorale-texture']),
  T(UMN, 'Part I ch.8', 'Composing a theme and variations', 'technique', 'covered', ['form.variation']),
  T(UMN, 'Part I ch.9', 'Composing an aria (da capo and recitative)', 'technique', 'gap'),
  T(UMN, 'Part II ch.10', 'Quartal harmony', 'technique', 'covered', ['harmony.quartal-chords']),
  T(UMN, 'Part II ch.11', 'Synthetic scales (whole-tone, octatonic, others)', 'technique', 'gap'),
  T(UMN, 'Part II ch.12', 'Polytonality', 'technique', 'gap'),
  T(UMN, 'Part II ch.13', 'Nonfunctional tonality', 'technique', 'gap'),
  T(UMN, 'Part II ch.14', 'Composing with sets', 'technique', 'gap'),
  T(UMN, 'Part II ch.15', 'Dodecaphony (12-tone technique)', 'technique', 'gap'),
  T(UMN, 'Part II ch.16', 'Process music (minimalism)', 'technique', 'gap'),
  T(UMN, 'Part II ch.17', 'Aleatoric music', 'technique', 'gap', [], 'Chance and indeterminate procedures; hard to notate for this app.'),
  T(UMN, 'Part II ch.18', 'Mass sonority (clusters, textures as masses)', 'technique', 'partial', ['harmony.clusters-and-seconds']),
  T(UMN, 'Part II ch.19', 'Microtonality', 'technique', 'gap', [], 'The score model has no microtones.'),
  T(UMN, 'Part III ch.20', 'Techniques of orchestration', 'technique', 'parked', [], 'Beyond choir and piano.'),
  // ---- Found by listening ----
  T(OWN, 'triplets', 'Triplet figures, triplet accompaniment against duplets', 'technique', 'covered', ['rhythm.triplets', 'texture.piano-triplet-accompaniment', 'rhythm.cross-rhythm'], 'Added 2026-11-25 after no Prof piece used one (13% of bars in real songs do).'),
  T(OWN, 'piano role', 'Independent piano part: echo, counter-melody, rhythmic contrast to the choir', 'technique', 'covered', ['texture.piano-independent-role', 'texture.piano-triplet-accompaniment']),
  T(OWN, 'ties', 'Ties across the barline and across beats (sustained and syncopated notes)', 'technique', 'covered', ['rhythm.ties-and-syncopated-sustain'], 'Measured gap: 12% of bars in real songs, none in 58 Prof pieces.'),
  T(OWN, 'dotted', 'Dotted rhythms as a character (lilt, march, French overture)', 'technique', 'covered', ['rhythm.dotted-rhythms'], 'Measured gap: 8% of notes in real songs, 2% in Prof pieces.'),
  T(OWN, 'vocal rhythm', 'Varied note lengths in a vocal line; equal activity with independent rhythm in choral parts', 'technique', 'covered', ['texture.rhythmic-independence', 'rhythm.layering', 'rhythm.single-voice-decoration'], 'Real choral music: parts equally busy (spread 0.11) but not in lockstep; Prof pieces uneven (0.29).'),
  T(OWN, 'off-beat', 'Starting notes between the beats (anacrusis, offbeat entries, syncopation)', 'technique', 'covered', ['rhythm.offbeat-entries', 'rhythm.syncopation'], 'Measured gap: 46% of notes in real songs, 19% in Prof pieces.'),
  T(OWN, 'dissonance', 'Dissonance as colour: treatment, added-note chords, clusters, unprepared clashes', 'technique', 'partial', ['harmony.dissonance-treatment', 'harmony.added-note-chords', 'harmony.clusters-and-seconds', 'harmony.quartal-chords'], 'Missing: dissonance by style (how strict), roughness, unprepared sevenths, polytonality.'),
];


// Library growth after the matrix was first written: each rule sets status and entries for every topic whose label matches (a regular expression).
const GROW = [
  [/^Simple and compound beat division/, 'covered', ['rhythm.compound-time', 'rhythm.triplets']],
  [/^Tempo$/, 'covered', ['rhythm.tempo-and-rubato']],
  [/^Timbre$/, 'covered', ['choral.register-and-colour']],
  [/^Voice leading with seventh chords/, 'covered', ['voice-leading.seventh-chord-inversions', 'harmony.seventh-chords']],
  [/^The iii chord$/, 'covered', ['harmony.mediant-iii-chord']],
  [/^Additional 6-4 chords/, 'covered', ['harmony.six-four-chords']],
  [/^6\/4 chords: cadential/, 'covered', ['harmony.cadential-six-four', 'harmony.six-four-chords']],
  [/^Dance types/, 'covered', ['style.dance-types']],
  [/^Chords from the melodic minor/, 'covered', ['harmony.melodic-minor-chords']],
  [/^Descending and ascending 5-6/, 'covered', ['harmony.sequence-5-6']],
  [/^Ascending fifths sequence/, 'covered', ['harmony.sequence-ascending-fifths']],
  [/^Harmonic sequence$/, 'covered', ['harmony.circle-of-fifths', 'harmony.sequence-5-6', 'harmony.sequence-ascending-fifths', 'harmony.sequence-parallel-63', 'harmony.sequential-modulation']],
  [/^Chromatic sequences/, 'covered', ['harmony.chromatic-sequences', 'harmony.circle-of-fifths', 'harmony.sequence-5-6', 'harmony.sequence-parallel-63', 'harmony.sequence-ascending-fifths']],
  [/^Sonata form|^Composing a sonata/, 'covered', ['form.sonata']],
  [/^Compound ternary/, 'covered', ['form.compound-ternary']],
  [/^Five-part rondo|^Rondo:/, 'covered', ['form.rondo']],
  [/^Redundant entry/, 'covered', ['counterpoint.fugue-beyond-exposition']],
  [/^Composing a fugue/, 'covered', ['counterpoint.fugal-exposition', 'counterpoint.fugue-answer-and-countersubject', 'counterpoint.fugue-beyond-exposition']],
  [/^Altered dominants|^Altered and extended chords/, 'covered', ['harmony.altered-dominant', 'harmony.dominant-ninth-thirteenth', 'harmony.jazz-extensions']],
  [/^Figured bass realisation/, 'covered', ['harmony.figured-bass']],
  [/^Chord inversions and figured bass/, 'covered', ['harmony.first-inversion-chords', 'harmony.figured-bass', 'harmony.six-four-chords']],
  [/^19th-century art song|^Strophic and AABA/, 'covered', ['form.song-forms']],
  [/^Post-1900 scales|^Pandiatonicism and scale|^Synthetic scales/, 'covered', ['melody.synthetic-scales', 'melody.whole-tone', 'melody.octatonic', 'melody.blues-scale', 'melody.hexatonic-and-acoustic', 'harmony.pandiatonicism']],
  [/^Other scales/, 'covered', ['melody.pentatonic', 'melody.whole-tone', 'melody.octatonic', 'melody.blues-scale', 'voice-leading.chromatic-line']],
  [/^Non-tonal organisation|^Twelve-tone rows|^Dodecaphony|^Composing with sets|^Pitch-class sets/, 'covered', ['style.twelve-tone', 'harmony.pitch-class-sets']],
  [/^16th-century contrapuntal/, 'covered', ['style.renaissance-polyphony']],
  [/^Galant schemas/, 'covered', ['galant.prinner', 'galant.romanesca', 'galant.do-re-mi', 'galant.meyer', 'galant.jupiter', 'galant.pastorella', 'galant.sol-fa-mi', 'galant.fonte', 'galant.monte', 'galant.ponte', 'galant.fenaroli', 'galant.modulating-prinner', 'galant.cadences', 'galant.quiescenza'], 'Checked against Open Music Theory\'s summary tables (2026-11-25). The Prinner and Do-Re-Mi were written earlier and agree with it.'],
  [/^Rule of the octave/, 'covered', ['harmony.rule-of-the-octave', 'harmony.sequence-5-6']],
  [/^Repeated phrase, compound/, 'covered', ['form.phrase-hybrids']],
  [/^Expansion and contraction/, 'covered', ['form.phrase-extension-and-elision', 'form.phrase-contraction']],
  [/^Formal sections|^Common formal sections/, 'covered', ['form.transition', 'form.coda-and-endings', 'form.introduction-retransition', 'form.song-forms', 'form.variation']],
  [/^Scale degree 6 in the bass/, 'covered', ['harmony.six-in-the-bass', 'harmony.mediant-iii-chord']],
  [/^Chromatic modulation/, 'covered', ['harmony.chromatic-modulation', 'harmony.pivot-chord-modulation', 'harmony.equal-divisions-of-the-octave']],
  [/^Tonicisation and extended/, 'covered', ['harmony.secondary-dominant', 'harmony.pivot-chord-modulation', 'harmony.modulation-to-dominant', 'harmony.modulation-to-relative']],
  [/^Modulation to any key/, 'covered', ['harmony.pivot-chord-modulation', 'harmony.chromatic-modulation', 'harmony.sequential-modulation']],
  [/^The omnibus/, 'covered', ['harmony.omnibus']],
  [/^Neo-Riemannian/, 'covered', ['harmony.neo-riemannian']],
  [/^Diatonic and chromatic mediants/, 'covered', ['harmony.chromatic-mediant', 'harmony.diatonic-mediants']],
  [/^Common-tone/, 'covered', ['harmony.common-tone-chords', 'harmony.diminished-seventh', 'harmony.harmonic-elision']],
  [/^Twentieth-century rhythm/, 'covered', ['rhythm.asymmetric-meter', 'rhythm.changing-meter', 'rhythm.polymeter', 'rhythm.ametric-music', 'texture.ostinato']],
  [/^Diatonic modes in the 20th|^Modes$/, 'covered', ['harmony.modal-writing', 'harmony.mode-dorian', 'harmony.mode-phrygian', 'harmony.mode-lydian', 'harmony.mode-mixolydian']],
  [/^Jazz:/, 'covered', ['jazz.swing-rhythm', 'jazz.chord-symbols-and-extensions', 'jazz.voicings', 'jazz.ii-v-i', 'jazz.turnarounds', 'jazz.substitutions', 'jazz.chord-scale-theory', 'jazz.blues-12-bar', 'melody.blues-scale']],
  [/^Popular music:/, 'covered', ['pop.rhythm-backbeat-tresillo', 'pop.melody-and-phrasing', 'pop.texture-layers', 'pop.schemas-blues-based', 'pop.schemas-four-chord', 'pop.schemas-classical-and-modal', 'pop.fragile-and-absent-tonic', 'form.song-forms']],
  [/^Mass sonority/, 'covered', ['style.mass-sonority', 'harmony.clusters-and-seconds']],
  [/^Aleatoric/, 'partial', ['style.aleatoric-music'], 'Pre-compositional chance can be done here (the result is an ordinary score); live aleatoric sections can only be described.'],
  [/^Microtonality/, 'partial', ['style.microtonality'], 'Described, but the score model has no microtones, so it cannot be written or played here.'],
  [/^Process music/, 'covered', ['style.minimalism-process-music']],
  [/^Polytonality/, 'covered', ['harmony.polytonality']],
  [/^Nonfunctional tonality/, 'covered', ['harmony.nonfunctional-tonality']],
  [/^Composing an aria/, 'covered', ['form.aria']],
  [/^Post-1900 chords/, 'covered', ['harmony.quartal-chords', 'harmony.clusters-and-seconds', 'harmony.added-note-chords', 'harmony.polytonality']],
  [/^Common-tone diminished seventh/, 'covered', ['harmony.common-tone-chords', 'harmony.diminished-seventh']],
];
for (const [re, status, ids, note] of GROW) {
  const hits = items.filter((i) => re.test(i.label));
  if (hits.length === 0) { console.error(`No matrix topic matches ${re}`); process.exit(1); }
  for (const i of hits) { i.status = status; i.ids = ids; i.note = note ?? ''; }
}

const library = new Set(readdirSync('packages/techniques/library').filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')));
const bad = items.flatMap((i) => i.ids.filter((id) => !library.has(id)).map((id) => `${i.ref} ${i.label}: ${id}`));
if (bad.length) { console.error('Unknown library ids:\n' + bad.join('\n')); process.exit(1); }

const tech = items.filter((i) => i.kind === 'technique');
const count = (s) => tech.filter((i) => i.status === s).length;
const summary = { techniqueTopics: tech.length, covered: count('covered'), partial: count('partial'), gap: count('gap'), parked: count('parked'), fundamental: items.filter((i) => i.kind === 'fundamental').length, fundamentalEngineGap: items.filter((i) => i.status === 'engine-gap').length };
writeFileSync('docs/coverage/curriculum-matrix.json', JSON.stringify({ generated: new Date().toISOString().slice(0, 10), summary, items }, null, 2) + '\n');

const row = (i) => `| ${i.ref} | ${i.label} | ${i.status} | ${i.ids.map((x) => `\`${x}\``).join(', ') || '-'} | ${i.note} |`;
const section = (title, src) => `### ${title}\n\n| Ref | Topic | Status | Library entries | Missing |\n|---|---|---|---|---|\n${items.filter((i) => i.source === src && i.kind === 'technique').map(row).join('\n')}\n`;
const gaps = tech.filter((i) => i.status === 'gap');
const md = `# Curriculum coverage (${new Date().toISOString().slice(0, 10)})

Which topics from public curricula the technique library covers, and what is missing. Curricula are used as **topic lists only**: what is taught, never their text. Generated by \`tools/curriculum-matrix.mjs\`; the data is in \`docs/coverage/curriculum-matrix.json\`.

**Sources:** ${AP}; ${RCM}; ${OMT}; ${UMN}. Their contents lists are kept in docs/coverage/source-toc/. The ABRSM and Trinity syllabuses could not be obtained.

## Summary
- ${summary.techniqueTopics} compositional topics: **${summary.covered} covered**, **${summary.partial} partial**, **${summary.gap} gaps**, ${summary.parked} parked on purpose (jazz, pop, orchestration).
- ${summary.fundamental} notation fundamentals (pitch, scales, intervals, meter, chord symbols): the engine must know these as facts; they are not techniques. ${summary.fundamentalEngineGap} the engine does not model (transposing instruments).

## Gaps (no entry at all)
${gaps.map((i) => `- **${i.label}** (${i.source.split(' ')[0]} ${i.ref})${i.note ? `: ${i.note}` : ''}`).join('\n')}

## Partial (an entry touches it, with something missing)
${tech.filter((i) => i.status === 'partial').map((i) => `- **${i.label}**: ${i.note || 'see entries'} (${i.ids.map((x) => `\`${x}\``).join(', ')})`).join('\n')}

## Detail
${section('AP Music Theory', AP)}
${section('Royal Conservatory advanced theory', RCM)}
${section('Open Music Theory', OMT)}\n${section('Music Composition & Theory (Rubin)', UMN)}\n${section('Found by listening', OWN)}
`;
writeFileSync('docs/CURRICULUM-COVERAGE.md', md);
console.log(JSON.stringify(summary));
