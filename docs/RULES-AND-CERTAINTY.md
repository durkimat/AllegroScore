# Rules, certainty and style

How the theory checks work, how we say how much to trust each one, and how it grows (more rules, expert review, learned rules).

## The idea
- A **rule** is a deterministic check over the score (for example "no parallel fifths"). It has **code** (a function) and **knowledge** (data: what it says, where it comes from, who reviewed it, which styles it applies to).
- Each rule has a **certainty level** *derived* from its knowledge, so trust changes by editing data, never code.
- Each rule says **which styles it applies to and how firmly** (a rule, a guideline, or only a tendency). The score has a **style**, so Prof and the checker know the context.
- The **user** chooses the minimum trust they are happy with and can override any rule (off, note, warning, error).

## Certainty levels (`certaintyLevel` in `packages/core/src/knowledge.ts`)
| Level | Name | Derived from |
|---|---|---|
| 0 | Experimental | A heuristic, or something learned from data, with no citation or review. |
| 1 | Recognised theory (draft) | Established theory written up by us; no external citation, no expert review. **All current rules are here (or 0).** |
| 2 | Documented | At least one external source (treatise, textbook, study, or a corpus analysis). |
| 3 | Reviewed | An expert has reviewed it (verdict "changes" or "approve"). |
| 4 | Approved | An expert has approved it. |
A rejection alone does not promote. **Promotion is data:** add a `reviews` entry (reviewer, qualification, date, verdict, comment) or a `sources` entry to the rule's JSON file in `packages/core/src/rules/meta/`; the level changes the next time the app starts. The same scale applies to techniques (`techniqueLevel`).
The default setting is level 1 (recognised theory); experimental rules are held back unless the user lowers it. Asking for level 3 or 4 holds back every rule until a reviewer has signed some off, and the settings screen says so.

## Style and applicability
- Styles form a small hierarchy (`STYLES`): `baroque`, `classical`, `romantic` and `chorale` sit under `common-practice`; `renaissance`, `modern`, `jazz`, `popular`, `free` sit under `any`. A rule listing `common-practice` applies to baroque; the most specific entry wins.
- A rule's `applies` list gives, per style, a **strength**: `rule` (a firm requirement; reported as an error), `guideline` (a warning), `tendency` (a note, "info"). A style not listed means the rule does **not apply** there (parallel fifths do not apply in jazz).
- An entry can also change **parameters** for that style (for example voice ranges are strict in chorale writing and looser in general common practice).
- The score carries a style (`Score.style`, saved in the MusicXML file); it defaults to common practice. Strengths per style in the current rule files are the author's draft judgement and are exactly what a reviewer should confirm or change.

## What the user controls (`RuleSettings`)
`minLevel` (how much trust is required) and per-rule `overrides` (`default`, `off`, `info`, `warning`, `error`). An explicit override wins over style and threshold. Settings are kept in the browser. The Checks dialog (Prof panel, "Style · Checks…") shows every rule with its level, whether it is in use and why.

## What Prof is told and what it must do
Every request carries the **style**, the **checks in force** (with strength and trust), the checks that **do not apply** in this style (so Prof does not try to satisfy them), and those **held back** as not yet trusted. Techniques offered are chosen by the request, by problems already present, and by style (techniques that do not fit the style are left out). Each option is checked and only problems it *introduces* count; errors trigger one retry; cited techniques must exist in the library; and each card shows the computed results with trust and strength.

## The built-in rules (all level 1 drafts except where noted)

Voice-leading and range: parallel fifths/octaves, hidden fifths/octaves (outer voices), voice range, voice spacing, voice crossing, awkward leaps, static line (experimental, level 0).

**Doubling.** In choral writing two voices often sing the same line in unison or octaves on purpose. A unison or octave that two lines keep moving together for several moves in a row (default 3, the rule's `doublingRun` setting; 0 turns this off) is reported once, as a warning that says "double each other in octaves for N notes. Fine if you mean it as a doubling", so the composer can accept it or change it. A shorter stretch is still reported as parallel octaves, and parallel fifths are never treated as a doubling.

**Which lines are compared.** The pair rules (parallels, hidden perfects, crossing, spacing, suspension resolution) compare *independent* lines only: the two staves of one instrument (a piano's hands, an organ's manuals) are not compared with each other, and a sung part is not compared with an instrument (an accompaniment doubles and supports the voices on purpose). Two different instruments are still compared with each other, and every pair of sung parts is. "The outer voices" means the highest and lowest sung parts when there are two or more.

Tonal behaviour (added with the key in force at each bar):
- **Leading tone**: a leading tone that leaps away is flagged. Allowed: up to the tonic, stepping down (passing), ending on it, or an inner voice dropping a third to the dominant. Not applied in modal (Renaissance) music.
- **Doubled leading tone**: two voices on the leading tone together.
- **Suspension resolution** (reported once for each held note, naming everything it clashes with): a note held or tied over a change in another voice on a strong beat that clashes with it must then resolve down by step. Weak-beat dissonance (passing and neighbour notes) is not judged. This is a heuristic with no chord analysis, so a held pedal note that is meant to move elsewhere can be flagged; it is a guideline, not a rule.

Piano playability (only for two-stave piano, electric piano, harpsichord and celesta parts, in every style; a score without one does not list them):
- **Hand stretch**: up to an octave is fine, including lines of octaves. A ninth or tenth is a note; wider is an error. Notes still held count; rolled chords are judged more leniently. The comfortable reach can be raised in the Checks dialog.
- **Notes per hand**: five is a note, six is an error.
- **Fast jumps**: more than an octave in under 0.25 s, or two octaves in under 0.5 s (our estimate).
- **Fast repeated notes**: eight or more strikes in a row faster than 8 a second (single notes) or 6 a second (chords) (our estimate).
- **Long fast runs**: sixteen or more notes in a row faster than 10 a second is a warning (our estimate).
- **Hands in each other's way**: both hands on one key is a warning; crossing is a note.
The limits for jumps, repeats and runs have not been reviewed by a pianist. Not checked: pedalling, fingering, black-key shapes, how hard a passage is overall.

The advice notes (not rules) also mention a piano hand that repeats one broken-chord pattern (same rhythm and shape) for eight bars or more.

Not yet: seventh-chord resolution, unprepared accented dissonance, cadence detection and chord analysis. Those need harmonic analysis, which is the next engine step.

## Extending the engine
- **A new rule** = a JSON metadata file in `rules/meta/` (id, names, evidence, `applies`, parameter specs) plus one registered check function `(ctx, cfg) => void`. The context supplies the lines, pairs of lines and their motions, and `report(...)`, so a rule is small. Registering is validated (`validateRuleMeta`); rules can also be added on top of the default registry at runtime (`new RuleRegistry([...DEFAULT_REGISTRY.list(), mine])`), which is how future packages or per-user rules plug in.
- **New styles** are added to `STYLES`; **new certainty evidence** (such as corpus statistics) fits the existing `Evidence` shape.
- **Learned rules (later):** an analysis step reads scores, measures how often a pattern holds in a corpus (`CorpusEvidence`: corpus, cases, exceptions) and proposes a rule with `basis: "learned"`. It starts at level 0 or 2 (if a corpus is cited) and a human can describe its musical impact and promote it exactly like any other rule. Patterns with no explanation are flagged for an expert to describe. Nothing about the current design needs to change for this.
- **Same pipeline for techniques:** a technique's constraints name rule IDs, so promoting a rule also raises the trust of the technique that depends on it (to be surfaced in the UI later).

## Rules for working on rules
1. Never present a rule as authoritative above its level; always show level and strength next to results.
2. A rule needs metadata with an honest `evidence` block before it ships. Mark anything uncited as level 0 or 1.
3. Style applicability is part of the rule, not an afterthought: say where it does *not* apply.
4. Tests: every rule has positive and negative cases, and a registry/resolution test covers its level, style and parameters.

## Checking your own music, and Tidy (no AI)
The Prof panel has a **Problems** section: the same rules engine that checks every Prof option, run on your own music, instantly and for free. It shows how many errors and warnings there are (for the whole score or the selection, at the style and trust level you have chosen), lists each in plain words with the parts, bar and theory term (`packages/app/src/plain.ts`; the engine's own messages are unchanged), selects where it is when you click it, and gives a short reason ("Why?") with the rule's full text behind it. The bars are marked under the staff (red for an error, amber for a warning; hover for the message), and the marks can be switched off. **Suggest fixes** ("Tidy") fixes what it can without a model: it moves the notes involved in rule errors a step or two in the key where that leaves fewer errors (lower lines first, so the top line is left alone where possible; tied notes are never moved), and offers the result as a proposal to preview, accept or reject. It says what it fixed and what is left. Warnings, such as a doubling, are left for you to decide.
