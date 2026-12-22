---
name: test-quality
description: |
  ALWAYS invoke this skill first when asked to review, critique or sanity-check existing
  tests, even when the reply is only a list of problems. Checklist for reviewing test
  changes: finds tests that would pass on broken code, loosened or skipped assertions, and
  coupling to internals. Use when reviewing `*.test.*` files or changes, asked "are these
  tests any good" or "would these tests catch a broken X", or after tests were written or
  made to pass. Returns findings with the edit that would break each test. Not for
  writing tests (`test-conventions`), flaky runs (`flaky-tests`) or Vitest config.
metadata:
  version: "1.1.0"
---

# Reviewing test quality

## Contract

- **Input:** a diff path, or test file paths plus the production files they cover.
- **Output:** at most 40 lines in total, counting every line printed (see Output).
- **Does not:** edit files, run tests, write new tests or judge flakiness.

A passing test proves nothing until it can fail. Review each new or changed test by
asking what edit to the production code would turn it red.

## Steps

1. List the test files, and the production file each one covers. A test with no production
   file you can find gets the finding text `production file not found` in place of a breaking
   edit and does not count toward `n`.
2. Run detection (see Detection) and print the `Detected:` line first.
3. Check every new or changed test against the Checks table, in order. A test is new or
   changed when the input diff lists it, or when the user supplies its path as a new test (an
   untracked file does not appear in `git diff`). With no diff file and Bash available, list
   them with `git diff --name-only <base>`, where `<base>` is the output of
   `git merge-base origin/main HEAD`, or of `git merge-base origin/master HEAD` when the
   repository has no `origin/main`. If neither command succeeds and the user supplied no test
   paths, stop and ask for a diff file; `git diff` with no base lists only uncommitted changes
   and omits committed tests. Supplied paths set the review scope without a diff.
4. For each test, name the one edit that would break it, described for the caller to apply,
   run and revert. A test with no such edit is a finding.
5. When `Detected:` lists lint plugins, Glob for `eslint.config.{js,mjs,cjs,ts}` and
   `.eslintrc*` from the test file's directory up, read the nearest one, then read Lint rules
   in `references/checks.md`. Replace a finding with a `lint covers:` line only for a rule
   that config names. A plugin in `package.json` is not a rule. A config you cannot expand
   gives `lint covers: unknown (<preset>)` and the finding stays.
6. Finish on the count line.

## Detection

Record each of these: `vitest` or `jest`, `@testing-library/react`,
`@testing-library/user-event`, `msw`, `eslint-plugin-testing-library`,
`eslint-plugin-vitest`. A package is `present` when any of these finds it, in this order:

1. The test file or its production file imports it (Grep the import).
2. The nearest `package.json`, the workspace root `package.json` or `pnpm-workspace.yaml`
   declares it, including a `catalog:` entry.
3. `node_modules/<pkg>/package.json` exists in any ancestor directory of the test file (Glob).

It is `absent` when step 2 read a `package.json` (or `pnpm-workspace.yaml`) that does not
declare it, and steps 1 and 3 found nothing. It is `unknown` only when there is no
declared-deps file to read and no `node_modules` directory (dependencies not installed).
A rewrite uses a library only when `Detected:` shows it `present`. For a package that is
`absent` or `unknown`, write the rewrite in the style the repo already uses. With `msw`
absent, report a hand-mocked fetch as a `mock-heavy` finding about what the mock hides, and
keep the rewrite on the stub: do not name `msw` as an option, even as "if you add it".

## Checks

Open `references/checks.md` when a finding needs the long form, an example or the evidence.
`Advisory` is `yes` for a check whose finding carries `contested`: print it after every
non-advisory finding.

| Check | Finding when | Advisory | Ids |
|---|---|---|---|
| `no-fail` | A test has no assertion, asserts a constant against itself, or asserts only on the mock it configured | no | none in the corpus |
| `loosened` | An assertion was deleted, weakened (exact value to `toBeTruthy`) or edited without a reason; `.skip`, `.only`, `xit` or a lowered threshold was added | no | OSMANI-046, OSMANI-052 |
| `fits-code` | The test passes only because it mirrors one implementation (copied formula, snapshot regenerated from the output) | no | OSMANI-052, TAN-035 |
| `coupled` | The test asserts internal state, a private helper, an internal call count or a state variable name, and would fail on a rename that keeps behaviour | no | DODDS-013, BECK-033, POCOCK-040, MARTIN-041 |
| `masked` | A negative case has several reasons to fail, or a `waitFor` holds several assertions or side effects | no | none in the corpus |
| `vacuous-snapshot` | A large or regenerated snapshot is the only assertion | yes | DODDS-020 |
| `shallow` | The test renders shallowly (an Enzyme-era practice) | yes | DODDS-012 |
| `test-id` | An element is found by test id, CSS class, element index or `container.querySelector` where a role, label or text query exists | yes | DODDS-023 |
| `mock-heavy` | A test mocks internal collaborators or a network call that the repo's own mock tooling could intercept | yes | DODDS-011 |

Report only what the code shows (the test cannot fail) as a non-advisory finding. Sources
disagree on test shape and mock policy, so the four advisory checks never rise above
`contested`.

## Output

Line 1: `Detected: runner=<vitest|jest|unknown>; rtl=<present|absent|unknown>; user-event=<present|absent|unknown>; msw=<present|absent|unknown>; lint plugins=<names|none>`

Then one line per finding, non-advisory first, advisory last:

`<file>:<line> <check> <why it would pass on broken code>. Rewrite: <behaviour-level rewrite> (<ids>)`

Add `contested` after the check name for an advisory finding. After a `mock-heavy` finding
add `Disagreement: DM02 <one clause>` (the dispute is in `references/checks.md`). A finding a
lint rule covers prints as `lint covers: <rule> (<file>:<line>)` instead of its finding line.

If the output would pass 40 lines, drop findings from the end of the list (advisory first)
and print `+<k> more findings not shown` in their place, so the total stays at 40.

Second to last line: `Not run: sabotage edits are for the caller`.

Last line: `Breaking edit named: <n> of <m> new tests`. `m` is the number of new or changed tests
you reviewed. `n` is the number of those tests for which you named a breaking edit after
reading the production code. It counts edits named, not tests confirmed to fail: the caller
confirms by applying each edit, running the test and reverting the edit.

Zero findings is a valid result: print the `Detected:` line, `no findings`, the `Not run:`
line and the count line.
