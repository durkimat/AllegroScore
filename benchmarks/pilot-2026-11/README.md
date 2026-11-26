# Pilot starting points (in preparation)

Starting scores for the pilot benchmark (`docs/PROF-PILOT-PLAN.md`). Each melody is taken from a checked score, never typed from memory.

| Tune | Status | Source |
|---|---|---|
| Brahms, Wiegenlied (Lullaby), Op. 49 No. 4 | **Ready**: the soprano line, 19 bars, E-flat major, 3/4, `starts/brahms-lullaby-melody.musicxml` | OpenScore Lieder Corpus (CC0), https://github.com/OpenScore/Lieder, `scores/Brahms,_Johannes/5_Lieder,_Op.49/4_Wiegenlied`. The composition is public domain. Grace notes in the source are left out. The melody was converted by `packages/core/src/corpus/pilot-starts.test.ts` (run with `PILOT_STARTS_DIR` set). |
| Greensleeves | **Ready**: 17 bars with a pick-up, E minor, 6/8, `starts/greensleeves-melody.musicxml`. All 71 notes agree with the source's own MIDI file | Top line of Mutopia piece 1247, "Greensleeves (hymntune)", typeset by Steve Dunlop, public domain, https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1247 . This is the hymn form of the tune ("What Child Is This"); other versions differ in some notes |
| Ode to Joy | **Ready**: 16 bars, G major, 4/4, `starts/ode-to-joy-melody.musicxml`. All 62 notes agree with the source's MIDI file | Top line of Mutopia piece 528, typeset by Peter Chubb, public domain, https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=528 . A hymn version: its rhythm is plainer than the symphony's in places |
| Habanera (Carmen) | **Ready, short**: the sung opening, 5 bars, D minor, 2/4, `starts/habanera-melody.musicxml`. One source only; not checked against a second one | The score block in Wikipedia's article "Habanera (aria)", https://en.wikipedia.org/wiki/Habanera_(aria) (article text and markup CC BY-SA 4.0; Bizet's tune is public domain). The three bars of rest before the voice are left out |
| Dies irae | **Ready**: first verse, 8 bars, `starts/dies-irae-melody.musicxml`. The pitches also agree, by eye, with the score block in Wikipedia's "Dies irae" article | GregoBase chant 1198 (Solesmes version, transcribed by Andrew Hinkley), from GregoBaseCorpus v0.4, CC0, https://github.com/bacor/gregobasecorpus . Chant has no metre: 4/4 quarter notes with each phrase's last note held is our own choice |

The four newer starts are built by `node tools/make-pilot-starts.mjs <folder of downloaded sources>`. They are pilot tasks `L2` to `L5` in the harness (`L1` is the lullaby).

Words are not part of the starting scores: the traditional text can be added when a tune is chosen, or the voices sing "ah".

## Comparison pieces (`anchors/`, added to the manifest by `packages/ai/src/pilot-anchors.test.ts`)
- **Lullaby, strong:** Brahms's own setting for voice and piano, `anchors/brahms-wiegenlied-original.mxl`, OpenScore Lieder Corpus (the file says "OpenScore (CC0)"), https://github.com/OpenScore/Lieder
- **Greensleeves, strong:** all four voices of Mutopia piece 1247 (public domain), `anchors/greensleeves-hymn-satb.musicxml`. Every note start of each voice was found in the source's MIDI file.
- **Both, weak:** one held I, IV or V chord under each bar, built by the script. The app's harmoniser could not be used (it does not handle these time signatures with a pick-up).
