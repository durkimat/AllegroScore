# Library on/off benchmark

Same 10 tasks, 2 runs each, per condition, on `gemini-3.5-flash-lite` (fast tier, no escalation). "On" grounds Prof in the technique library; "off" (`grounding:false`) does not. Cap was 45 requests per condition.

| | library on | library off |
|---|---|---|
| runs that worked | 19/20 | 20/20 |
| worked on first call | 17 | 18 |
| proposals returned | 28 | 35 |
| repaired by rules engine | 6 | 4 |
| rejected | 1 | 1 |
| citations of techniques not in the library | 0 | 15 |
| requests | 23 | 24 |
| prompt tokens | 55,761 | 25,874 |
| completion tokens | 5,522 | 6,303 |

## What it shows

- **Citations are the clear difference.** With the library, Prof cited no technique that does not exist. Without it, 15 citations were made up (it has no list to cite from). This is the grounding doing its job.
- **Success rate did not improve.** On was 19/20 against 20/20 off. The one "on" failure (task 7, suspension) was a bar-length error (6 beats, expected 4) in the model's own notation, not a library problem. With 2 runs per task this is noise-level; it is not evidence the library hurts or helps.
- **The library costs about 2x the prompt tokens** (about 2,400 against 1,100 per run).
- **Repairs were slightly higher with the library** (6 against 4), which is within noise.

## Limits

20 runs per condition, one small model, scoring by "did it produce a valid proposal". It does not measure whether the music is better. That needs the listening tests or a reviewer. Treat the citation result as solid and the success-rate comparison as inconclusive.
