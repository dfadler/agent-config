---
name: test-quality
description: |
  Checklist for reviewing test changes: finds tests that would pass on broken code,
  loosened or skipped assertions, and coupling to internals. Use when reviewing
  `*.test.*` changes, asked "are these tests any good", or after tests were written or
  made to pass. Returns findings with the edit that would break each test. Not for
  writing tests (`test-conventions`), flaky runs (`flaky-tests`) or Vitest config.
metadata:
  version: "1.0.0"
---

# Reviewing test quality

## Contract

- **Input:** a diff path, or test file paths plus the production files they cover.
- **Output:** at most 40 lines in total: the `Detected:` line, the findings, the `Not run:` line and the count line.
- **Does not:** edit files, run tests, write new tests or judge flakiness.

A passing test proves nothing until it can fail. Review each new or changed test by
asking what edit to the production code would turn it red.

## Steps

1. Ensure the scope is listed: the test files, and the production file each one covers.
2. Ensure detection ran (see Detection) and print the `Detected:` line first.
3. Check every new or changed test against the checks in the Checks table, in order. A test
   is new or changed when `git diff` against the PR base lists it, or when the user supplies its
   path as a new test (an untracked file does not appear in `git diff`).
4. For each test, name the one edit that would break it, described for the caller to run
   (`testing-sabotage-check`). A test with no such edit is a finding.
5. Replace any finding that an installed lint rule already reports with a `lint covers: <rule>` line (see Lint coverage).
6. Finish on the count line.

## Detection

Read the nearest `package.json` to the test file, then the workspace root `package.json`
and `pnpm-workspace.yaml`. Record each of: `vitest` or `jest`, `@testing-library/react`,
`@testing-library/user-event`, `msw`, `eslint-plugin-testing-library`,
`eslint-plugin-vitest`, `fast-check`, and any `@stryker-mutator/*`.

Recommend a practice only when its package is present. With `msw` absent, report a
hand-mocked fetch as a finding about what the mock hides and write the rewrite against
the mock style the repo already uses.

## Checks

Ids point to documented positions. Open `references/checks.md` when a finding needs the
long form, an example or the evidence.

| Check | Finding when | Ids |
|---|---|---|
| `no-fail` | A test has no assertion, asserts a constant against itself, or asserts only on the mock it configured | DODDS-018, POCOCK-041 |
| `loosened` | An assertion was deleted, weakened (exact value to `toBeTruthy`) or edited without a reason; `.skip`, `.only`, `xit` or a lowered threshold was added | OSMANI-046, OSMANI-052 |
| `fits-code` | The test passes only because it mirrors one implementation (copied formula, snapshot regenerated from the output) | OSMANI-052, TAN-035 |
| `coupled` | The test asserts internal state, a private helper, an internal call count or a state variable name, and would fail on a rename that keeps behaviour | DODDS-013, BECK-033, POCOCK-040, MARTIN-041 |
| `masked` | A negative case has several reasons to fail, or a `waitFor` holds several assertions or side effects | DODDS-019, DODDS-025 |
| `vacuous-snapshot` | A large or regenerated snapshot is the only assertion | DODDS-020 (contested) |

Advisory findings carry the label `contested` and are listed after all other findings:
shallow rendering (DODDS-012), `getByTestId` where a role or label query exists
(DODDS-023), large snapshots (DODDS-020), and mock-heavy tests (DODDS-011). Their
sources disagree with other documented positions (see `Disagreement` under Output), and
DODDS-012 assumes Enzyme shallow rendering.

Positions on test shape and mock policy differ across authors: one favours integration
tests with few mocks, others favour layered tests with doubles at significant
boundaries. Report only what the code shows (the test cannot fail) and mark the rest
`contested`.

## Lint coverage

A finding is replaced by the line `lint covers: <rule> (<file>:<line>)` only when the lint config names that
rule explicitly with severity `error` or `warn` (a rule set to `off` does not count) and the same rule
appears in the row of the Lint rules table in `references/checks.md` that describes that finding. Rows are
keyed by finding, so a shared check label such as `loosened` does not make a rule cover every `loosened`
finding. `<file>:<line>` is the
config line that names the rule. When a rule covers a finding, print the `lint covers:` line and no
finding line for that finding; other findings on the same test stay. A config that extends a preset by name and
cannot be expanded by `Read` gives `lint covers: unknown`, and the finding stays, with `lint covers: unknown (<preset>)` added after it.

## Output

Line 1: `Detected: runner=<vitest|jest|unknown>; rtl=<present|absent>; user-event=<present|absent>; msw=<present|absent>; lint plugins=<names|none>`

Then one line per finding:

`<file>:<line> <check> <why it would pass on broken code>. Rewrite: <behaviour-level rewrite> (<ids>)`

Add `contested` after the check name for an advisory finding. Add
`Disagreement: DM02 <one clause>` only when a finding rests on mock or test-shape policy.

Second to last line: `Not run: sabotage edits are for the caller`.

Last line: `Would fail if code broke: <n> of <m> new tests`. `m` is the number of new or
changed tests you reviewed. `n` is the number of those tests for which you named a breaking
edit after reading the production code.

Zero findings is a valid result: print the `Detected:` line, `no findings`, the `Not run:`
line and the count line.
