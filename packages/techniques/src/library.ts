import type { Technique } from './schema';
import e_accompanimentAlbertiBass from '../library/accompaniment.alberti-bass.json';
import e_choralBreathAndPhrasing from '../library/choral.breath-and-phrasing.json';
import e_choralChoraleEnsembleSpacing from '../library/choral.chorale-ensemble-spacing.json';
import e_choralChorusMelody from '../library/choral.chorus-melody.json';
import e_choralChorusRangeAndSize from '../library/choral.chorus-range-and-size.json';
import e_choralChorusWritingMethods from '../library/choral.chorus-writing-methods.json';
import e_choralDivisiAndDoubling from '../library/choral.divisi-and-doubling.json';
import e_choralEightPartWriting from '../library/choral.eight-part-writing.json';
import e_choralEnglishProsody from '../library/choral.english-prosody.json';
import e_choralHomophonicChoraleTexture from '../library/choral.homophonic-chorale-texture.json';
import e_choralInstrumentalToChoir from '../library/choral.instrumental-to-choir.json';
import e_choralLatinProsody from '../library/choral.latin-prosody.json';
import e_choralLyricAndDramaticVoices from '../library/choral.lyric-and-dramatic-voices.json';
import e_choralMelisma from '../library/choral.melisma.json';
import e_choralMixedChorusHarmonicDivisi from '../library/choral.mixed-chorus-harmonic-divisi.json';
import e_choralMixedChorusUnisonAndOctaves from '../library/choral.mixed-chorus-unison-and-octaves.json';
import e_choralPopToChoir from '../library/choral.pop-to-choir.json';
import e_choralRegisterAndColour from '../library/choral.register-and-colour.json';
import e_choralSoloVoiceEnsembles from '../library/choral.solo-voice-ensembles.json';
import e_choralSoloistRangeAndRegister from '../library/choral.soloist-range-and-register.json';
import e_choralTextPainting from '../library/choral.text-painting.json';
import e_choralVocalAgility from '../library/choral.vocal-agility.json';
import e_choralVocalMelodyWriting from '../library/choral.vocal-melody-writing.json';
import e_choralVocalise from '../library/choral.vocalise.json';
import e_choralVoiceTypesAndTerms from '../library/choral.voice-types-and-terms.json';
import e_choralVowelChoiceForSoloVoice from '../library/choral.vowel-choice-for-solo-voice.json';
import e_choralVowelsAndHighNotes from '../library/choral.vowels-and-high-notes.json';
import e_choralWomenAndMenChorus from '../library/choral.women-and-men-chorus.json';
import e_choralWordSetting from '../library/choral.word-setting.json';
import e_choralWritingForTheSingers from '../library/choral.writing-for-the-singers.json';
import e_counterpointCanon from '../library/counterpoint.canon.json';
import e_counterpointFifthSpecies from '../library/counterpoint.fifth-species.json';
import e_counterpointFirstSpecies from '../library/counterpoint.first-species.json';
import e_counterpointFourthSpecies from '../library/counterpoint.fourth-species.json';
import e_counterpointFugalExposition from '../library/counterpoint.fugal-exposition.json';
import e_counterpointFugueAnswerAndCountersubject from '../library/counterpoint.fugue-answer-and-countersubject.json';
import e_counterpointFugueBeyondExposition from '../library/counterpoint.fugue-beyond-exposition.json';
import e_counterpointInvention from '../library/counterpoint.invention.json';
import e_counterpointInvertible from '../library/counterpoint.invertible.json';
import e_counterpointSecondSpecies from '../library/counterpoint.second-species.json';
import e_counterpointStretto from '../library/counterpoint.stretto.json';
import e_counterpointThirdSpecies from '../library/counterpoint.third-species.json';
import e_formAntecedentConsequent from '../library/form.antecedent-consequent.json';
import e_formAria from '../library/form.aria.json';
import e_formBinaryAndTernary from '../library/form.binary-and-ternary.json';
import e_formClimaxAndDynamics from '../library/form.climax-and-dynamics.json';
import e_formCodaAndEndings from '../library/form.coda-and-endings.json';
import e_formCompoundTernary from '../library/form.compound-ternary.json';
import e_formIntroductionRetransition from '../library/form.introduction-retransition.json';
import e_formPhraseContraction from '../library/form.phrase-contraction.json';
import e_formPhraseExtensionAndElision from '../library/form.phrase-extension-and-elision.json';
import e_formPhraseHybrids from '../library/form.phrase-hybrids.json';
import e_formRondo from '../library/form.rondo.json';
import e_formSentence from '../library/form.sentence.json';
import e_formSonata from '../library/form.sonata.json';
import e_formSongForms from '../library/form.song-forms.json';
import e_formTransition from '../library/form.transition.json';
import e_formVariation from '../library/form.variation.json';
import e_galantCadences from '../library/galant.cadences.json';
import e_galantDoReMi from '../library/galant.do-re-mi.json';
import e_galantFenaroli from '../library/galant.fenaroli.json';
import e_galantFonte from '../library/galant.fonte.json';
import e_galantJupiter from '../library/galant.jupiter.json';
import e_galantMeyer from '../library/galant.meyer.json';
import e_galantModulatingPrinner from '../library/galant.modulating-prinner.json';
import e_galantMonte from '../library/galant.monte.json';
import e_galantPastorella from '../library/galant.pastorella.json';
import e_galantPonte from '../library/galant.ponte.json';
import e_galantPrinner from '../library/galant.prinner.json';
import e_galantQuiescenza from '../library/galant.quiescenza.json';
import e_galantRomanesca from '../library/galant.romanesca.json';
import e_galantSolFaMi from '../library/galant.sol-fa-mi.json';
import e_harmonyAddedNoteChords from '../library/harmony.added-note-chords.json';
import e_harmonyAlteredDominant from '../library/harmony.altered-dominant.json';
import e_harmonyAugmentedSixth from '../library/harmony.augmented-sixth.json';
import e_harmonyBorrowedChord from '../library/harmony.borrowed-chord.json';
import e_harmonyCadenceAuthentic from '../library/harmony.cadence.authentic.json';
import e_harmonyCadenceDeceptive from '../library/harmony.cadence.deceptive.json';
import e_harmonyCadenceHalf from '../library/harmony.cadence.half.json';
import e_harmonyCadencePlagal from '../library/harmony.cadence.plagal.json';
import e_harmonyCadentialSixFour from '../library/harmony.cadential-six-four.json';
import e_harmonyChromaticMediant from '../library/harmony.chromatic-mediant.json';
import e_harmonyChromaticModulation from '../library/harmony.chromatic-modulation.json';
import e_harmonyChromaticSequences from '../library/harmony.chromatic-sequences.json';
import e_harmonyCircleOfFifths from '../library/harmony.circle-of-fifths.json';
import e_harmonyClustersAndSeconds from '../library/harmony.clusters-and-seconds.json';
import e_harmonyCommonToneChords from '../library/harmony.common-tone-chords.json';
import e_harmonyDiatonicMediants from '../library/harmony.diatonic-mediants.json';
import e_harmonyDiminishedSeventh from '../library/harmony.diminished-seventh.json';
import e_harmonyDissonanceTreatment from '../library/harmony.dissonance-treatment.json';
import e_harmonyDominantNinthThirteenth from '../library/harmony.dominant-ninth-thirteenth.json';
import e_harmonyEqualDivisionsOfTheOctave from '../library/harmony.equal-divisions-of-the-octave.json';
import e_harmonyFiguredBass from '../library/harmony.figured-bass.json';
import e_harmonyFirstInversionChords from '../library/harmony.first-inversion-chords.json';
import e_harmonyHarmonicElision from '../library/harmony.harmonic-elision.json';
import e_harmonyHarmoniseChoraleMelody from '../library/harmony.harmonise-chorale-melody.json';
import e_harmonyJazzExtensions from '../library/harmony.jazz-extensions.json';
import e_harmonyMediantIiiChord from '../library/harmony.mediant-iii-chord.json';
import e_harmonyMelodicMinorChords from '../library/harmony.melodic-minor-chords.json';
import e_harmonyModalWriting from '../library/harmony.modal-writing.json';
import e_harmonyModeDorian from '../library/harmony.mode-dorian.json';
import e_harmonyModeLydian from '../library/harmony.mode-lydian.json';
import e_harmonyModeMixolydian from '../library/harmony.mode-mixolydian.json';
import e_harmonyModePhrygian from '../library/harmony.mode-phrygian.json';
import e_harmonyModulationToDominant from '../library/harmony.modulation-to-dominant.json';
import e_harmonyModulationToRelative from '../library/harmony.modulation-to-relative.json';
import e_harmonyNeapolitanSixth from '../library/harmony.neapolitan-sixth.json';
import e_harmonyNeoRiemannian from '../library/harmony.neo-riemannian.json';
import e_harmonyNonfunctionalTonality from '../library/harmony.nonfunctional-tonality.json';
import e_harmonyOmnibus from '../library/harmony.omnibus.json';
import e_harmonyPandiatonicism from '../library/harmony.pandiatonicism.json';
import e_harmonyPedalPoint from '../library/harmony.pedal-point.json';
import e_harmonyPicardyThird from '../library/harmony.picardy-third.json';
import e_harmonyPitchClassSets from '../library/harmony.pitch-class-sets.json';
import e_harmonyPivotChordModulation from '../library/harmony.pivot-chord-modulation.json';
import e_harmonyPolytonality from '../library/harmony.polytonality.json';
import e_harmonyPredominantIi6 from '../library/harmony.predominant-ii6.json';
import e_harmonyQuartalChords from '../library/harmony.quartal-chords.json';
import e_harmonyRuleOfTheOctave from '../library/harmony.rule-of-the-octave.json';
import e_harmonySecondaryDominant from '../library/harmony.secondary-dominant.json';
import e_harmonySequence56 from '../library/harmony.sequence-5-6.json';
import e_harmonySequenceAscendingFifths from '../library/harmony.sequence-ascending-fifths.json';
import e_harmonySequenceParallel63 from '../library/harmony.sequence-parallel-63.json';
import e_harmonySequentialModulation from '../library/harmony.sequential-modulation.json';
import e_harmonySeventhChords from '../library/harmony.seventh-chords.json';
import e_harmonySixFourChords from '../library/harmony.six-four-chords.json';
import e_harmonySixInTheBass from '../library/harmony.six-in-the-bass.json';
import e_harmonyTonicProlongation from '../library/harmony.tonic-prolongation.json';
import e_harmonyVoiceExchange from '../library/harmony.voice-exchange.json';
import e_jazzBlues12Bar from '../library/jazz.blues-12-bar.json';
import e_jazzChordScaleTheory from '../library/jazz.chord-scale-theory.json';
import e_jazzChordSymbolsAndExtensions from '../library/jazz.chord-symbols-and-extensions.json';
import e_jazzIiVI from '../library/jazz.ii-v-i.json';
import e_jazzSubstitutions from '../library/jazz.substitutions.json';
import e_jazzSwingRhythm from '../library/jazz.swing-rhythm.json';
import e_jazzTurnarounds from '../library/jazz.turnarounds.json';
import e_jazzVoicings from '../library/jazz.voicings.json';
import e_melodyAnticipation from '../library/melody.anticipation.json';
import e_melodyAppoggiatura from '../library/melody.appoggiatura.json';
import e_melodyBassLineInSteps from '../library/melody.bass-line-in-steps.json';
import e_melodyBluesScale from '../library/melody.blues-scale.json';
import e_melodyContourAndClimax from '../library/melody.contour-and-climax.json';
import e_melodyEmbellishmentAndDiminution from '../library/melody.embellishment-and-diminution.json';
import e_melodyEscapeToneCambiata from '../library/melody.escape-tone-cambiata.json';
import e_melodyFragmentation from '../library/melody.fragmentation.json';
import e_melodyHexatonicAndAcoustic from '../library/melody.hexatonic-and-acoustic.json';
import e_melodyLeadingToneResolution from '../library/melody.leading-tone-resolution.json';
import e_melodyMotifDevelopment from '../library/melody.motif-development.json';
import e_melodyMotifTransformation from '../library/melody.motif-transformation.json';
import e_melodyNeighbourTones from '../library/melody.neighbour-tones.json';
import e_melodyOctatonic from '../library/melody.octatonic.json';
import e_melodyPassingTones from '../library/melody.passing-tones.json';
import e_melodyPentatonic from '../library/melody.pentatonic.json';
import e_melodySequence from '../library/melody.sequence.json';
import e_melodyStepwiseContour from '../library/melody.stepwise-contour.json';
import e_melodySyntheticScales from '../library/melody.synthetic-scales.json';
import e_melodyWholeTone from '../library/melody.whole-tone.json';
import e_orchestrationAccompanimentAndTheWords from '../library/orchestration.accompaniment-and-the-words.json';
import e_orchestrationAccompanyingAChorus from '../library/orchestration.accompanying-a-chorus.json';
import e_orchestrationAccompanyingASoloVoice from '../library/orchestration.accompanying-a-solo-voice.json';
import e_orchestrationAccompanyingRecitative from '../library/orchestration.accompanying-recitative.json';
import e_orchestrationAlternatingChordColours from '../library/orchestration.alternating-chord-colours.json';
import e_orchestrationArtificialEffects from '../library/orchestration.artificial-effects.json';
import e_orchestrationBlendingGroups from '../library/orchestration.blending-groups.json';
import e_orchestrationBrassHarmonyFourPart from '../library/orchestration.brass-harmony-four-part.json';
import e_orchestrationBrassHarmonyLargerChords from '../library/orchestration.brass-harmony-larger-chords.json';
import e_orchestrationBrassInstruments from '../library/orchestration.brass-instruments.json';
import e_orchestrationBrassTechniqueAndBalance from '../library/orchestration.brass-technique-and-balance.json';
import e_orchestrationChordSpacing from '../library/orchestration.chord-spacing.json';
import e_orchestrationCrescendoByAddingTimbres from '../library/orchestration.crescendo-by-adding-timbres.json';
import e_orchestrationDivergingAndConvergingProgressions from '../library/orchestration.diverging-and-converging-progressions.json';
import e_orchestrationDoublingVoicesWithInstruments from '../library/orchestration.doubling-voices-with-instruments.json';
import e_orchestrationEchoAndImitation from '../library/orchestration.echo-and-imitation.json';
import e_orchestrationEconomyOfColour from '../library/orchestration.economy-of-colour.json';
import e_orchestrationEmphasisingNotesAndChords from '../library/orchestration.emphasising-notes-and-chords.json';
import e_orchestrationFirstPrinciples from '../library/orchestration.first-principles.json';
import e_orchestrationGroupBalanceAndResonance from '../library/orchestration.group-balance-and-resonance.json';
import e_orchestrationHarmonicBasisAndTimbre from '../library/orchestration.harmonic-basis-and-timbre.json';
import e_orchestrationHarp from '../library/orchestration.harp.json';
import e_orchestrationLimitsOfOrchestralRange from '../library/orchestration.limits-of-orchestral-range.json';
import e_orchestrationLongCrescendoAndDiminuendo from '../library/orchestration.long-crescendo-and-diminuendo.json';
import e_orchestrationMelodyAndHarmonyColours from '../library/orchestration.melody-and-harmony-colours.json';
import e_orchestrationMelodyInStrings from '../library/orchestration.melody-in-strings.json';
import e_orchestrationMelodyInTheBrass from '../library/orchestration.melody-in-the-brass.json';
import e_orchestrationMelodyStandsOut from '../library/orchestration.melody-stands-out.json';
import e_orchestrationMutingWindsAndBrass from '../library/orchestration.muting-winds-and-brass.json';
import e_orchestrationOctaveDoublingOfHarmony from '../library/orchestration.octave-doubling-of-harmony.json';
import e_orchestrationParallelThirdsAndSixths from '../library/orchestration.parallel-thirds-and-sixths.json';
import e_orchestrationPassingAPhraseBetweenInstruments from '../library/orchestration.passing-a-phrase-between-instruments.json';
import e_orchestrationPercussionWithRhythmAndColour from '../library/orchestration.percussion-with-rhythm-and-colour.json';
import e_orchestrationPizzicato from '../library/orchestration.pizzicato.json';
import e_orchestrationScoringTheSameIdeaDifferently from '../library/orchestration.scoring-the-same-idea-differently.json';
import e_orchestrationSforzandoPianoChords from '../library/orchestration.sforzando-piano-chords.json';
import e_orchestrationSimpleVersusCompoundTimbres from '../library/orchestration.simple-versus-compound-timbres.json';
import e_orchestrationSoloStrings from '../library/orchestration.solo-strings.json';
import e_orchestrationSoloVoiceWithChorus from '../library/orchestration.solo-voice-with-chorus.json';
import e_orchestrationSpecialWoodwinds from '../library/orchestration.special-woodwinds.json';
import e_orchestrationStageAndWingInstruments from '../library/orchestration.stage-and-wing-instruments.json';
import e_orchestrationStringChordsShort from '../library/orchestration.string-chords-short.json';
import e_orchestrationStringChordsSustained from '../library/orchestration.string-chords-sustained.json';
import e_orchestrationStringDivisi from '../library/orchestration.string-divisi.json';
import e_orchestrationStringOctaveDoubling from '../library/orchestration.string-octave-doubling.json';
import e_orchestrationStringRangeAndAgility from '../library/orchestration.string-range-and-agility.json';
import e_orchestrationStringSectionBalance from '../library/orchestration.string-section-balance.json';
import e_orchestrationStringSpecialColours from '../library/orchestration.string-special-colours.json';
import e_orchestrationStringUnisonCombinations from '../library/orchestration.string-unison-combinations.json';
import e_orchestrationStringsBrassAndAllThreeGroups from '../library/orchestration.strings-brass-and-all-three-groups.json';
import e_orchestrationStringsWindBrassHarmony from '../library/orchestration.strings-wind-brass-harmony.json';
import e_orchestrationStringsWithWinds from '../library/orchestration.strings-with-winds.json';
import e_orchestrationTimpani from '../library/orchestration.timpani.json';
import e_orchestrationTunedPercussionAndKeyboards from '../library/orchestration.tuned-percussion-and-keyboards.json';
import e_orchestrationTutti from '../library/orchestration.tutti.json';
import e_orchestrationUnpitchedPercussion from '../library/orchestration.unpitched-percussion.json';
import e_orchestrationWindAndBrassHarmony from '../library/orchestration.wind-and-brass-harmony.json';
import e_orchestrationWindTuttiAndPizzicatoTutti from '../library/orchestration.wind-tutti-and-pizzicato-tutti.json';
import e_orchestrationWindsWithBrass from '../library/orchestration.winds-with-brass.json';
import e_orchestrationWoodwindCharacter from '../library/orchestration.woodwind-character.json';
import e_orchestrationWoodwindFamiliesAndRegisters from '../library/orchestration.woodwind-families-and-registers.json';
import e_orchestrationWoodwindHarmonyLayouts from '../library/orchestration.woodwind-harmony-layouts.json';
import e_orchestrationWoodwindHarmonyPrinciples from '../library/orchestration.woodwind-harmony-principles.json';
import e_orchestrationWoodwindHarmonySeveralParts from '../library/orchestration.woodwind-harmony-several-parts.json';
import e_orchestrationWoodwindOctaveDoubling from '../library/orchestration.woodwind-octave-doubling.json';
import e_orchestrationWoodwindTechnique from '../library/orchestration.woodwind-technique.json';
import e_orchestrationWoodwindUnisonCombinations from '../library/orchestration.woodwind-unison-combinations.json';
import e_playabilityBassoon from '../library/playability.bassoon.json';
import e_playabilityBrassGeneral from '../library/playability.brass-general.json';
import e_playabilityClarinet from '../library/playability.clarinet.json';
import e_playabilityFlute from '../library/playability.flute.json';
import e_playabilityHorn from '../library/playability.horn.json';
import e_playabilityOboe from '../library/playability.oboe.json';
import e_playabilityPercussion from '../library/playability.percussion.json';
import e_playabilitySaxophone from '../library/playability.saxophone.json';
import e_playabilityStringDoubleStops from '../library/playability.string-double-stops.json';
import e_playabilityStringShiftsAndPositions from '../library/playability.string-shifts-and-positions.json';
import e_playabilityStringTripleAndQuadrupleStops from '../library/playability.string-triple-and-quadruple-stops.json';
import e_playabilityTimpani from '../library/playability.timpani.json';
import e_playabilityTromboneAndTuba from '../library/playability.trombone-and-tuba.json';
import e_playabilityTrumpet from '../library/playability.trumpet.json';
import e_playabilityWindBreathing from '../library/playability.wind-breathing.json';
import e_playabilityWoodwindFingeringAndTone from '../library/playability.woodwind-fingering-and-tone.json';
import e_popFragileAndAbsentTonic from '../library/pop.fragile-and-absent-tonic.json';
import e_popMelodyAndPhrasing from '../library/pop.melody-and-phrasing.json';
import e_popRhythmBackbeatTresillo from '../library/pop.rhythm-backbeat-tresillo.json';
import e_popSchemasBluesBased from '../library/pop.schemas-blues-based.json';
import e_popSchemasClassicalAndModal from '../library/pop.schemas-classical-and-modal.json';
import e_popSchemasFourChord from '../library/pop.schemas-four-chord.json';
import e_popTextureLayers from '../library/pop.texture-layers.json';
import e_rhythmAcceleration from '../library/rhythm.acceleration.json';
import e_rhythmAmetricMusic from '../library/rhythm.ametric-music.json';
import e_rhythmAsymmetricMeter from '../library/rhythm.asymmetric-meter.json';
import e_rhythmAugmentationDiminution from '../library/rhythm.augmentation-diminution.json';
import e_rhythmChangingMeter from '../library/rhythm.changing-meter.json';
import e_rhythmComplementaryRhythm from '../library/rhythm.complementary-rhythm.json';
import e_rhythmCompoundTime from '../library/rhythm.compound-time.json';
import e_rhythmCrossRhythm from '../library/rhythm.cross-rhythm.json';
import e_rhythmDottedRhythms from '../library/rhythm.dotted-rhythms.json';
import e_rhythmHarmonicRhythm from '../library/rhythm.harmonic-rhythm.json';
import e_rhythmHemiola from '../library/rhythm.hemiola.json';
import e_rhythmLayering from '../library/rhythm.layering.json';
import e_rhythmOffbeatEntries from '../library/rhythm.offbeat-entries.json';
import e_rhythmPolymeter from '../library/rhythm.polymeter.json';
import e_rhythmRestsAndSilence from '../library/rhythm.rests-and-silence.json';
import e_rhythmSingleVoiceDecoration from '../library/rhythm.single-voice-decoration.json';
import e_rhythmSyncopation from '../library/rhythm.syncopation.json';
import e_rhythmTempoAndRubato from '../library/rhythm.tempo-and-rubato.json';
import e_rhythmTiesAndSyncopatedSustain from '../library/rhythm.ties-and-syncopated-sustain.json';
import e_rhythmTriplets from '../library/rhythm.triplets.json';
import e_styleAleatoricMusic from '../library/style.aleatoric-music.json';
import e_styleBaroqueConventions from '../library/style.baroque-conventions.json';
import e_styleClassicalConventions from '../library/style.classical-conventions.json';
import e_styleDanceTypes from '../library/style.dance-types.json';
import e_styleFolkConventions from '../library/style.folk-conventions.json';
import e_styleLullaby from '../library/style.lullaby.json';
import e_styleMarch from '../library/style.march.json';
import e_styleMassSonority from '../library/style.mass-sonority.json';
import e_styleMicrotonality from '../library/style.microtonality.json';
import e_styleMinimalismProcessMusic from '../library/style.minimalism-process-music.json';
import e_styleRenaissancePolyphony from '../library/style.renaissance-polyphony.json';
import e_styleRomanticConventions from '../library/style.romantic-conventions.json';
import e_styleTwelveTone from '../library/style.twelve-tone.json';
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
import e_textureHarpsichordWriting from '../library/texture.harpsichord-writing.json';
import e_textureKeyboardLowSpacing from '../library/texture.keyboard-low-spacing.json';
import e_textureOrganWriting from '../library/texture.organ-writing.json';
import e_texturePianoIntroductionAndInterlude from '../library/texture.piano-introduction-and-interlude.json';
import e_texturePianoPedalling from '../library/texture.piano-pedalling.json';
import e_texturePopKeyboardRole from '../library/texture.pop-keyboard-role.json';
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
import e_voiceLeadingSeventhChordInversions from '../library/voice-leading.seventh-chord-inversions.json';
import e_voiceLeadingSpacingAndRange from '../library/voice-leading.spacing-and-range.json';

/** The technique library. Every entry is a draft until a qualified person has reviewed it (see library/README.md). Generated by tools/update-library-index.mjs. */
export const LIBRARY: Technique[] = [
  e_accompanimentAlbertiBass,
  e_choralBreathAndPhrasing,
  e_choralChoraleEnsembleSpacing,
  e_choralChorusMelody,
  e_choralChorusRangeAndSize,
  e_choralChorusWritingMethods,
  e_choralDivisiAndDoubling,
  e_choralEightPartWriting,
  e_choralEnglishProsody,
  e_choralHomophonicChoraleTexture,
  e_choralInstrumentalToChoir,
  e_choralLatinProsody,
  e_choralLyricAndDramaticVoices,
  e_choralMelisma,
  e_choralMixedChorusHarmonicDivisi,
  e_choralMixedChorusUnisonAndOctaves,
  e_choralPopToChoir,
  e_choralRegisterAndColour,
  e_choralSoloVoiceEnsembles,
  e_choralSoloistRangeAndRegister,
  e_choralTextPainting,
  e_choralVocalAgility,
  e_choralVocalMelodyWriting,
  e_choralVocalise,
  e_choralVoiceTypesAndTerms,
  e_choralVowelChoiceForSoloVoice,
  e_choralVowelsAndHighNotes,
  e_choralWomenAndMenChorus,
  e_choralWordSetting,
  e_choralWritingForTheSingers,
  e_counterpointCanon,
  e_counterpointFifthSpecies,
  e_counterpointFirstSpecies,
  e_counterpointFourthSpecies,
  e_counterpointFugalExposition,
  e_counterpointFugueAnswerAndCountersubject,
  e_counterpointFugueBeyondExposition,
  e_counterpointInvention,
  e_counterpointInvertible,
  e_counterpointSecondSpecies,
  e_counterpointStretto,
  e_counterpointThirdSpecies,
  e_formAntecedentConsequent,
  e_formAria,
  e_formBinaryAndTernary,
  e_formClimaxAndDynamics,
  e_formCodaAndEndings,
  e_formCompoundTernary,
  e_formIntroductionRetransition,
  e_formPhraseContraction,
  e_formPhraseExtensionAndElision,
  e_formPhraseHybrids,
  e_formRondo,
  e_formSentence,
  e_formSonata,
  e_formSongForms,
  e_formTransition,
  e_formVariation,
  e_galantCadences,
  e_galantDoReMi,
  e_galantFenaroli,
  e_galantFonte,
  e_galantJupiter,
  e_galantMeyer,
  e_galantModulatingPrinner,
  e_galantMonte,
  e_galantPastorella,
  e_galantPonte,
  e_galantPrinner,
  e_galantQuiescenza,
  e_galantRomanesca,
  e_galantSolFaMi,
  e_harmonyAddedNoteChords,
  e_harmonyAlteredDominant,
  e_harmonyAugmentedSixth,
  e_harmonyBorrowedChord,
  e_harmonyCadenceAuthentic,
  e_harmonyCadenceDeceptive,
  e_harmonyCadenceHalf,
  e_harmonyCadencePlagal,
  e_harmonyCadentialSixFour,
  e_harmonyChromaticMediant,
  e_harmonyChromaticModulation,
  e_harmonyChromaticSequences,
  e_harmonyCircleOfFifths,
  e_harmonyClustersAndSeconds,
  e_harmonyCommonToneChords,
  e_harmonyDiatonicMediants,
  e_harmonyDiminishedSeventh,
  e_harmonyDissonanceTreatment,
  e_harmonyDominantNinthThirteenth,
  e_harmonyEqualDivisionsOfTheOctave,
  e_harmonyFiguredBass,
  e_harmonyFirstInversionChords,
  e_harmonyHarmonicElision,
  e_harmonyHarmoniseChoraleMelody,
  e_harmonyJazzExtensions,
  e_harmonyMediantIiiChord,
  e_harmonyMelodicMinorChords,
  e_harmonyModalWriting,
  e_harmonyModeDorian,
  e_harmonyModeLydian,
  e_harmonyModeMixolydian,
  e_harmonyModePhrygian,
  e_harmonyModulationToDominant,
  e_harmonyModulationToRelative,
  e_harmonyNeapolitanSixth,
  e_harmonyNeoRiemannian,
  e_harmonyNonfunctionalTonality,
  e_harmonyOmnibus,
  e_harmonyPandiatonicism,
  e_harmonyPedalPoint,
  e_harmonyPicardyThird,
  e_harmonyPitchClassSets,
  e_harmonyPivotChordModulation,
  e_harmonyPolytonality,
  e_harmonyPredominantIi6,
  e_harmonyQuartalChords,
  e_harmonyRuleOfTheOctave,
  e_harmonySecondaryDominant,
  e_harmonySequence56,
  e_harmonySequenceAscendingFifths,
  e_harmonySequenceParallel63,
  e_harmonySequentialModulation,
  e_harmonySeventhChords,
  e_harmonySixFourChords,
  e_harmonySixInTheBass,
  e_harmonyTonicProlongation,
  e_harmonyVoiceExchange,
  e_jazzBlues12Bar,
  e_jazzChordScaleTheory,
  e_jazzChordSymbolsAndExtensions,
  e_jazzIiVI,
  e_jazzSubstitutions,
  e_jazzSwingRhythm,
  e_jazzTurnarounds,
  e_jazzVoicings,
  e_melodyAnticipation,
  e_melodyAppoggiatura,
  e_melodyBassLineInSteps,
  e_melodyBluesScale,
  e_melodyContourAndClimax,
  e_melodyEmbellishmentAndDiminution,
  e_melodyEscapeToneCambiata,
  e_melodyFragmentation,
  e_melodyHexatonicAndAcoustic,
  e_melodyLeadingToneResolution,
  e_melodyMotifDevelopment,
  e_melodyMotifTransformation,
  e_melodyNeighbourTones,
  e_melodyOctatonic,
  e_melodyPassingTones,
  e_melodyPentatonic,
  e_melodySequence,
  e_melodyStepwiseContour,
  e_melodySyntheticScales,
  e_melodyWholeTone,
  e_orchestrationAccompanimentAndTheWords,
  e_orchestrationAccompanyingAChorus,
  e_orchestrationAccompanyingASoloVoice,
  e_orchestrationAccompanyingRecitative,
  e_orchestrationAlternatingChordColours,
  e_orchestrationArtificialEffects,
  e_orchestrationBlendingGroups,
  e_orchestrationBrassHarmonyFourPart,
  e_orchestrationBrassHarmonyLargerChords,
  e_orchestrationBrassInstruments,
  e_orchestrationBrassTechniqueAndBalance,
  e_orchestrationChordSpacing,
  e_orchestrationCrescendoByAddingTimbres,
  e_orchestrationDivergingAndConvergingProgressions,
  e_orchestrationDoublingVoicesWithInstruments,
  e_orchestrationEchoAndImitation,
  e_orchestrationEconomyOfColour,
  e_orchestrationEmphasisingNotesAndChords,
  e_orchestrationFirstPrinciples,
  e_orchestrationGroupBalanceAndResonance,
  e_orchestrationHarmonicBasisAndTimbre,
  e_orchestrationHarp,
  e_orchestrationLimitsOfOrchestralRange,
  e_orchestrationLongCrescendoAndDiminuendo,
  e_orchestrationMelodyAndHarmonyColours,
  e_orchestrationMelodyInStrings,
  e_orchestrationMelodyInTheBrass,
  e_orchestrationMelodyStandsOut,
  e_orchestrationMutingWindsAndBrass,
  e_orchestrationOctaveDoublingOfHarmony,
  e_orchestrationParallelThirdsAndSixths,
  e_orchestrationPassingAPhraseBetweenInstruments,
  e_orchestrationPercussionWithRhythmAndColour,
  e_orchestrationPizzicato,
  e_orchestrationScoringTheSameIdeaDifferently,
  e_orchestrationSforzandoPianoChords,
  e_orchestrationSimpleVersusCompoundTimbres,
  e_orchestrationSoloStrings,
  e_orchestrationSoloVoiceWithChorus,
  e_orchestrationSpecialWoodwinds,
  e_orchestrationStageAndWingInstruments,
  e_orchestrationStringChordsShort,
  e_orchestrationStringChordsSustained,
  e_orchestrationStringDivisi,
  e_orchestrationStringOctaveDoubling,
  e_orchestrationStringRangeAndAgility,
  e_orchestrationStringSectionBalance,
  e_orchestrationStringSpecialColours,
  e_orchestrationStringUnisonCombinations,
  e_orchestrationStringsBrassAndAllThreeGroups,
  e_orchestrationStringsWindBrassHarmony,
  e_orchestrationStringsWithWinds,
  e_orchestrationTimpani,
  e_orchestrationTunedPercussionAndKeyboards,
  e_orchestrationTutti,
  e_orchestrationUnpitchedPercussion,
  e_orchestrationWindAndBrassHarmony,
  e_orchestrationWindTuttiAndPizzicatoTutti,
  e_orchestrationWindsWithBrass,
  e_orchestrationWoodwindCharacter,
  e_orchestrationWoodwindFamiliesAndRegisters,
  e_orchestrationWoodwindHarmonyLayouts,
  e_orchestrationWoodwindHarmonyPrinciples,
  e_orchestrationWoodwindHarmonySeveralParts,
  e_orchestrationWoodwindOctaveDoubling,
  e_orchestrationWoodwindTechnique,
  e_orchestrationWoodwindUnisonCombinations,
  e_playabilityBassoon,
  e_playabilityBrassGeneral,
  e_playabilityClarinet,
  e_playabilityFlute,
  e_playabilityHorn,
  e_playabilityOboe,
  e_playabilityPercussion,
  e_playabilitySaxophone,
  e_playabilityStringDoubleStops,
  e_playabilityStringShiftsAndPositions,
  e_playabilityStringTripleAndQuadrupleStops,
  e_playabilityTimpani,
  e_playabilityTromboneAndTuba,
  e_playabilityTrumpet,
  e_playabilityWindBreathing,
  e_playabilityWoodwindFingeringAndTone,
  e_popFragileAndAbsentTonic,
  e_popMelodyAndPhrasing,
  e_popRhythmBackbeatTresillo,
  e_popSchemasBluesBased,
  e_popSchemasClassicalAndModal,
  e_popSchemasFourChord,
  e_popTextureLayers,
  e_rhythmAcceleration,
  e_rhythmAmetricMusic,
  e_rhythmAsymmetricMeter,
  e_rhythmAugmentationDiminution,
  e_rhythmChangingMeter,
  e_rhythmComplementaryRhythm,
  e_rhythmCompoundTime,
  e_rhythmCrossRhythm,
  e_rhythmDottedRhythms,
  e_rhythmHarmonicRhythm,
  e_rhythmHemiola,
  e_rhythmLayering,
  e_rhythmOffbeatEntries,
  e_rhythmPolymeter,
  e_rhythmRestsAndSilence,
  e_rhythmSingleVoiceDecoration,
  e_rhythmSyncopation,
  e_rhythmTempoAndRubato,
  e_rhythmTiesAndSyncopatedSustain,
  e_rhythmTriplets,
  e_styleAleatoricMusic,
  e_styleBaroqueConventions,
  e_styleClassicalConventions,
  e_styleDanceTypes,
  e_styleFolkConventions,
  e_styleLullaby,
  e_styleMarch,
  e_styleMassSonority,
  e_styleMicrotonality,
  e_styleMinimalismProcessMusic,
  e_styleRenaissancePolyphony,
  e_styleRomanticConventions,
  e_styleTwelveTone,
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
  e_textureHarpsichordWriting,
  e_textureKeyboardLowSpacing,
  e_textureOrganWriting,
  e_texturePianoIntroductionAndInterlude,
  e_texturePianoPedalling,
  e_texturePopKeyboardRole,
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
  e_voiceLeadingSeventhChordInversions,
  e_voiceLeadingSpacingAndRange,
] as unknown as Technique[];
