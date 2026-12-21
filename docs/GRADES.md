# Difficulty grades for parts

Status: working in the app. Each part has a Grade setting in its part menu (click the part name on the score); the grade is saved in the file when you save with our own data; anything harder than the grade appears under Problems; and a "Simplify for grade" button asks Prof to make those bars easier. Code: `packages/core/src/grades.ts`; tests: `grades.test.ts` and `e2e/grades.e2e.mjs`.

## What it is

Each part can be given a grade from 1 (easiest) to 8. `gradeProblems(score, { partId: grade })` returns a warning for everything in that part that is harder than the grade allows: key signature, time signature, range, shortest note, tuplets, jump size, notes outside the key, chords (strings only) and stretches with no rest for parts that must breathe (winds, brass, voices).

## Where the numbers come from

It is our own scale, not a copy of an exam board's. Its shape follows the order in which UK graded exams introduce things, and its numbers were set by reading:

- ABRSM, *Bowed Strings Practical Grades Syllabus from 2024* (violin, viola, cello, double bass): sight-reading parameters (which keys, note values, time signatures and techniques appear at which grade), keys and ranges tables, scale speeds. © ABRSM; its syllabus lists may not be reproduced, so none are.
- Trinity College London, *Woodwind syllabus, graded exams from November 2022* (online edition July 2024): sight-reading parameters and keys-and-ranges tables. © Trinity College London.
- Trinity College London, *Brass syllabus, graded exams from December 2023* (online edition, October 2023) and *Singing syllabus, graded exams from March 2023*: sight-reading parameters, including the range of the test at each grade.
- LCME (London College of Music Examinations, University of West London): *Piano Syllabus 2026* and *Classical Guitar Syllabus 2022*: the "part writing" columns of the sight-reading parameters (how many parts at once) and, for guitar, the positions used at each grade. 
- Trinity College London, *Piano* and *Classical Guitar* syllabuses: the sight-reading parameter tables (drawn as graphics, read from rendered pages on 2026-12-21). With the same one-grade shift as for winds they agree broadly with our piano and guitar bands on keys, chord sizes and when triplets appear, so no numbers were changed.
- Trinity College London, *Woodwind* and *Strings, digital grades: technical work* (September 2023 edition): scale octaves by grade. Read for the pattern only.

The text was read from copies of these PDFs (Trinity's via the Internet Archive); the music in them was not read.

## What is not from an exam board

- The **breath limits** (longest stretch without a rest). No syllabus gives one. They are our estimates, and the warning says so.
- **Winds, brass and voices: range.** The boards publish only the range of their sight-reading test, and both set sight-reading below the exam grade (Trinity says about two grades). We use the next grade's figure. That is our judgement, and it is the number most worth checking with a teacher.
- **Piano and guitar.** How many notes may sound together (piano 2 at grade 1 up to 6 at grade 8; guitar 2 up to 6) and the highest guitar note by grade come from the LCME tables, moved one grade on as for winds. Piano has no range, leap or hand-span checks yet: LCME's table does not give them in text.
- **Strings: range.** Widths follow the ABRSM ranges table; the window is centred on the middle of the instrument's comfortable range from the presets, so the actual notes differ from the board's.
- **Instrument hazards** (clarinet break, slurred drops of a tenth or more on clarinet, flute and oboe trills and top notes, bassoon fingering above G4 and risky trills, string fifths, wide and stacked double stops, chords on the double bass, saxophone above written F♯6 and its soft bottom notes, and for brass: trumpet above C6 and D6, bottom-register trills and wide leaps, horn very high or below about F♯2, trombone above D5 and pedal notes below E2, tuba from C4 up and below D1) come from the Extreme Orchestration textbook, not an exam board. Which grades they matter for is our judgement. The messages say "draft guidance, not yet checked by a player".

## Still to do

1. A teacher or player should check the bands and the hazard list. Until then they are drafts.
2. Shifts and positions for strings (needs fingering information we do not hold).
3. Wind fingering sequences (no open data found; chart sites allow personal use only).
4. Piano hand spans and guitar fingering shapes, and grade bands for electronic keyboard, percussion and other instruments.
5. ABRSM's woodwind, brass and singing syllabuses: no official copy was found, and unofficial uploads are not used.

## Whole ensembles

Score setup has an "All parts grade" box: it gives every part the same grade in one undoable step, and each part can then be changed on its own (the box says Mixed).
