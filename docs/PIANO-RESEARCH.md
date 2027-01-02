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

## Second pass: organ, harpsichord and pedalling

Passages only, as above.

| Source | Points |
|---|---|
| Richards, *The Organ Accompaniment of the Church Services* (1911, public domain) | Chords low on the bass staff should seldom be closely spaced. In hymns, tie some repeated inner notes to steady the tone but keep the tune's repeated notes. Under fast broken chords one hand can hold the chord. Avoid runs and fill-in that the music did not ask for. |
| Schmitt, *The Pedals of the Piano-forte* (1893, public domain) | Change the pedal with each melody note except short ones; it can change more often in slow music. Low, closely spaced chords sound harsh on their own, less so under fuller chords higher up, and may be wanted for effect. |
| Bowyer, [*Writing for the Organ*](https://vancouverpromusica.ca/files/2020/11/Writing-for-the-organ.pdf) (2 pages, free to read) | No sustaining pedal: every held note needs a finger or foot. One keyboard gives one dynamic at a time. Keyboards are usually C2-C7 (some shorter), pedals C2-G4 (some to F4). Pedal chords wider than a third are not possible, and even narrow ones sound unclear. |
| [Awakened Soul harpsichord guide](https://awakenedsoulproductions.com/resources/musical-instruments/harpsichord/) (a website, authority unknown) | Notes die quickly, so broken chords and repeated notes keep the sound going. Loudness comes from the number of notes and the stops, not touch. Stretches over an octave are uncomfortable. |
| Watkins, [writing for harpsichord](https://colchesternewmusic.wordpress.com/2015/11/14/some-thoughts-on-writing-for-harpsichord-in-contemporary-and-non-traditional-styles-by-stephen-watkins/) (a composer's blog) | No sustaining pedal; big jumps are hard and exposed; large stretches are harder than on a piano; frequent shaded dynamics are a sign of the wrong instrument. |
| Open Music Theory, jazz voicings (CC BY-SA) | Keep root and seventh; the fifth can go; leave the root out if a bass player has it. |

Downloaded but not yet read: Hull (organ playing, beyond two short passages), Truette (organ), Bridge (choral accompaniment), Faelten (keyboard harmony), Kollmann (thorough bass; the scan's text is unreadable). Found but not downloaded: C. P. E. Bach's *Versuch* (German), Couperin (French), Dolmetsch.

Possible checks from this pass: pedal marks on an organ or harpsichord part; dynamics or hairpins a harpsichord cannot make; different dynamics for two hands on one organ keyboard; organ ranges and pedal chords; close chords low down (now has two sources).

## Third pass: early treatise and pop sources

| Source | Points |
|---|---|
| Dickinson, *The Technique and Art of Organ Playing* (1922), ch. VI | Adapting piano parts for organ: thin repeated chords, hold notes under arpeggios, hold the lower chord across wide skips, fill very wide gaps, move thick low chords up. |
| C. P. E. Bach, *Versuch*, part 2 (1762; 1906 edition), a passage | Leave out chords, playing the bass alone or in octaves, for unison passages, brilliant bass figures and low melodies. |
| Open Music Theory, "Texture in Pop Music" (CC BY-SA) | Pop texture as layers: beat, bass, harmonic filler, melody, novelty. |
| Baylor class piano textbook (CC BY-NC-SA, reference only) | Waltz bass, Alberti bass, broken chords; keyboard style; close low triads are muddy; legato pedalling. |
| Kasdorf, audition pianist's guide (excerpt) | Published theatre reductions vary from unplayably full to very thin. Not used in an entry. |

Couperin, *L'art de toucher le clavecin*: only the music of the preludes was found, not the text. Not read.

## Library entries (2027-01-02)

Rewritten with sources: Alberti bass, arpeggiated accompaniment, bass patterns, independent piano part, voice and piano. New: introductions and interludes, pedalling, low spacing, organ writing, harpsichord writing, the keyboard's job in pop. The triplet entry is unchanged (no new source). All remain drafts.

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
3. Add a note for close chords low down (Richards and Schmitt).
4. Try PianoPlayer against passages a pianist has judged before relying on it for difficulty.
5. Offer "make this part easier" through Prof, keeping melody and harmony.

## Still thin

Pop, rock and musical-theatre keyboard accompaniment (no citable source found; one search for open textbooks found none), jazz comping rhythm, 20th-century and later piano writing, and a pianist's review of any of the limits.
