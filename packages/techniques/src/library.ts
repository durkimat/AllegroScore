import type { Technique } from './schema';
import accompanimentAlbertiBass from '../library/accompaniment.alberti-bass.json';
import counterpointFirstSpecies from '../library/counterpoint.first-species.json';
import harmonyCadenceAuthentic from '../library/harmony.cadence.authentic.json';
import harmonyCadenceDeceptive from '../library/harmony.cadence.deceptive.json';
import melodyNeighbourTones from '../library/melody.neighbour-tones.json';
import melodyPassingTones from '../library/melody.passing-tones.json';
import melodyStepwiseContour from '../library/melody.stepwise-contour.json';
import suspension43 from '../library/suspension.4-3.json';
import voiceLeadingAvoidParallelPerfects from '../library/voice-leading.avoid-parallel-perfects.json';
import voiceLeadingSpacingAndRange from '../library/voice-leading.spacing-and-range.json';

/** The seed library. Every entry is a draft until a qualified person has reviewed it (see library/README.md). */
export const LIBRARY: Technique[] = [
  accompanimentAlbertiBass,
  counterpointFirstSpecies,
  harmonyCadenceAuthentic,
  harmonyCadenceDeceptive,
  melodyNeighbourTones,
  melodyPassingTones,
  melodyStepwiseContour,
  suspension43,
  voiceLeadingAvoidParallelPerfects,
  voiceLeadingSpacingAndRange,
] as unknown as Technique[];
