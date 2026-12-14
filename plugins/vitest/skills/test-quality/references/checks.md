# Test-quality checks: long form

Open this file from `test-quality` when a finding needs the full test, the rewrite or the
evidence. Each check lists what to look for, the question to ask, a placeholder example
and the documented positions behind it. Ids come from the programmer-research corpus;
a mark in brackets limits how strongly the finding reads (`contested`, era-bound).

## no-fail: the test cannot go red

Property: no edit to the production code changes the test's result.

Look for (examples, not exhaustive):

- A test body with no `expect`, or an `expect(x)` with no matcher (DODDS-020).
- `expect(<constant>).toBe(<same constant>)`, or a value computed by the test itself.
- An assertion on a mock the test configured: `mockFn.mockReturnValue(1)` followed by
  `expect(mockFn()).toBe(1)` (POCOCK-041; a guest in that source argues agent-written tests can measure the wrong
  thing, so a green suite is weak evidence alone).
- A stub of the unit under test inside its own test.

Ask: which one-line edit to `<ProductionFile>` turns this red? Name it, for example "return
`0` from `calculateTotal`" or "remove the `disabled` attribute from `<SubmitButton>`".
Describe the edit; the caller applies and reverts it (`testing-sabotage-check`,
DODDS-018: break the behaviour once and confirm the test fails).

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
than code changes). A test written and then made to pass in the same session by the same
author merits a second read for `fits-code` (OSMANI-052).

Rewrite: restore the original expectation and fix the production code, or record in the
change why the old expectation described wrong behaviour.

## fits-code: the test mirrors the implementation

Property: the expected value comes from the code under test, not from the requirement.

Look for: a formula copied from the implementation into the assertion, a snapshot
regenerated from the new output with no review of the diff, an expected value pasted from
a failing run. A new test added with a fix should have failed on the code before the fix
(TAN-035); a diff with no statement that it did leaves the question open.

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
- CSS class or element-index selectors, `container.querySelector` (DODDS-023 [contested]).

Ask: if `<internalName>` were renamed with no behaviour change, would this test fail?
If yes, give the path and the public-interface twin that would survive.

Rewrite: render or call the public entry point, assert on role, label, text or return
value. Place a mock only where a real collaborator is hard to use (BECK-033); then check
whether another feedback loop covers the same risk.

Passes: a test that queries by role with an accessible name and asserts visible output.

## masked: a failure hides behind another

Property: the test can fail for a reason other than the one it names.

Look for: a negative case that breaks several rules at once, so one rule's check masks the
others (DODDS-019); a `waitFor` callback with several assertions, a side effect or a
snapshot, or an empty callback (DODDS-025).

Rewrite: one violated rule per negative case; one assertion per `waitFor`, or `await
find*`.

## vacuous-snapshot [contested]

Property: a snapshot is the only assertion and nobody reviews its diff.

Look for: a large snapshot of a whole tree, a snapshot file regenerated in the same diff
as the code it covers. One documented position treats a small, reviewed snapshot as an
assertion as intentional as `toBe` (DODDS-020 [contested]), so a small snapshot is not a
finding.

## Contested and era-bound items

Report these as `contested` findings after the others:

| Item | Id | Why the label |
|---|---|---|
| Shallow rendering | DODDS-012 | Written for the Enzyme and class-component era; readers defend it for speed and isolation |
| Mock-heavy tests | DODDS-011 | The author mocks at the network edge himself; other documented positions place doubles at significant boundaries |
| Test ids over role queries | DODDS-023 | A default for query order, not a ban; a test id is the documented escape hatch |
| Large snapshots | DODDS-020 | Small reviewed snapshots are accepted |

The test-shape and mock-policy dispute (integration-heavy and few mocks versus layered
tests with doubles at boundaries) is entry DM02 of the programmer-lenses disagreement
map. Print `Disagreement: DM02 <one clause>` only when a finding depends on it. Agreed by
all sides: tests assert behaviour, not implementation (DODDS-013, BECK-033, POCOCK-040,
MARTIN-041).

## Lint rules

Replace a finding with `lint covers: <rule>` only when the config file names the rule
explicitly and its documented purpose matches. Read the rule's page under
`node_modules/<plugin>/docs/rules/` when it exists to confirm the match. Rule names are
listed in the plugin docs:
[eslint-plugin-testing-library](https://github.com/testing-library/eslint-plugin-testing-library)
and [eslint-plugin-vitest](https://github.com/vitest-dev/eslint-plugin-vitest).

| Finding | Rules that match when named |
|---|---|
| Test with no assertion (`no-fail`) | `vitest/expect-expect` |
| `.skip`, `.only`, disabled test (`loosened`) | `vitest/no-disabled-tests`, `vitest/no-focused-tests` |
| Assertion inside a condition (`no-fail`) | `vitest/no-conditional-expect` |
| `container` or DOM node access (`coupled`) | `testing-library/no-container`, `testing-library/no-node-access` |
| Several assertions or side effects in `waitFor` (`masked`) | `testing-library/no-wait-for-multiple-assertions`, `testing-library/no-wait-for-side-effects` |

A preset name alone (`plugin:testing-library/react`, `plugin:vitest/recommended`, a shared
config package) gives `lint covers: unknown` when `Read` cannot expand it: the finding
stays, and the output says which preset was seen.
