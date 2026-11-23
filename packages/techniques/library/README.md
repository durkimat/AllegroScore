# Technique library

One JSON file per technique (see `../src/schema.ts` for the fields and `../src/validate.ts` for the rules enforced on every entry).

**Status of the current entries: all `draft`.** They are original wording from standard common-practice theory, written as seed content to
exercise the schema, validation, retrieval and Prof. They have **not** been cross-checked against published sources or reviewed by a music
theorist, so nothing here should be presented to users as authoritative until it reaches `reviewed` or `approved`.

Adding an entry: create `library/<id>.json`, add it to `src/library.ts`, run `npm test` (the library validator checks IDs, sources and licences,
prerequisites, rule references, and that every example parses).
