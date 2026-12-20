# Difficulty grades for parts

Status: the scale and the check exist in `packages/core/src/grades.ts` (with tests). Nothing in the app uses them yet: a part has no grade setting and the check is not wired into the rules panel or Prof.

## What it is

Each part can be given a grade from 1 (easiest) to 8. `gradeProblems(score, { partId: grade })` returns a warning for everything in that part that is harder than the grade allows: key signature, time signature, range, shortest note, tuplets, jump size, notes outside the key, chords (strings only) and stretches with no rest for parts that must breathe (winds, brass, voices).

## Where the numbers come from

It is our own scale, not a copy of an exam board's. Its shape follows the order in which UK graded exams introduce things, and its numbers were set by reading:

- ABRSM, *Bowed Strings Practical Grades Syllabus from 2024* (violin, viola, cello, double bass): sight-reading parameters (which keys, note values, time signatures and techniques appear at which grade), keys and ranges tables, scale speeds. © ABRSM; its syllabus lists may not be reproduced, so none are.
- Trinity College London, *Woodwind syllabus, graded exams from November 2022* (online edition July 2024): sight-reading parameters and keys-and-ranges tables. © Trinity College London.
- Trinity College London, *Woodwind* and *Strings, digital grades: technical work* (September 2023 edition): scale octaves by grade. Read for the pattern only.

The text was read from copies of these PDFs (Trinity's via the Internet Archive); the music in them was not read.

## What is not from an exam board

- The **breath limits** (longest stretch without a rest). No syllabus gives one. They are our estimates, and the warning says so.
- The **range bands** are our simplification: a window centred on the middle of the instrument's comfortable range (from the instrument presets), widening with the grade to the whole comfortable range at grade 8. The boards give actual note ranges for strings, but only the width of range for winds.
- **Brass and voices:** the same bands are used. We have not found UK exam board material for brass or singing yet.

## Not done yet

1. A grade setting on each part, saved with the score (and in MusicXML or our own metadata), and a way to set it in the app.
2. Show the grade warnings in the rules panel; let Prof offer to simplify flagged bars.
3. Instrument-specific hard spots (clarinet break crossings, bassoon above G4, flute low right-hand notes, string shifts and double stops) as grade-dependent checks, once a player has reviewed the list.
4. Bands for brass and singing from UK sources; check the woodwind and strings bands with a teacher.
5. Shifts and positions for strings (needs fingering information we do not hold).
