# AllegroScore Text Notation (v0.2, implemented)

Status: **v0.2 is implemented and tested in `packages/core/src/notation`** (serialiser, parser, and `applyNotation`). Sections below describe v0.1 concepts; the v0.2 section at the end is authoritative where they differ. A compact text format used to show score excerpts to the AI and to receive music back.
It is an interchange format for the AI boundary only. **Users never see or write it.** They select music on the
score (a passage, or empty bars) and the app serialises the selection into this format behind the scenes, then turns the
reply into proposals shown on the notation. The canonical document is the core model; MusicXML stays the
file format. A throwaway prototype parser and MusicXML converter is in `spikes/ai-notation`.

## Why a custom text format
Asking an LLM to read and write raw MusicXML is expensive and fragile (see PLAN.md, design rule 4).
In the prototype, a 4-bar, 4-part excerpt is 391 characters in this notation versus 8,654 in MusicXML (22x larger).
Token counts were not measured; MusicXML's tag-heavy text tends to tokenise worse than characters suggest.

Alternatives considered:

| Option | Verdict |
|---|---|
| Raw MusicXML | Verbose; the model must get `<divisions>`, `<backup>`/`<forward>` and durations exactly right. Rejected. |
| ABC notation | Well known to LLMs and compact, but key-signature-dependent accidentals invite errors, and multi-voice alignment is awkward. |
| LilyPond | Powerful and well known, but its relative-octave mode is a classic LLM error source and the grammar is huge. |
| Humdrum `**kern` | Good vertical alignment, but obscure to LLMs and awkward to write. |
| JSON note lists | Easy to validate but expected to cost several times more tokens (not measured) and hard to read musically. |
| **This format** | Borrows what LLMs already know (scientific pitch, LilyPond-like duration letters), with the following rules. |

## Design rules
1. **Absolute, explicit pitch.** Every note is letter + accidental + octave (`F#4`). No relative octaves.
   Absence of an accidental means natural, regardless of the key signature. The notation always states *sounding* pitch;
   the app decides which accidentals to print. This removes the commonest LLM pitch error.
2. **Measure-major layout.** Each measure lists all voices together, so vertical sonorities are visible
   to the model and the checker, and a range of bars is a natural unit for editing.
3. **Whole measures are checked.** A voice's durations must sum to the time signature (strict by default; see Decisions).
   Errors are reported in a form the model can act on (see Validation).
4. **No IDs in the text.** Notes are addressed by position (`m5.S.3`). The app keeps the position-to-ID mapping for each snapshot
   it sends, so the prompt stays small and stable IDs never reach the model.
5. **Small v1 subset, matching milestone M1.** Anything else is reserved, not improvised.

## Syntax (v0.1)

```
#allegro 0.1
key: C major            // or: G major, Bb major, D minor, F# minor (tonic + major|minor)
time: 4/4
tempo: q=72
parts: S=treble A=treble T=treble8vb B=bass

m1
S: !mf E5q D5q C5q D5q
A: C5q B4q A4q A4q
T: G4q G4q E4q F4q
B: C3q G3q A3q D3q

m2 key=G major time=3/4     // changes take effect from this bar
S: (E5q F5q) G5h
...
```

**Header** (once): `key`, `time`, optional `tempo`, and `parts` (`id=clef`). Clefs: `treble`, `bass`, `alto`, `tenor`,
`treble8vb`, `treble8va`, `percussion`. Part IDs are short labels (`S`, `Vln1`, ...). Comments run from `//` to end of line.

**Measure block:** `m<number>` optionally followed by changes (`key=`, `time=`, `tempo=`, `clef.<part>=`), then one line
per voice: `<part>:` or `<part>.<voice>:` for a second voice in the same staff (`S.2:`). Every part must have a line in every measure
(use a measure rest `Rw` for silence; durations still have to add up).

**Notes:** `<letter><accidental?><octave><duration><dots?><tie?>`

| Part | Values |
|---|---|
| letter | `A`-`G` (upper case) |
| accidental | `#` `##` `b` `bb` `n` (natural, explicit); omitted = natural |
| octave | scientific pitch notation; `C4` is middle C |
| duration | `w` whole, `h` half, `q` quarter, `e` eighth, `s` 16th, `t` 32nd |
| dots | `.` or `..` after the duration letter |
| tie | `~` after the note: ties to the next note of the same pitch (may cross a barline) |

Examples: `E5q`, `Bb3e.`, `F#4h~`, `Rq` (quarter rest), `Rw` (whole rest).

**Chords:** `[C4 E4 G4]q` (shared duration, dots and tie after the bracket: `[C4 E4]h.~`).

**Slurs:** attach `(` to the first note and `)` to the last: `(E5q F5q G5h)`.

**Dynamics:** `!pp !p !mp !mf !f !ff !fp !sfz` and `!cresc`/`!dim` hairpins as standalone tokens, applying from that point.

**Tuplets:** `3:2< D5e E5e F5e >` — `a:n<` opens a group of `a` notes in the time of `n` (3:2, 5:4, 6:4, 2:3, 4:3 supported), `>` closes it. Durations inside are the *written* values; bar sums use the sounding length. Groups cannot nest.

**Articulations** are marks like dynamics, applying to the next event: `!stacc` `!acc` `!ten` `!marc` `!ferm` (fermata); several may combine and are written in that canonical order.

**Reserved for later (do not emit):** grace notes,
repeats, ornaments, pedal, chord symbols.

**Analysis lines (optional, ignored by the score):** `% I  V6  vi  IV` is a harmony annotation line under a measure's voices.
The AI may emit these to justify a proposal; the app stores them as proposal metadata, never as score content.

## Addressing
- Positional address: `m<measure>.<part>[.<voice>].<n>`, where `n` is the 1-based index of the note, chord or rest in that voice
  and measure (dynamics are not counted). Example: `m5.S.3`.
- Ranges: `m5-m8` (inclusive), optionally restricted to parts: `m5-m8:S,A`.
- Every snapshot sent to the AI carries a `snapshot` hash. If the score changes before the reply arrives, the proposal
  is marked **stale** and is rebased or discarded, never applied blindly.

## What the AI receives and returns
Input (user message built by the app):
```
Task: <user request, with selected technique entries from the library>
Selection: m5-m8, parts S,A,T,B
Context (read only): m3-m4 before, m9 after
snapshot: 9c1f...
<notation for the context and selection>
```

Output: a **proposal** as structured JSON (tool call), never free text:
```json
{
  "title": "Deceptive cadence in bars 7-8",
  "explanation": "Resolves the dominant to vi instead of I, delaying the final cadence.",
  "techniques": [{ "id": "cadence.deceptive", "applied": "m7 beat 1: V -> vi" }],
  "ops": [
    { "op": "replace_range", "from": "m7", "to": "m8", "parts": ["S","A","T","B"],
      "notation": "m7\nS: ...\nA: ...\n..." },
    { "op": "set_note", "at": "m6.T.2", "note": "F#4q" },
    { "op": "transpose", "range": "m1-m4:S", "semitones": 3 }
  ]
}
```
v1 operations: `replace_range`, `set_note`, `transpose`. More (`insert`, `delete`, `add_part`) come with M5 as needed.
`replace_range` must restore the same total duration per voice per bar and may not change anything outside the stated range.

## Applying a proposal
1. Parse and validate the notation (syntax, bar durations, known parts, no out-of-range edits).
2. Run the style rule set from the technique library (parallel fifths, ranges, spacing, ...).
3. On failure, return errors to the model for **one** automatic retry; if it fails again, show the user the failure, not a broken proposal.
4. Diff against the snapshot: unchanged notes keep their IDs and show as unchanged, changed or new notes get new IDs and
   are drawn in the proposal's colour. Content the notation cannot represent (e.g. lyrics) attached to unchanged notes is preserved.
5. Accepting applies the diff as one command (one undo step).

## Validation messages (prompt-ready)
Errors mention the bar and voice and say what to do, e.g.
```
m3 S: duration 4.5 beats (quarter=1), expected 4
m3 T: bad token 'H4q'
m3: unknown part 'Q'
m3 B: voice missing
```
(These are real outputs from the prototype.)

## Prototype results (`spikes/ai-notation`)
- The example parses, converts to part-wise MusicXML, loads in Verovio and renders; IDs derived from positions
  (`m1-S-1`, ...) survive into the SVG, confirming the addressing scheme maps to rendered elements.
- 4 bars x 4 parts: 391 chars of notation versus 8,654 of MusicXML.
- Not covered by the prototype: key/time changes mid-score, second voices, serialising the model back to notation, tuplets,
  hairpins, clef changes, and any test with a real LLM.

## Decisions (from review)
1. **Bar-duration rule is strict by default, but configurable.** Real music breaks it (pick-up bars, cadenzas, mixed or
   changing metres, deliberately incomplete bars). The strictness is a validator setting, not a hard-coded rule, so
   irregular bars can be supported later. Not needed now.
2. **Lyrics are pulled forward; other unrepresentable content stays deferred.** The first test piece is an 8-part choral
   work, so lyrics must be supported early (editor in M1; AI-side support as soon as feasible, as part of a **passage
   rework** workflow that rewrites music and text together). Until the notation carries lyrics, `replace_range` preserves
   lyrics on unchanged notes and Prof does not touch them. Ornaments and similar remain later.
   Proposed lyric syntax (v0.2, to design in M1): a syllable in braces after the note, `-` for "word continues",
   `_` for a melisma: `D5h{Glo-} F#5h{ri-} A5q{a} B5q{_}`.
3. **Repeat shorthand (`%`) is acceptable, as long as bars stay independent.** If used, it appears only in text the model
   writes (a saving on output tokens). The app expands each `%` into an ordinary explicit bar when parsing, so
   nothing in the score links the two bars and a later bar can always be varied from an earlier one. The model may also
   say "same as m5 but ...", which is simply a new explicit bar. Whether to enable it is decided with token and
   accuracy data (open question 2 below).

## Open questions
1. **Reading LLM accuracy:** does a model reliably produce bars that add up? Needs the M5 benchmark; a few-shot
   example in the system prompt is the first mitigation.
2. **Repeating material:** use the `%` shorthand or not? Measure token savings against accuracy before enabling it.
3. **Pitch-letter `b` versus note `B`:** `Bb3` is unambiguous because octave digits are mandatory, but models may drop the digit.
   The parser should accept and report this precisely.
4. **Second voices and cross-staff material:** syntax sketched (`S.2:`) but not designed fully.
5. **Empty-bar selections:** how much context to send (preceding and following bars, other parts, harmony so far) and how
   to express "write a melody here" so the reply is constrained to the selected bars.
6. **Round trip:** core model -> notation -> core model must be lossless for the supported subset; add property tests when
   the parser moves into `packages/core`.

## v0.2 (as implemented)
Changes from the v0.1 draft above. The code and its tests are the reference.

- **Voice labels** are `PART`, `PART@STAFF`, optionally `.VOICE`: `S1:`, `PNO@1:`, `PNO@2.2:` (staff numbers 1-based; required for
  parts with more than one staff; voice defaults to 1). Header: `parts: S1=treble PNO@1=treble PNO@2=bass`.
- **Lyrics** are a brace block after the note: `D5h{Glo-}`. One segment per verse separated by `|`; an empty segment means no
  lyric on that verse. Leading `-` means the syllable continues from the previous one, trailing `-` means the word continues, a trailing
  `_` marks a melisma: `{Glo-}` begin, `{-ri-}` middle, `{-a}` end, `{in}` single, `{Lux_}` held. Spaces are not allowed inside.
  Lyrics in the reply are authoritative: omitting them removes them from changed notes.
- **Empty bars** are written as an empty voice line (`S1:`). In a reply, an empty voice line clears that voice in that bar;
  voices not mentioned are left untouched.
- **Header** has `key`, `time`, optional `tempo: q=72`, and `parts`. `m<N>` lines may carry `key=`, `time=`, `tempo=q=` changes when
  serialising, but a reply may not change them (error).
- **Dynamics, hairpins and slurs (added after v0.2):** `!pp !p !mp !mf !f !ff !fff !fp !sfz` and hairpins `!cresc`, `!dim`, `!end` are marks that
  apply to the next event in the voice (`!p (C5h D5h)`). A slur is `(` before its first event and `)` after its last (`(C5h D5h)`);
  one level only. Marks left at the end of a bar are an error. Applying a reply treats a changed or omitted mark as a change.
- **Applying a reply** (`applyNotation`):
  1. Parse; every error is a prompt-ready line (`m3 T1: bad token 'H4q'`).
  2. Everything outside the allowed range of bars or staves is an error ("do not change other bars").
  3. Events are matched by position in each voice and bar. Identical ones keep their ID and produce no command; differing ones are replaced in
     place (same ID, reported as `changed`); extras are inserted (`added`) or deleted (`removed`).
  4. The result must satisfy the bar-duration rule on the touched bars (strict by default, configurable).
  5. Output is a list of commands to apply as one batch (one undo step), plus the diff for drawing the proposal.
- **Tested:** serialise -> parse -> apply on the 8-voice choir fixture produces no commands (a faithful round trip); edits produce a minimal diff;
  undo restores the original; guards reject out-of-range, unknown, duplicate and non-adding-up input; empty-bar filling works.

- **Ornament marks:** `!trill !mord !imord !turn`, plus `!arp` (rolled chord) and `!trem1 !trem2 !trem3` (single-note tremolo, 1-3 slashes). Like other marks they apply to the next event.
- **Cross-staff:** `!staff1` / `!staff2` before a note draws it on that staff of the same instrument (for example a right-hand note on the bass staff). The note stays in its own staff's line for bar-length purposes, and the mark must name the other staff.
- **Phrase slurs (second level):** `(2` before an event and `)2` after one mark an outer slur over note slurs: `(2(C5q D5q) (E5q F5q))2`. The inner slur uses plain `(` and `)`; two levels are supported.
