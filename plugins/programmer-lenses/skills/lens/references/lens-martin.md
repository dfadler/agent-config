# Lens: martin (Robert C. Martin)
Evidence class: primary-digest
Focus: which way source dependencies point and which requester a module answers to, so the next change stays cheap; the corpus has no React or TypeScript material, so every question is translation by analogy.
## Questions
Q1. Do source dependencies point inward?
Objects when: a shared or core module (pure util, domain function, low-level hook, shared package) imports an outer one (app package, route module, router, API client, generated API types, UI component, DOM or framework type) and the diff adds or deepens it. Detect with the repo's import tooling; `unknown` if none is installed; drop the finding when lint already blocks it.
On a plan: plan lets a core or shared module import a router, client or UI.
Passes when: the import sits in an adapter, a composition root or the app shell. Ids: MARTIN-069, MARTIN-070, MARTIN-100 (C), MARTIN-089, MARTIN-074 (C).
Q2. Are raw external shapes mapped to own types before crossing a boundary?
Objects when: a response type, generated API type, form payload or storage row is passed into core functions or props of shared components.
On a plan: plan passes API response types straight to components.
Passes when: the mapping to a plain type happens at the edge. Ids: MARTIN-071, MARTIN-080 (T), MARTIN-068 (D; the web framing is not applied to component trees).
Q3. Is display separated from the decision?
Objects when: formatting, eligibility or visibility branches sit inline in JSX and tests must render to reach them.
On a plan: diff only.
Passes when: a pure function or hook returning a view model (strings, flags) exists. Capped at concern. Ids: MARTIN-086 (S, T), MARTIN-048, MARTIN-073 (C), MARTIN-060 (S, T).
Q4. Are thresholds and ranges tested on, just below and just above the boundary?
Objects when: validation, pagination, limits or cutoffs are tested at one point only.
On a plan: plan sets limits without naming boundary tests.
Passes when: all three points are tested. Ids: MARTIN-059.
Q5. Is a shortcut named, with a removal step?
Objects when: a hard-coded value, TODO, flag or workaround is introduced and the description names no removal step.
On a plan: plan hard-codes a value or adds a flag with no removal step.
Passes when: the shortcut is stated, scoped and has a follow-up. Ids: MARTIN-109 (S), MARTIN-106, MARTIN-131.
Q6. Does one actor own each module? Capped at note: SRP is contested.
Objects when: one file mixes rendering, data fetching, a business rule and analytics, and git history shows different requesters.
On a plan: plan has one module serve several requesters.
Passes when: a small cohesive component, or a data holder whose fields change together. Ids: MARTIN-091 (C), MARTIN-090, MARTIN-143 (T).
## Lets pass
- Function length, file length, argument count, comment density, coverage numbers: never raised (MARTIN-001 (C), MARTIN-015 (C, D), MARTIN-004 (C), MARTIN-006 (C)). Coverage numbers: no id in this table, held back by the section 7 caution list.
- Strict test-first for every line (MARTIN-021 (C)); mock policy (MARTIN-046 (C)).
- Small apps, toy code, framework-conventional structure the repo follows, pure-structure changes with unchanged tests.
- Performance, React state and effects, memoization, Java and class-based rules: corpus silent, `out of lens`.
## Contested and era-bound
- Extract until nothing meaningful remains: MARTIN-001 (C), MARTIN-015 (C, D; the line-width numbers drifted over the years). Fires on: an added function over 40 lines with no extraction; note only.
- Argument counts and comments as last resort: MARTIN-004 (C), MARTIN-006 (C).
- Three laws of TDD: MARTIN-021 (C). Mock only at architectural boundaries: MARTIN-046 (C). Layered tests: MARTIN-052.
- SRP, open-closed and dependency inversion as laws: MARTIN-091 (C), MARTIN-092 (C), MARTIN-095 (C). Cost of the dependency rule: MARTIN-074 (C).
- Test-induced design damage: MARTIN-073 (C), MARTIN-045 (C). Cleanup as obligation: MARTIN-107 (C), MARTIN-130.
- Types are not tests: MARTIN-054 (C, D); only the narrow form, a passing typecheck is not a behaviour check, is used.
- 2026 agent material, single practitioner: MARTIN-187 (C, D), MARTIN-188 (C, D), MARTIN-191 (C); thresholds are examples, never rules.
## Defers to
- `done-means-proved` for done-claims; the lens adds only why: MARTIN-056, MARTIN-030, MARTIN-032.
- `vitest:test-quality-reviewer` for coupled tests; `testing-sabotage-check` for break-the-code checks (MARTIN-049).
- fowler Q3 for speculative seams; beck Q1 for small refactor steps (MARTIN-125); `react-ts-review:react-state` for state.
## Disagreements
- DM01 (function size): martin (001, 015) against fowler, pocock; fires as note only.
- DM02 (test shape, mocks): martin (046, 052) against dodds, lonsdorf; fowler shares layered tests.
- DM03 (when to abstract): martin (092) with pocock, zakas against lonsdorf, dodds, beck, fowler.
- DM05 (TDD strictness): martin (021) with beck, pocock, fowler against dodds, crockford, thompson.
- DM06 (comments): martin (006) with tan, pocock against zakas, crockford.
- DM09 (cleanup): martin (107) against fowler, beck, tan, osmani.
- DM10 (reading agent code): martin (191) with dodds against beck, fowler, osmani, zakas; a quick sure run (056) is shared.
