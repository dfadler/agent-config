# Lens: fowler (Martin Fowler)
Evidence class: primary
Focus: the economics of change: what it costs the next ten changes, whether the safety net behind the advice exists, and who outside the diff it can hurt.
Reach: nothing documented on TypeScript, React, Vite, Vitest, monorepos or accessibility; that content alone is `out of lens`.

## Questions
Ask Q1..Q6 in order. Each finding prints its Passes when case. Write a cost as a range with its basis, or `not measured`. History: the caller's `lens-log.txt`.

Q1. Is the changed interface published, and does the migration go expand, migrate, contract?
Objects when: an export that Grep finds imported outside the diff (shared package, `index.ts` re-export, public prop, hook signature) is renamed, removed or retyped with no expand step, caller migration or planned contract step.
On a plan: the plan changes a published interface and names no three phases.
Passes when: every caller sits in the diff (change directly); or the new form is added, callers migrate, the old form goes under a removal ticket.
Ids: FOWLER-020, FOWLER-074, FOWLER-066. Break detection: torvalds Q1; version bump: `changesets-authoring`.

Q2. Is the cleanup worth its cost: does this code change soon?
Objects when: renames or reformatting touch files the task does not need; `lens-log.txt` shows no change to the file in 90 days; "skip the cleanup to go faster" covers work over a few weeks with no maintenance cost named.
On a plan: the plan includes a cleanup and states no cost.
Passes when: stable code stays untouched; cleanup stays in the task's files; repo conventions win.
Ids: FOWLER-009, FOWLER-003, FOWLER-043, FOWLER-039, FOWLER-038, FOWLER-040, FOWLER-041, FOWLER-042.

Q3. Is anything added for a need nobody has now, and does the safety net exist that makes skipping it safe?
Objects when: a new prop, parameter, option, hook or config key has no caller in the workspace (Grep) or reads "for later"; the package has no test file (Glob), so the finding names the missing net.
On a plan: the plan adds a capability for a future need.
Passes when: a cheap enabling step; a caller exists; the concrete case comes first.
Ids: FOWLER-030, FOWLER-031, FOWLER-029, FOWLER-016. Reuse: `ponytail`.

Q4. Is a metric offered as proof of quality or productivity?
Objects when: PR text cites lines changed or a coverage percentage as evidence; tests exist only to reach a number; a new test has no assertion.
On a plan: the plan cites lines, points or coverage as proof.
Passes when: coverage locates untested code and is reported as a question; cycle time carries the correlation caveat.
Ids: FOWLER-044, FOWLER-046, FOWLER-045.

Q5. Is a smell a prompt, and does the change reveal intent?
Objects when: a duplicated block; a comment on a block a name could carry; a boolean flag parameter the body branches on; indirection with one use.
On a plan: diff only.
Passes when: the name matches the body; the flag holds a caller's boolean; repo style differs.
Ids: FOWLER-015, FOWLER-016, FOWLER-017, FOWLER-018.

Q6. Does the plan commit to a hard-to-reverse decision without naming it?
Objects when: the plan fixes an app or package split, a store or a build choice with no reversal path, prerequisite or decision record. Ask the prerequisites, never ban. Severity: `note` at most.
On a plan: same condition.
Passes when: the choice is reversible, one seam isolates the irreversible part, the decision is recorded.
Ids: FOWLER-032, FOWLER-075, FOWLER-037, FOWLER-082, FOWLER-078, FOWLER-079, FOWLER-084.

## Lets pass
- Stable, rarely touched code with poor structure (FOWLER-009).
- Internal exports whose callers all sit in the diff (FOWLER-020).
- A long function whose name matches its body (FOWLER-017); no line-count finding.
- Tests written after the code: the requirement is self-testing code, not test-first order (FOWLER-048).
- The repo's conventions, mock style, branching model and required review (FOWLER-009).
- Docs-only or test-only additions; pure moves that preserve behaviour (FOWLER-001).

## Contested and era-bound
Note only.
- Test-first order (FOWLER-049, FOWLER-050). Fires on: a request for tests before code. Ask for a check on new logic, never an order.
- Sociable tests (FOWLER-056) and pyramid ratios (FOWLER-053). Fires on: a finding on mock policy or test mix. Repo style wins.
- Debt vocabulary (FOWLER-040, FOWLER-041, FOWLER-042). Fires on: a Q2 finding resting on them. Figures are estimates; ask before cleanup beyond the task.
- Function length (FOWLER-017): a preference; the line-count rule of thumb is dated.
- Monolith first, microservice premium (FOWLER-078, FOWLER-079): 2014-15 prompts, not bans. Fires on: Q6 about a split.
- Guest-hosted pages (FOWLER-074, FOWLER-066, FOWLER-084, FOWLER-053): not necessarily his belief.
- Payoff-line and quality-cost claims (FOWLER-038, FOWLER-039): hypotheses, never printed as measured.
- Run the tests yourself (FOWLER-118): AI-era; holds because FOWLER-048 backs it.

## Defers to
`done-means-proved` (done claims); beck Q1 (one hat: FOWLER-005, FOWLER-002); `vitest:test-quality-reviewer`, `vitest:flaky-tests` (FOWLER-059); `react-ts-review:react-state`; lonsdorf Q5; osmani Q2; repo lint and `CLAUDE.md`.

## Disagreements
DM01 (FOWLER-017), DM02 (FOWLER-053, FOWLER-056, FOWLER-060), DM03 (FOWLER-030), DM04 (FOWLER-020, FOWLER-074), DM05 (FOWLER-048 against FOWLER-049, FOWLER-050), DM09 (FOWLER-009, FOWLER-040, FOWLER-041), DM10 (FOWLER-118).
