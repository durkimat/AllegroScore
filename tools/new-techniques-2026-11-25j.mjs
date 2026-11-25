// Batch J: more corrections from checking the earlier drafts (written by a language model from short briefs, or from memory) against Open Music Theory's chapters
// (read via the Internet Archive, 2026-11-25, CC BY-SA 4.0, cited as references; wording is ours). Run: node tools/new-techniques-2026-11-25j.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { DATE, SRC_ORIGINAL } from './techgen.mjs';

const omt = (slug, title, what) => ({ kind: 'textbook', citation: `Open Music Theory, version 2 (Gotham et al.), "${title}", viva.pressbooks.pub/openmusictheory/chapter/${slug}/ (read via the Internet Archive, 2026-11-25). ${what}`, url: `https://viva.pressbooks.pub/openmusictheory/chapter/${slug}/`, licence: 'cc-by-sa', use: 'reference', note: 'CC BY-SA: cited as a reference, wording not copied.' });
const checked = { ...SRC_ORIGINAL[0], citation: 'AllegroScore draft, checked and corrected against the reference below on 2026-11-25 and machine-checked. Not reviewed by a music theorist.' };
function revise(id, patch, source) {
  const path = `packages/techniques/library/${id}.json`;
  const t = JSON.parse(readFileSync(path, 'utf8'));
  Object.assign(t, patch);
  t.version += 1;
  t.updatedAt = DATE;
  t.sources = [...t.sources.filter((s) => s.kind === 'original' && /^AllegroScore draft/.test(s.citation)).slice(0, 0), checked, source];
  writeFileSync(path, JSON.stringify(t, null, 2) + '\n');
  console.log('revised', id, 'v' + t.version);
}

revise('harmony.cadence.authentic', {
  description: 'An authentic cadence is the progression V to I. It is perfect (a PAC) when both chords are in root position and the tonic note is in the soprano over the final chord; if either condition is missing it is imperfect (an IAC), which sounds less conclusive. Adding a seventh to the V (V7) strengthens the pull to the tonic, and a strong predominant (IV or ii6) before the V strengthens the whole ending. The authentic cadence is the strongest way of ending a phrase or a piece.',
}, omt('intro-to-harmony', 'Introduction to Harmony, Cadences, and Phrase Endings', 'Defines authentic cadences, perfect (root position, tonic in the soprano) and imperfect, and the half cadence as x to V.'));

revise('harmony.cadence.plagal', {
  summary: 'Moving from IV to I, the "Amen" progression: in classical music it usually prolongs the tonic after an authentic cadence or at a phrase start; in hymns, gospel and pop it can close a phrase.',
  description: 'Plagal motion is IV to I. In eighteenth- and nineteenth-century music this usually serves to prolong the tonic, either after an authentic cadence (the "Amen") or at the beginning of a phrase, so it is better called plagal motion than a plagal cadence; the IV is written in brackets to tell it from the more usual IV as a predominant. In hymns, gospel and much popular music the same motion is used as a real ending. Writing it is easy when both chords are in root position; watch for parallels when either chord is inverted.',
  whenToUse: 'For a gentle, relaxed close after an authentic cadence, a calm opening, or a hymn-like or gospel ending.',
  howToApply: ['Place IV before I, after an authentic cadence or at a phrase start.', 'Keep both chords in root position, with the common tone held and the other voices moving by step.', 'If either chord is inverted, check carefully for parallel fifths and octaves.', 'For a gospel or hymn ending, make it the last two chords with the tonic held.', 'In a minor key a minor iv (borrowed) gives a bittersweet version.'],
}, omt('plagal-motion', 'Plagal Motion as a Form of Prolongation', 'Describes IV to I as a tonic prolongation after an authentic cadence or at a phrase start, and why it is called plagal motion rather than a cadence.'));

revise('harmony.cadential-six-four', {
  summary: 'A chord that embellishes the dominant: the sixth and fourth above the bass note 5 fall to the fifth and third as V resolves.',
  description: 'The cadential 6/4 looks like a tonic chord in second inversion but works as an embellishment of the dominant: two embellishing notes, a sixth and a fourth above the bass note sol, both resolve down by step (the sixth to a fifth, the fourth to a third) as the chord becomes V or V7. The two chords are labelled and heard as a single unit. Any chord that normally leads to V can lead to the cadential 6/4, most often one of the strong predominants. It usually falls on a strong beat, with the resolution on the weaker one.',
  howToApply: ['Approach it from a predominant (IV, ii6 or similar), on a strong beat.', 'Keep the bass on 5 as the 6/4 changes to V or V7.', 'Resolve the sixth above the bass down to a fifth and the fourth down to a third.', 'Do not double the bass note carelessly; check for parallels.', 'Follow with the tonic to finish the cadence.'],
}, omt('cadential-64', 'Strengthening Endings with Cadential 6/4', 'Describes the cadential 6/4 as an embellishment of the dominant and how its figures resolve.'));

revise('harmony.six-four-chords', {
  description: 'Besides the cadential 6/4, there are three more second-inversion chords, each with a specific job. A passing 6/4 harmonises a passing note in the bass; it normally prolongs a tonic or predominant chord and always sits between two chords of the same function. A neighbour (pedal) 6/4 has a static bass with two upper voices making upper-neighbour motion; it normally prolongs a tonic or dominant, and the chords on both sides are in root position. An arpeggiating 6/4 has a bass that arpeggiates through the fifth of the chord while the upper voices sustain it; it can prolong any harmony and is not usually labelled in analysis. None of these is a stable resting place.',
}, omt('64-chords-as-prolongations', '6/4 Chords as Forms of Prolongation', 'Defines passing, neighbour and arpeggiating 6/4 chords.'));

revise('harmony.seventh-chords', {
  description: 'Adding a chordal seventh to the dominant strengthens its pull toward the tonic. A V7 can resolve to the tonic in three ways. In the default resolution every active note follows its tendency (the leading note up, the seventh down). In the incomplete V7 the fifth is left out and the root doubled so that the tonic chord is complete. In the leading-tone drop the leading note of a complete V7 leaps down to the fifth, again giving a complete tonic. The seventh must always resolve down by step. Seventh chords on other degrees, such as ii7, work the same way but are weaker.',
}, omt('strengthening-endings-with-v7', 'Strengthening Endings with V7', 'Describes the default, incomplete and leading-tone-drop resolutions of V7 to I.'));

revise('harmony.predominant-ii6', {
  description: 'The two strong predominants are IV and ii6; both harmonise fa (scale degree 4) in the bass and typically come before a dominant chord, predicting that a dominant is on its way. A phrase ending is commonly strengthened with the bass pattern fa to sol in a half cadence, or fa-sol-do in an authentic cadence. The commonest part-writing error with them is parallel octaves or fifths into the dominant, so check the upper voices against the bass. Using ii in root position is also possible, and IV and ii6 can be combined.',
}, omt('strong-predominants', 'Strengthening Endings with Strong Predominants', 'Describes IV and ii6 as strong predominants harmonising fa in the bass, and the parallels to watch for.'));

revise('harmony.modulation-to-dominant', {
  description: 'Modulation is a longer-term change of tonic. A composer can introduce a new key by a direct (abrupt) modulation, or more subtly by a pivot chord, a chord that belongs to both keys and is heard first in the old key and then in the new. Between a tonicisation and a modulation there are "extended tonicisations" that blur the line. For the move to the dominant key, the pivot is usually a chord shared by the two keys (such as vi of the old key as ii of the new, or I of the old key as IV of the new), and the new key is confirmed with an authentic cadence in it. In minor keys the usual first modulation is to the relative major.',
}, omt('extended-tonicization-and-modulation-to-closely-related-keys', 'Extended Tonicization and Modulation to Closely Related Keys', 'Describes direct and pivot-chord modulation and extended tonicisation.'));

revise('form.phrase-extension-and-elision', {
  description: 'Expansions make a phrase last longer than expected. Internal expansions occur between the beginning and the cadence of the phrase and use repetition, stretching, the "one-more-time" technique, or an alternative path. External expansions are prefixes before the start (an introduction) and suffixes after the cadence (post-cadential extensions, codettas and codas). Contractions do the opposite and make a phrase shorter than expected. An elision overlaps the last chord of one phrase with the first of the next so there is no pause. All of these only work because the listener expects the regular length.',
}, omt('expansion-and-contraction', 'Expansion and Contraction at the Phrase Level', 'Describes internal and external expansion types and contraction.'));

revise('form.binary-and-ternary', {
  description: 'Binary form has two main parts (reprises), each usually repeated. It is common in 17th- to 19th-century music and heavily used in dances. There are two types: in rounded binary the first idea returns near the end of the second reprise; in simple binary it does not. Either type can have a balanced aspect, in which the ending of the first reprise comes back, transposed, as the ending of the second. The first reprise often ends away from the tonic (on the dominant, or the relative major in a minor piece) and the second brings it home. Ternary form states a section, contrasts it, then returns to the first; each section is complete in itself.',
  howToApply: ['Decide the number of sections and the length of each (eight or sixteen bars is common).', 'End the first reprise on a half cadence or in a closely related key.', 'In the second reprise, bring the first idea back near the end for a rounded binary form, or leave it out for a simple binary.', 'For a balanced binary, let the end of the first reprise return transposed at the end of the second.', 'For ternary form, make the middle section differ in key, register, rhythm or texture, and bring the first section back in the home key.'],
}, omt('binary-form', 'Binary Form', 'Defines simple, rounded and balanced binary forms.'));

revise('rhythm.cross-rhythm', {
  description: 'Open Music Theory calls this metrical dissonance: two or more unaligned metrical layers in one passage. It comes in two kinds. In displacement dissonance two layers have the same metre or grouping but are displaced against each other. In grouping dissonance the layers have different groupings that are not simple multiples of each other (three against two, four against three), often with an ostinato repeated against a context that does not repeat the same way. The result is a shimmering, floating, unstable quality, as in many Romantic piano pieces; the layers line up only at the start and end of the span.',
}, omt('metrical-dissonance', 'Metrical Dissonance', 'Defines displacement and grouping dissonance.'));

revise('jazz.swing-rhythm', {
  description: 'Swing eighths are written as ordinary even eighth notes but played unevenly, in a quasi-triplet rhythm in which the first note of each pair is about twice as long as the second. The backbeat, an accent on beats 2 and 4 of a quadruple metre, is common in jazz, and syncopation (when the hierarchy of the metre is obscured) is used widely. A score marks the style ("swing") because the performers know how to play it; in a notation tool the uneven feel is applied in playback and not in the written rhythm.',
}, omt('swing-rhythms', 'Swing Rhythms', 'Describes swing eighths (first note about twice the second), the backbeat and syncopation.'));

revise('jazz.voicings', {
  description: 'Space jazz chords like the harmonic series: wide intervals low and close intervals high. Put extensions in the upper voices. If you double a note, double the bass or the root. Leaving out the fifth is almost always fine. Use smooth ("lazy") voice leading, moving each voice as little as possible between chords; a common schema leads from the third of one chord to the seventh of the next. The third and seventh carry the quality of the chord and are the notes to keep.',
}, omt('jazz-voicings', 'Jazz Voicings', 'Gives guidelines for spacing, doubling, omitting the fifth and smooth voice leading.'));

revise('jazz.ii-v-i', {
  description: 'The ii-V-I is ii7 to V7 to Imaj7 in major, or ii half-diminished to V7 to i7 in minor. It is recognised by root motion down a fifth together with its distinctive run of chord qualities (minor 7, dominant 7, major 7 in major; half-diminished, dominant 7, minor 7 in minor). Because it is so important in jazz, the idea of applied chords extends to applied ii chords, and an incomplete ii-V (one that does not reach its I) can be identified the same way. It appears in the major and minor forms and can be stacked to move through keys.',
}, omt('ii-v-i', 'ii-V-I', 'Describes the ii7-V7-Imaj7 progression and its minor form, and applied ii-Vs.'));

revise('jazz.substitutions', {
  description: 'A progression that moves by a fifth can substitute the first chord with the dominant on the same root, which makes it an applied chord to the second. Mode mixture borrows chords from the parallel minor; in jazz the commonest are the half-diminished ii in place of ii7 and a flat 9 added to V7. Tritone substitution replaces a dominant seventh with the dominant seventh a tritone away, which shares its third and seventh (reversed) and lets the bass fall by semitone to the target. Each gives a fresh colour inside a familiar structure.',
}, omt('substitutions', 'Substitutions', 'Describes applied chords, mode mixture and tritone substitutions as chord substitutions in jazz.'));

revise('jazz.blues-12-bar', {
  description: 'In a standard 12-bar blues every chord is a dominant seventh (I7, IV7, V7), which differs from tonal and jazz harmony in its treatment of the dominant seventh. The blues is a schema that can be altered a great deal and still be a blues: common variations are the 16-bar blues, the minor blues and the jazz blues, which blends the blues and jazz harmonic languages (adding ii-Vs, passing chords and substitutions). The melody usually sets a line, repeats it, and follows with a contrasting line (aab), leaving gaps for call and response.',
}, omt('blues-harmony', 'Blues Harmony', 'Describes the 12-bar blues with all dominant sevenths and its variations (16-bar, minor, jazz blues).'));

revise('melody.blues-scale', {
  summary: 'The minor pentatonic scale with an added flat fifth (do-me-fa-fi-sol-te), giving a bent, in-between, bluesy colour.',
  description: 'The blues scale is a minor pentatonic scale with one added chromatic passing note: do, me, fa, fi, sol, te (in C: C, E-flat, F, F-sharp, G, B-flat). Rotating it to begin on its second note gives the major blues scale: do, re, ri, mi, sol, la (in C: C, D, D-sharp, E, G, A). Blues melodies often leave large gaps to allow call and response between the melody and other instruments, and with words the lyric is typically a line, its repetition and a contrasting line (aab), and the melody follows that shape.',
}, omt('blues-melodies-and-the-blues-scale', 'Blues Melodies and the Blues Scale', 'Defines the blues scale (minor pentatonic plus a chromatic passing note) and the major blues scale, and the aab structure.'));

revise('pop.schemas-blues-based', {
  summary: 'Pop schemas built on plagal ("flat-side") motion: the I-IV vamp, the plagal sigh IV-iv-I, the double plagal bVII-IV-I and longer extended plagals.',
  description: 'Blues-based pop schemas all include some kind of plagal motion. Many songs simply use the two-chord vamp I-IV, very common in R&B and soul. The "plagal sigh" is IV-iv-I, with the voice leading la-le-sol, and is often found at phrase endings. Applied IV chords give the double-plagal schema bVII-IV-I, and these can be extended into progressions such as bVI-bIII-bVII-IV-I. They are called "flat-side" schemas because they mostly use harmonies from the flat side of the circle of fifths.',
  howToApply: ['Choose the schema: the I-IV vamp, the plagal sigh (IV-iv-I), the double plagal (bVII-IV-I) or an extended plagal.', 'Keep the harmony simple and the bass steady.', 'Use the plagal sigh at the end of a phrase, with the voice leading la-le-sol.', 'Pair it with pentatonic or blues-scale melodies.', 'Keep the V-I cadence out, or use it only for contrast.'],
}, omt('blues-based-schemas', 'Blues-Based Schemas', 'Describes the I-IV vamp, the plagal sigh IV-iv-I, double plagal bVII-IV-I and extended plagal progressions.'));

revise('pop.schemas-four-chord', {
  description: 'I, IV, V and vi are the commonest chords in pop, and they arrange into schemas that each have a distinct sound, each with variations (chord substitution or rotation) that remain recognisable. The doo-wop schema is I-vi-IV-V, common in 1960s pop; common variations are I-vi-ii-V (ii for IV) and the rotation IV-V-I-vi. The singer/songwriter schema is vi-IV-I-V or I-V-vi-IV, common in 1990s music, and can also be understood in its relative minor. Recognising a schema lets a composer set many melodies with convincing harmony.',
}, omt('4-chord-schemas', 'Four-Chord Schemas', 'Describes the doo-wop and singer/songwriter schemas and their variations and rotations.'));

revise('pop.schemas-classical-and-modal', {
  description: 'Some pop schemas come from common-practice music. The lament schema descends the minor tetrachord from the tonic to the dominant (do, te, le, sol), most typically harmonised I, bVII, bVI, V, though the te can be harmonised in many ways. The circle-of-fifths schema is at least four chords long, with chord roots descending by a perfect fifth, has many variations and need not start on the tonic. Modal schemas use harmonies from the modes: Mixolydian (bVII), Aeolian (bVII and bVI), Dorian (IV with a minor tonic) and Lydian (raised II), each giving a recognisable colour from folk and rock to film music.',
}, omt('classical-schemas', 'Classical Schemas (in a Pop Context)', 'Describes the lament and circle-of-fifths schemas and modal schemas in pop.'));

revise('pop.fragile-and-absent-tonic', {
  description: 'Most songs have a clear tonic. Tonal ambiguity arises when there is not enough information to name a tonic chord, and in pop it happens in three ways. In a fragile tonic the tonic chord is used but is weakened, by inversion or a similar technique. In an emergent tonic the tonic is withheld until a triumphant moment, such as the chorus. In an absent tonic the tonic is implied by melodic and harmonic conventions but never played. The listener hears the key without being given it, which creates yearning or unease.',
}, omt('fragile-absent-and-emergent-tonics', 'Fragile, Absent, and Emergent Tonics', 'Defines fragile, emergent and absent tonics.'));

revise('pop.melody-and-phrasing', {
  description: 'Sections in pop and rock (verse, chorus, bridge) typically consist of two, three or four phrases, each usually four bars long and matching one line of the lyrics. The shapes are: two-part (a a-prime), three-part (a a-prime b, often a twelve-bar blues) and four-part (s r d c: statement, restatement or response, departure, conclusion). A short memorable idea, a hook, returns often. Melodies are mostly stepwise with a few leaps, in a narrow range, and match the rhythm of the words.',
}, omt('melody-and-phrasing', 'Melody and Phrasing', 'Describes two-, three- and four-part phrase structures (aa-prime, aa-prime-b, srdc) in pop.'));

revise('pop.rhythm-backbeat-tresillo', {
  description: 'Straight syncopation takes a "square" rhythm and shifts some notes early by half their duration. Other syncopations come from dividing a unit into nearly even parts; a very common one is the tresillo, 3+3+2. In most pop and rock the beat is a steady pulse with a backbeat, the snare on beats 2 and 4. Compound and triple versions use groups of three. In a choral setting the same patterns can be given to some voices as a rhythmic ostinato.',
}, omt('rhythm-and-meter-in-pop-music', 'Rhythm and Meter in Pop Music', 'Describes straight syncopation and the tresillo pattern 3+3+2.'));

revise('style.twelve-tone', {
  description: 'Twelve-tone composition uses all twelve pitch classes roughly equally, so it is usually not appropriate to look for a key, mode or tonic. Composers often use a fixed ordering of the twelve pitch classes, a row, but adapt it in many ways, notably by transposition (T), inversion (I), retrograde (R) and retrograde inversion (RI), usually laid out in a matrix. In practice composers handle the technique in a great variety of ways: the row need not be used rigidly, segments of it can be used as chords, and a row may be chosen for its special properties (for example an all-interval row). The row is audible in outline through consistent rhythm and shape.',
}, omt('basics-of-twelve-tone-theory', 'Basics of Twelve-Tone Theory', 'Describes rows and the four operations T, I, R and RI, and the variety of practice.'));

revise('harmony.pitch-class-sets', {
  description: 'A pitch-class set is a group of pitch classes, written as integers (C is 0). Its standard name is its normal order, the smallest possible arrangement of the pitch classes in ascending order. To transpose a set (Tn) add n to each integer (mod 12); to invert it (In) take each integer\'s complement mod 12 and then transpose by n. A clock face makes these operations easy to see. Sets related by transposition or inversion belong to one set class, written as its prime form, and the interval-class vector counts the intervals a set contains. Composers use a small set as a motif and transform it, and analysts use sets to describe music that is not tonal.',
}, omt('pc-sets-normal-order-and-transformations', 'Pitch-Class Sets, Normal Order, and Transformations', 'Defines pitch-class sets, normal order, transposition and inversion.'));

revise('melody.whole-tone', {
  description: 'The whole-tone collection is a six-note collection made up entirely of notes a whole step apart (in C: C, D, E, F-sharp, G-sharp, B-flat). It is one of several collections that attracted many twentieth-century composers, with the diatonic, pentatonic, octatonic, hexatonic and acoustic collections. Because every step is the same it has no leading note, no tritone-based pull, and no single tonic, so it sounds dreamlike and floating; a centre has to be made by repetition and emphasis. Much music in it is not tonal.',
}, omt('collections', 'Collections', 'Defines the diatonic, pentatonic, whole-tone, octatonic, hexatonic and acoustic collections.'));

revise('rhythm.compound-time', {
  description: 'In compound meters the beat divides into three and then into six. The time signature tells two things: how many divisions are in a bar, and the note value of each division (6/8 is two dotted-quarter beats of three eighths, 9/8 three beats and 12/8 four). Duple, triple and quadruple groupings use the same conducting patterns in compound as in simple meter. The three-way division produces a lilt used in gigues, lullabies, barcarolles and many folk tunes; triplets and duplets are the borrowed divisions that bring the other feel into the other kind of meter.',
}, omt('compound-meters-and-time-signatures', 'Compound Meter and Time Signatures', 'Defines compound meters, their time signatures and grouping.'));

revise('rhythm.asymmetric-meter', {
  description: 'Asymmetrical meters have bars divided into unequal groupings of beats or divisions, making an uneven pulse: 5/8 as 2+3 or 3+2, 7/8 as 2+2+3, 3+2+2 or 2+3+2. The grouping should be made clear by the melody and the accompaniment, by beaming and by the placement of the bass. Open Music Theory also distinguishes perceived metre from notated metre (the metre written may not be the one the listener hears), ametric music with no perceivable metre, changing metre, polymeter and metric modulation.',
}, omt('twentieth-century-rhythmic-techniques', 'Twentieth-Century Rhythmic Techniques', 'Defines asymmetrical meter, ametric music, perceived versus notated metre, changing meter, polymeter and metric modulation.'));
