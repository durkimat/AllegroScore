import type { Technique } from './schema';
import e_accompanimentAlbertiBass from '../library/accompaniment.alberti-bass.json';
import e_choralBreathAndPhrasing from '../library/choral.breath-and-phrasing.json';
import e_choralDivisiAndDoubling from '../library/choral.divisi-and-doubling.json';
import e_choralEightPartWriting from '../library/choral.eight-part-writing.json';
import e_choralEnglishProsody from '../library/choral.english-prosody.json';
import e_choralHomophonicChoraleTexture from '../library/choral.homophonic-chorale-texture.json';
import e_choralLatinProsody from '../library/choral.latin-prosody.json';
import e_choralMelisma from '../library/choral.melisma.json';
import e_choralTextPainting from '../library/choral.text-painting.json';
import e_choralVowelsAndHighNotes from '../library/choral.vowels-and-high-notes.json';
import e_choralWordSetting from '../library/choral.word-setting.json';
import e_counterpointCanon from '../library/counterpoint.canon.json';
import e_counterpointFifthSpecies from '../library/counterpoint.fifth-species.json';
import e_counterpointFirstSpecies from '../library/counterpoint.first-species.json';
import e_counterpointFourthSpecies from '../library/counterpoint.fourth-species.json';
import e_counterpointFugalExposition from '../library/counterpoint.fugal-exposition.json';
import e_counterpointFugueAnswerAndCountersubject from '../library/counterpoint.fugue-answer-and-countersubject.json';
import e_counterpointInvertible from '../library/counterpoint.invertible.json';
import e_counterpointSecondSpecies from '../library/counterpoint.second-species.json';
import e_counterpointStretto from '../library/counterpoint.stretto.json';
import e_counterpointThirdSpecies from '../library/counterpoint.third-species.json';
import e_formAntecedentConsequent from '../library/form.antecedent-consequent.json';
import e_formBinaryAndTernary from '../library/form.binary-and-ternary.json';
import e_formClimaxAndDynamics from '../library/form.climax-and-dynamics.json';
import e_formCodaAndEndings from '../library/form.coda-and-endings.json';
import e_formPhraseExtensionAndElision from '../library/form.phrase-extension-and-elision.json';
import e_formSentence from '../library/form.sentence.json';
import e_formTransition from '../library/form.transition.json';
import e_formVariation from '../library/form.variation.json';
import e_harmonyAddedNoteChords from '../library/harmony.added-note-chords.json';
import e_harmonyAugmentedSixth from '../library/harmony.augmented-sixth.json';
import e_harmonyBorrowedChord from '../library/harmony.borrowed-chord.json';
import e_harmonyCadenceAuthentic from '../library/harmony.cadence.authentic.json';
import e_harmonyCadenceDeceptive from '../library/harmony.cadence.deceptive.json';
import e_harmonyCadenceHalf from '../library/harmony.cadence.half.json';
import e_harmonyCadencePlagal from '../library/harmony.cadence.plagal.json';
import e_harmonyCadentialSixFour from '../library/harmony.cadential-six-four.json';
import e_harmonyChromaticMediant from '../library/harmony.chromatic-mediant.json';
import e_harmonyCircleOfFifths from '../library/harmony.circle-of-fifths.json';
import e_harmonyClustersAndSeconds from '../library/harmony.clusters-and-seconds.json';
import e_harmonyDiminishedSeventh from '../library/harmony.diminished-seventh.json';
import e_harmonyDissonanceTreatment from '../library/harmony.dissonance-treatment.json';
import e_harmonyDominantNinthThirteenth from '../library/harmony.dominant-ninth-thirteenth.json';
import e_harmonyFirstInversionChords from '../library/harmony.first-inversion-chords.json';
import e_harmonyHarmoniseChoraleMelody from '../library/harmony.harmonise-chorale-melody.json';
import e_harmonyJazzExtensions from '../library/harmony.jazz-extensions.json';
import e_harmonyModalWriting from '../library/harmony.modal-writing.json';
import e_harmonyModulationToDominant from '../library/harmony.modulation-to-dominant.json';
import e_harmonyModulationToRelative from '../library/harmony.modulation-to-relative.json';
import e_harmonyNeapolitanSixth from '../library/harmony.neapolitan-sixth.json';
import e_harmonyPedalPoint from '../library/harmony.pedal-point.json';
import e_harmonyPicardyThird from '../library/harmony.picardy-third.json';
import e_harmonyPredominantIi6 from '../library/harmony.predominant-ii6.json';
import e_harmonyQuartalChords from '../library/harmony.quartal-chords.json';
import e_harmonySecondaryDominant from '../library/harmony.secondary-dominant.json';
import e_harmonySequentialModulation from '../library/harmony.sequential-modulation.json';
import e_harmonySeventhChords from '../library/harmony.seventh-chords.json';
import e_harmonyTonicProlongation from '../library/harmony.tonic-prolongation.json';
import e_harmonyVoiceExchange from '../library/harmony.voice-exchange.json';
import e_melodyAnticipation from '../library/melody.anticipation.json';
import e_melodyAppoggiatura from '../library/melody.appoggiatura.json';
import e_melodyBassLineInSteps from '../library/melody.bass-line-in-steps.json';
import e_melodyContourAndClimax from '../library/melody.contour-and-climax.json';
import e_melodyEmbellishmentAndDiminution from '../library/melody.embellishment-and-diminution.json';
import e_melodyEscapeToneCambiata from '../library/melody.escape-tone-cambiata.json';
import e_melodyFragmentation from '../library/melody.fragmentation.json';
import e_melodyLeadingToneResolution from '../library/melody.leading-tone-resolution.json';
import e_melodyMotifDevelopment from '../library/melody.motif-development.json';
import e_melodyMotifTransformation from '../library/melody.motif-transformation.json';
import e_melodyNeighbourTones from '../library/melody.neighbour-tones.json';
import e_melodyPassingTones from '../library/melody.passing-tones.json';
import e_melodyPentatonic from '../library/melody.pentatonic.json';
import e_melodySequence from '../library/melody.sequence.json';
import e_melodyStepwiseContour from '../library/melody.stepwise-contour.json';
import e_rhythmAcceleration from '../library/rhythm.acceleration.json';
import e_rhythmAugmentationDiminution from '../library/rhythm.augmentation-diminution.json';
import e_rhythmComplementaryRhythm from '../library/rhythm.complementary-rhythm.json';
import e_rhythmCrossRhythm from '../library/rhythm.cross-rhythm.json';
import e_rhythmDottedRhythms from '../library/rhythm.dotted-rhythms.json';
import e_rhythmHarmonicRhythm from '../library/rhythm.harmonic-rhythm.json';
import e_rhythmHemiola from '../library/rhythm.hemiola.json';
import e_rhythmLayering from '../library/rhythm.layering.json';
import e_rhythmOffbeatEntries from '../library/rhythm.offbeat-entries.json';
import e_rhythmRestsAndSilence from '../library/rhythm.rests-and-silence.json';
import e_rhythmSingleVoiceDecoration from '../library/rhythm.single-voice-decoration.json';
import e_rhythmSyncopation from '../library/rhythm.syncopation.json';
import e_rhythmTiesAndSyncopatedSustain from '../library/rhythm.ties-and-syncopated-sustain.json';
import e_rhythmTriplets from '../library/rhythm.triplets.json';
import e_styleBaroqueConventions from '../library/style.baroque-conventions.json';
import e_styleClassicalConventions from '../library/style.classical-conventions.json';
import e_styleFolkConventions from '../library/style.folk-conventions.json';
import e_styleLullaby from '../library/style.lullaby.json';
import e_styleMarch from '../library/style.march.json';
import e_styleRomanticConventions from '../library/style.romantic-conventions.json';
import e_suspension43 from '../library/suspension.4-3.json';
import e_suspension76 from '../library/suspension.7-6.json';
import e_suspension98 from '../library/suspension.9-8.json';
import e_suspensionChain from '../library/suspension.chain.json';
import e_suspensionRetardation from '../library/suspension.retardation.json';
import e_textureAntiphonalWriting from '../library/texture.antiphonal-writing.json';
import e_textureCallAndResponse from '../library/texture.call-and-response.json';
import e_textureChangeOfTexture from '../library/texture.change-of-texture.json';
import e_textureCountermelody from '../library/texture.countermelody.json';
import e_textureCumulativeEntry from '../library/texture.cumulative-entry.json';
import e_textureDrone from '../library/texture.drone.json';
import e_textureGroundBass from '../library/texture.ground-bass.json';
import e_textureImitation from '../library/texture.imitation.json';
import e_textureOstinato from '../library/texture.ostinato.json';
import e_texturePianoArpeggiatedAccompaniment from '../library/texture.piano-arpeggiated-accompaniment.json';
import e_texturePianoBassPatterns from '../library/texture.piano-bass-patterns.json';
import e_texturePianoIndependentRole from '../library/texture.piano-independent-role.json';
import e_texturePianoTripletAccompaniment from '../library/texture.piano-triplet-accompaniment.json';
import e_textureRhythmicIndependence from '../library/texture.rhythmic-independence.json';
import e_textureUnisonToHarmony from '../library/texture.unison-to-harmony.json';
import e_textureVoiceAndPiano from '../library/texture.voice-and-piano.json';
import e_voiceLeadingAvoidParallelPerfects from '../library/voice-leading.avoid-parallel-perfects.json';
import e_voiceLeadingChromaticLine from '../library/voice-leading.chromatic-line.json';
import e_voiceLeadingCommonTones from '../library/voice-leading.common-tones.json';
import e_voiceLeadingContraryMotion from '../library/voice-leading.contrary-motion.json';
import e_voiceLeadingDeliberateRuleBreaking from '../library/voice-leading.deliberate-rule-breaking.json';
import e_voiceLeadingDoublingAndUnison from '../library/voice-leading.doubling-and-unison.json';
import e_voiceLeadingHiddenPerfects from '../library/voice-leading.hidden-perfects.json';
import e_voiceLeadingSpacingAndRange from '../library/voice-leading.spacing-and-range.json';

/** The technique library. Every entry is a draft until a qualified person has reviewed it (see library/README.md). Generated by tools/update-library-index.mjs. */
export const LIBRARY: Technique[] = [
  e_accompanimentAlbertiBass,
  e_choralBreathAndPhrasing,
  e_choralDivisiAndDoubling,
  e_choralEightPartWriting,
  e_choralEnglishProsody,
  e_choralHomophonicChoraleTexture,
  e_choralLatinProsody,
  e_choralMelisma,
  e_choralTextPainting,
  e_choralVowelsAndHighNotes,
  e_choralWordSetting,
  e_counterpointCanon,
  e_counterpointFifthSpecies,
  e_counterpointFirstSpecies,
  e_counterpointFourthSpecies,
  e_counterpointFugalExposition,
  e_counterpointFugueAnswerAndCountersubject,
  e_counterpointInvertible,
  e_counterpointSecondSpecies,
  e_counterpointStretto,
  e_counterpointThirdSpecies,
  e_formAntecedentConsequent,
  e_formBinaryAndTernary,
  e_formClimaxAndDynamics,
  e_formCodaAndEndings,
  e_formPhraseExtensionAndElision,
  e_formSentence,
  e_formTransition,
  e_formVariation,
  e_harmonyAddedNoteChords,
  e_harmonyAugmentedSixth,
  e_harmonyBorrowedChord,
  e_harmonyCadenceAuthentic,
  e_harmonyCadenceDeceptive,
  e_harmonyCadenceHalf,
  e_harmonyCadencePlagal,
  e_harmonyCadentialSixFour,
  e_harmonyChromaticMediant,
  e_harmonyCircleOfFifths,
  e_harmonyClustersAndSeconds,
  e_harmonyDiminishedSeventh,
  e_harmonyDissonanceTreatment,
  e_harmonyDominantNinthThirteenth,
  e_harmonyFirstInversionChords,
  e_harmonyHarmoniseChoraleMelody,
  e_harmonyJazzExtensions,
  e_harmonyModalWriting,
  e_harmonyModulationToDominant,
  e_harmonyModulationToRelative,
  e_harmonyNeapolitanSixth,
  e_harmonyPedalPoint,
  e_harmonyPicardyThird,
  e_harmonyPredominantIi6,
  e_harmonyQuartalChords,
  e_harmonySecondaryDominant,
  e_harmonySequentialModulation,
  e_harmonySeventhChords,
  e_harmonyTonicProlongation,
  e_harmonyVoiceExchange,
  e_melodyAnticipation,
  e_melodyAppoggiatura,
  e_melodyBassLineInSteps,
  e_melodyContourAndClimax,
  e_melodyEmbellishmentAndDiminution,
  e_melodyEscapeToneCambiata,
  e_melodyFragmentation,
  e_melodyLeadingToneResolution,
  e_melodyMotifDevelopment,
  e_melodyMotifTransformation,
  e_melodyNeighbourTones,
  e_melodyPassingTones,
  e_melodyPentatonic,
  e_melodySequence,
  e_melodyStepwiseContour,
  e_rhythmAcceleration,
  e_rhythmAugmentationDiminution,
  e_rhythmComplementaryRhythm,
  e_rhythmCrossRhythm,
  e_rhythmDottedRhythms,
  e_rhythmHarmonicRhythm,
  e_rhythmHemiola,
  e_rhythmLayering,
  e_rhythmOffbeatEntries,
  e_rhythmRestsAndSilence,
  e_rhythmSingleVoiceDecoration,
  e_rhythmSyncopation,
  e_rhythmTiesAndSyncopatedSustain,
  e_rhythmTriplets,
  e_styleBaroqueConventions,
  e_styleClassicalConventions,
  e_styleFolkConventions,
  e_styleLullaby,
  e_styleMarch,
  e_styleRomanticConventions,
  e_suspension43,
  e_suspension76,
  e_suspension98,
  e_suspensionChain,
  e_suspensionRetardation,
  e_textureAntiphonalWriting,
  e_textureCallAndResponse,
  e_textureChangeOfTexture,
  e_textureCountermelody,
  e_textureCumulativeEntry,
  e_textureDrone,
  e_textureGroundBass,
  e_textureImitation,
  e_textureOstinato,
  e_texturePianoArpeggiatedAccompaniment,
  e_texturePianoBassPatterns,
  e_texturePianoIndependentRole,
  e_texturePianoTripletAccompaniment,
  e_textureRhythmicIndependence,
  e_textureUnisonToHarmony,
  e_textureVoiceAndPiano,
  e_voiceLeadingAvoidParallelPerfects,
  e_voiceLeadingChromaticLine,
  e_voiceLeadingCommonTones,
  e_voiceLeadingContraryMotion,
  e_voiceLeadingDeliberateRuleBreaking,
  e_voiceLeadingDoublingAndUnison,
  e_voiceLeadingHiddenPerfects,
  e_voiceLeadingSpacingAndRange,
] as unknown as Technique[];
