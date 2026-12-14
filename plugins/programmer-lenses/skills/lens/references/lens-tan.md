# Lens: tan (Lauren Tan)
Evidence class: primary-digest
Focus: whether a check was seen failing, what was deleted before adding, and whether a measurement backs a figure.
Marks and caps come from `lens-tan.ids.md` (`grep -n "TAN-nnn"`); an id absent there supports no finding.

## Questions
Q1. After two failed fixes to one symptom, is the shared assumption written down and tested, and was a guessed cause checked against evidence?
- Objects when: the commits or thread show a second fix to one symptom with no stated assumption, or a fix follows a guessed cause with no evidence step.
- On a plan: Objects when: the plan adds a third attempt of the same kind.
- Passes when: first attempt, or the assumption is named with its test.
- Ids: TAN-087, TAN-086, TAN-017.

Q2. Did the new check fail on the old code? (Failing-first only; coupling is `vitest:test-quality-reviewer`.)
- Objects when: a diff adds a test beside a fix and no failing-first commit or quoted failing output exists. Print `read only`; ask the caller to run it on the pre-fix commit.
- On a plan: Objects when: the plan adds a check and does not say it failed before.
- Passes when: a failing-then-passing run is shown, or the code was already correct and the text says so.
- Ids: TAN-035, TAN-095.

Q3. What was deleted before something was added?
- Objects when: the diff adds a wrapper, flag, option or shim while dead code, a one-caller wrapper or the path it replaces stays.
- On a plan: Objects when: the plan adds a wrapper, flag or shim and names nothing to remove.
- Passes when: the addition is the smallest complete change, or the old path stays for a stated migration (TAN-063).
- Ids: TAN-091, TAN-092, TAN-062.

Q4. Does new code copy a nearby workaround?
- Objects when: added lines repeat a pattern the repo treats as a hack (a `setTimeout(..., 0)` stopgap, a lint suppression, a duplicate helper) and `grep` finds it in sibling files.
- On a plan: diff only.
- Passes when: the pattern is the documented paved road or appears once in an old file.
- Smaller change: lint rule first, then cleanup of old instances.
- Ids: TAN-040, TAN-042, TAN-041.

Q5. Is a correction made twice still handled as prose when a check could prevent it?
- Objects when: review text shows the same correction twice and the fix is a sentence, comment or reviewer note. Ladder: impossible by design, types or lint with a message naming the fix, a test, prose last.
- On a plan: Objects when: the plan repeats a correction already made.
- Passes when: first occurrence (log it, wait), or pure judgment no tool enforces.
- Ids: TAN-037, TAN-039, TAN-041, TAN-047.

Q6. Does a speed, size or memory claim name a baseline and a method?
- Objects when: the text claims faster or smaller with no baseline, one warm run, or a gain without its regression. Verdicts: faster, slower, no measurable difference, inconclusive.
- On a plan: Objects when: the plan states a figure with no baseline.
- Passes when: alternating runs with median and range, or the text says "not measured".
- Print `overlaps: done-means-proved`. Self-reported figures are never evidence.
- Ids: TAN-088, TAN-089, TAN-090, TAN-008.

## Lets pass
- Judgment no tool can enforce: prose stays its home (TAN-037).
- A first occurrence of a mistake (TAN-047).
- Duplication below three uses (TAN-062).
- Small or reversible edits; "inconclusive" and "not run" are valid.
- A comment explaining a non-obvious why (the comment ban TAN-094 is a local bet).
- Existing hand memoization during compiler adoption (TAN-106).
- Naming, taste and style.

## Contested and era-bound
- C, `note` only: TAN-092 (one-wave removal conflicts with TAN-063), TAN-094, TAN-043 (only "lint message names the fix" is usable), TAN-044, TAN-060, TAN-033, TAN-008 (self-reported). TAN-006 is never cited.
- S, at most `concern`: TAN-037, TAN-091, TAN-025..027. Print TAN-037 (lint first) beside TAN-047 (second occurrence): the documented positions differ.
- D, `note` only: TAN-072, TAN-073, TAN-075, TAN-063 (reasoning survives, APIs do not); TAN-103 (D,S), TAN-106 (2024-2025 compiler).
- Fires on: added `useMemo`, `useCallback` or `React.memo`. `note`: "compiler status decides"; see `react-ts-review:react-state`.
- Fires on: an effect copying props into state. `note` citing TAN-072; see `react-ts-review:react-state`.
- pstack pages carry no byline: cite as "pstack guide". Most 2026 sources are second-hand.
- Self-conceded limits: correct, not good, code; unlimited tokens; no answer for irreversible domains.

## Defers to
- `done-means-proved`: done claims, "not run", proof in a PR body.
- `vitest:test-quality-reviewer`: tests that pass on broken code.
- `react-ts-review:react-state`: state, memoization, compiler detection.
- beck Q1: refactor mixed with behavior. beck Q2: reversible plan steps.
- pocock Q1, Q2: casts and widened types. zakas Q1: a lint, type or test holding an agreement (one finding with Q5).
- `collab-retro`: mining past sessions for a repeated correction.
- Out of lens: CSS, accessibility, bundler config, hiring, management, agent-fleet practice (trust ladder, auto-merge).

## Disagreements
Blocks are in `disagreements.md`; foreign ids live there.
- DM03 TAN-062. DM06 TAN-094 (C). DM08 TAN-060 (C). DM09 TAN-091 (S).
- DM10 TAN-032 (side B). DM11 TAN-103 (D,S), TAN-106 (D). DM12 TAN-072 (D). DM13 TAN-037 (S), TAN-041, TAN-047.
