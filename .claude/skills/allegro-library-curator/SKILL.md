---
name: allegro-library-curator
description: Check, correct or add entries in the AllegroScore technique library (packages/techniques/library/*.json) against open sources such as Open Music Theory and Rubin's Music Composition and Theory, keeping provenance honest. Use when asked to source-check library entries, add a technique, fix an entry's example, or review what the library covers.
---

# Curating the technique library

Entries are JSON files in `packages/techniques/library/` (schema: `packages/techniques/src/schema.ts`). Most are drafts written from standard theory. The library is the product's differentiator, so what an entry says, and what it claims as its source, must be true.

## Rules that never bend
- Ideas and topic lists only: keep **our own wording**. Open Music Theory is CC BY-SA and Rubin's book is CC BY 4.0: cite them as `use: "reference"`, never copy sentences. Run `python3 -I tools/sources/verify.py` after editing; it flags any 9-word overlap with the sources and checks every cited chapter exists locally.
- **Only cite a source you actually read** for that entry. If the sources only mention the topic in passing, leave the entry's sources unchanged and say it is unchecked. "Unchecked" is an honest answer.
- Never claim review by a music theorist. Status stays `draft` until a person with that expertise reviews it.
- Never copy bars from a published piece into an example. Examples are short written-for-purpose passages.
- A statistic or claim about "Prof's pieces", listeners or a corpus needs its own evidence; do not leave unsupported figures in an entry.

## Getting the sources (they are not in the repository)
`tools/sources/` rebuilds local text copies in `~/.cache/allegro-sources/`: `fetch.sh` (Open Music Theory chapters, fetched from the Internet Archive copy, one request a second), `totext.py` (HTML to text and an index), and the Rubin PDF text via pypdf. The live Open Music Theory site refuses automated fetching. Keep downloads out of `/tmp` (it is cleared on restart).

## Checking one entry
1. Find the matching chapter (`omt/index.txt`, Grep) and READ it. Compare description, whenToUse, howToApply, impact and each example's commentary.
2. Fix what is wrong: overstated rules ("always", "never"), wrong note names or chord spellings, examples whose notes contradict their commentary, misdefined terms. Previous passes found many such errors, including examples that broke the rule they teach.
3. Run the example through the engine: `npx vitest run packages/techniques` (examples must parse; "good" examples must pass the entry's own checks; "bad" ones must break one; anything listed in `detects` must be recognised). The engine checks voice parts that split into chords along their top and bottom notes; instrument parts with chords are not checked.
4. Edit the `sources` array: change the `original` citation to say it was checked and corrected on the date, and add a `textbook` source with `licence: "cc-by-sa"` (or `"cc-by"` for Rubin), `use: "reference"`, the chapter title, url, and one sentence of your own about what the chapter says. Set `updatedAt`.
5. `node tools/update-library-index.mjs`, then `npm run lint && npm run typecheck && npm test` must pass before you commit.

## Adding an entry
Use `tools/techgen.mjs` (see `tools/new-techniques-*.mjs` for the shape) so every entry has examples that parse. Give it prerequisites and related ids that exist, honest `levels`, and `asked-as` phrases in `packages/techniques/src/asked-as.ts` (everyday wording of when a composer needs it; never copy a test query into it: the "fresh" retrieval set guards against that).
