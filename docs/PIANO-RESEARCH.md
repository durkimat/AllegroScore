# Piano and keyboard writing: research notes (January 2027)

What was read, what it says (in our words) and what it suggests for AllegroScore. Source copies are kept outside the repository. Old books were read from OCR text on the Internet Archive, in the passages named here, not cover to cover.

## Public-domain books

| Book | Read | Points |
|---|---|---|
| Goetschius, *The Homophonic Forms of Musical Composition* (1898) | §128g (song accompaniment), start of the section on harmonising a phrase | An accompaniment first supports and then complements the voice. Doubling the voice throughout obscures it; general chordal figures are usually better, though doubling can be effective at times. It may take on independence to reflect the words. Preludes, interludes and postludes give the singer rest and shape the form. Three parts (a tune and two lines, one often a figure) give full harmony without bulk. |
| Stanford, *Musical Composition* (1911) | Song-writing passage on accompaniment | The accompaniment is a distinct part; shadowing the sung notes clouds them and ties the singer down. Keep simple for folk songs and vary figures with the verse. |
| Czerny, *Piano Forte School* Op. 500, vol. 3 (1839) | Passages on melody against accompaniment and on pedals | The melody must sound clearly above its accompaniment. The damper pedal can hold a low bass while the hand plays higher; it is held only as long as one chord lasts. This is about playing, not composing. |
| Lindo, *The Art of Accompanying* (1916) | Contents and the chapter on altering accompaniments | Piano reductions of orchestral scores are often needlessly hard or impossible, and may need simplifying. Repeating one accompaniment for many verses is a reason to vary it. |

Not obtained: Czerny, *School of Practical Composition* Op. 600 (no full text found on the Internet Archive; IMSLP lists a scan).

## Research papers

- Ramoneda et al. 2024 (arXiv 2408.00473, pages 1-5): on a 9-level piano set, variety of pitches, how little the material repeats, and range followed difficulty far better (rank correlation about 0.55-0.58) than hand movement or note speed (about 0.2-0.3). The best result named the exact level only 41% of the time.
- Ramoneda et al. 2022 (arXiv 2203.13010, pages 1-4): on 146 Bartók pieces in three levels, features from automatic fingering did better (up to 78%) than the notes alone (about 64%), with wide error margins.
- Yi et al. 2022, AccoMontage2 (abstract and excerpts): pop piano accompaniment from retrieved patterns, steered by how thick the chords are and how busy the rhythm is.
- Ramoneda et al. 2025 (arXiv 2509.16913, 2511.16228; abstracts and excerpts): generating or simplifying piano scores to a chosen difficulty, keeping melody and harmony.

## Open-source projects

- **Tonefold** (GPL-3.0, so no copying): its piano guide is short and cites no sources; it advises spreading low chords, not filling continuously under a voice and leaving space in a band. Its automatic checks cover leaps, out-of-key notes, rests, clashes and dynamics, none specific to the hands.
- **PianoPlayer** (MIT; code read in part, not run): finds a low-effort fingering, with hand sizes, finger strength and black keys. Its chord stretch limits have no entry for thumb to little finger, so it does not replace our stretch rule.
- **Composer's Assistant 2** (MIT code), **MIDI-GPT** (MIT code): their useful idea is the set of controls: how busy, how many notes at once, steps or leaps. Model licences not checked.

## Suggestions

1. Rewrite the six piano library entries from the books above, citing them, and add entries for supporting versus complementing a voice and for preludes and interludes.
2. Add a check for a pedal held across a change of chord (scores already store pedal marks).
3. Consider a note for close chords low down. Only common knowledge and an uncited guide support it so far.
4. Try PianoPlayer against passages a pianist has judged before relying on it for difficulty.
5. Offer "make this part easier" through Prof, keeping melody and harmony.

## Still thin

Organ and harpsichord writing (organ has no playability checks; harpsichord borrows the piano's), pop and jazz keyboard styles from a citable source, and a pianist's review of any of the limits.
