# Test-quality checks: long form

Open this file from `test-quality` when a finding needs the full test, the rewrite or the
evidence. Each check lists what to look for, the question to ask, a placeholder example
and the documented positions behind it. Ids are in the `programmer-lenses` plugin:
`skills/lens/references/lens-<name>.ids.md` (grep the id) and `disagreements.md`.
Which checks are advisory is in the Checks table in `SKILL.md`.

## no-fail: the test cannot go red

Property: no edit to the production code changes the test's result.

Look for (examples, not exhaustive):

- A test body with no `expect`, or an `expect(x)` with no matcher.
- `expect(<constant>).toBe(<same constant>)`, or a value computed by the test itself.
- An assertion on a mock the test configured: `mockFn.mockReturnValue(1)` followed by
  `expect(mockFn()).toBe(1)`.
- A stub of the unit under test inside its own test.

Ask: which one-line edit to `<ProductionFile>` turns this red? Name it, for example "return
`0` from `calculateTotal`" or "remove the `disabled` attribute from `<SubmitButton>`".
Describe the edit; the caller applies it, runs the test, confirms it fails and reverts the
edit (TAN-035: a check must be shown failing on the old version).

Rewrite: assert on the value or output the production code produces, with the mock at the
edge of the system and the unit under test real.

## loosened: a check was weakened to get green

Property: the diff makes an existing check easier to pass.

Look for:

- A deleted `expect`, or a changed expected value with no stated reason.
- An exact matcher replaced by `toBeTruthy`, `toBeDefined`, `expect.anything()` or
  `toMatchObject` with fewer keys.
- `.skip`, `.only`, `xit`, `xdescribe`, `.todo` added to an existing test.
- A lowered coverage threshold, a widened coverage `exclude`, or a removed test file.

Ask: does the diff or the commit text say why the old expectation was wrong?
Passes when each such edit states the reason (OSMANI-046: read test changes more closely
than code changes). A test changed in the same diff as the production code it covers
merits a second read for `fits-code` (OSMANI-052: the author of a change should not also be
the one who makes its tests pass).

Rewrite: restore the original expectation and fix the production code, or record in the
change why the old expectation described wrong behaviour.

## fits-code: the test mirrors the implementation

Property: the expected value comes from the code under test, not from the requirement.

Look for: a formula copied from the implementation into the assertion, a snapshot
regenerated from the new output with no review of the diff, an expected value pasted from
a failing run. A new test added with a fix should have failed on the code before the fix
(TAN-035). A diff with no statement that it did is not a finding by itself: the breaking
edit from step 4 is the check.

Ask: what would the caller see if this test ran against the pre-fix code? Describe the
check for the caller to run; the reviewer cannot run it.

## coupled: the test breaks on a rename that keeps behaviour

Property: the assertion names something a user or caller of the public interface cannot
see.

Look for:

- Assertions on component state, instance methods, hook internals or a state variable
  name (DODDS-013: two failures, a refactor that keeps behaviour breaks the test, and a
  broken app keeps the test green).
- `toHaveBeenCalledWith` on an own-module helper, or `vi.mock` of a sibling module
  (BECK-033: good tests change result when behaviour changes, not when structure changes;
  POCOCK-040: a test that breaks on an internal rename with no behaviour change is a
  warning sign).
- One test file per production class that mirrors its methods (MARTIN-041).

Ask: if `<internalName>` were renamed with no behaviour change, would this test fail?
If yes, give the path and the public-interface twin that would survive.

Rewrite: render or call the public entry point, assert on role, label, text or return
value. Place a mock only where a real collaborator is hard to use (BECK-033); then check
whether another feedback loop covers the same risk.

Passes: a test that queries by role with an accessible name and asserts visible output.

## masked: a failure hides behind another

Property: the test can fail for a reason other than the one it names.

Look for: a negative case that breaks several rules at once, so one rule's check masks the
others; a `waitFor` callback with several assertions, a side effect or a snapshot, or an
empty callback. The corpus has no id for this check.

Rewrite: one violated rule per negative case; one assertion per `waitFor`, or `await
find*`.

## Advisory checks

Each of these prints with `contested`, after every non-advisory finding. A source argues
for each position and another documented position argues against it.

| Check | Finding when | Why advisory |
|---|---|---|
| `vacuous-snapshot` | A large or regenerated snapshot is the only assertion, or a snapshot diff nobody reviews | DODDS-020 accepts a small, reviewed snapshot as an intentional assertion, so a small snapshot is not a finding |
| `shallow` | Shallow rendering | DODDS-012 was written for the Enzyme and class-component era; readers defend it for speed and isolation |
| `test-id` | `getByTestId`, CSS class or element-index selectors, or `container.querySelector` where a role, label or text query exists | DODDS-023 is a default for query order, not a ban; a test id is the documented escape hatch |
| `mock-heavy` | A test mocks internal collaborators or a call the repo's mock tooling could intercept | DODDS-011: the author mocks at the network edge himself, and other documented positions place doubles at significant boundaries |

### Disagreement: DM02

Test shape and mock policy are entry DM02 in `disagreements.md` of `programmer-lenses`:
one side favours integration tests with few mocks (DODDS-003, DODDS-004, DODDS-011), the
other layered tests with doubles at significant boundaries (MARTIN-046, FOWLER-053). Print
`Disagreement: DM02 <one clause>` after a `mock-heavy` finding. Agreed by all sides: tests
assert behaviour, not implementation (DODDS-013, BECK-033, POCOCK-040, MARTIN-041).

## Lint rules

Replace a finding with the line `lint covers: <rule> (<file>:<line>)` and print no finding
line for it, only when all of these hold:

1. The lint config names the rule explicitly with severity `error` or `warn` (`off` does not
   count). Find the config with Glob: `eslint.config.{js,mjs,cjs,ts}` and `.eslintrc*`,
   from the test file's directory up to the workspace root; the nearest match is the config.
2. The rule appears in the row of the table below for that finding. Rows are keyed by
   finding, so a rule listed for one check does not cover another finding of the same check.
3. The rule's documented purpose matches. Read its page under
   `node_modules/<plugin>/docs/rules/` when it exists.

`<file>:<line>` is the config line that names the rule. Other findings on the same test stay.

A config that extends a preset by name (`plugin:testing-library/react`,
`plugin:vitest/recommended`, a shared config package) and that `Read` cannot expand gives
`lint covers: unknown (<preset>)`, printed after the finding, which stays.

Rule names are listed in the plugin docs:
[eslint-plugin-testing-library](https://github.com/testing-library/eslint-plugin-testing-library)
and [eslint-plugin-vitest](https://github.com/vitest-dev/eslint-plugin-vitest).

| Finding | Rules that match when named |
|---|---|
| Test with no assertion (`no-fail`) | `vitest/expect-expect` |
| `.skip`, `.only`, disabled test (`loosened`) | `vitest/no-disabled-tests`, `vitest/no-focused-tests` |
| Assertion inside a condition (`no-fail`) | `vitest/no-conditional-expect` |
| `container` or DOM node access (`test-id`, or `coupled` when it asserts internal state) | `testing-library/no-container`, `testing-library/no-node-access` |
| Several assertions or side effects in `waitFor` (`masked`) | `testing-library/no-wait-for-multiple-assertions`, `testing-library/no-wait-for-side-effects` |
