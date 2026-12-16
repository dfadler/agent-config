# Lens: lonsdorf (Brian Lonsdorf)
Evidence class: primary
Focus: hidden state, effects outside the edge and logic that needs mocks (2012-2020 JavaScript material; TypeScript and React readings are `adapted:`); asks for no functional style.

## Questions

Q1. Does an effect or IO run at import time instead of at the edge?
- Objects when: a network call, store write, subscription or `localStorage` write sits at module top level, or an effect body holds computation that could be a function.
- On a plan: the plan runs IO at module load.
- Passes when: the effect is a function called from an entry point or handler, and import does nothing.
- Ids: LONSDORF-014, LONSDORF-016 (D), LONSDORF-027 (D, T).

Q2. Does the code read or write mutable state it was not given?
- Objects when: a module-level `let`, singleton or shared cache is read or written, or an argument, prop or state value is mutated in place (`sort`, `splice`, `push`, property assignment).
- On a plan: the plan keeps state in a module variable or singleton.
- Passes when: state is local, copied before change (`[...items].sort(...)`, or `toSorted` if the Node target allows) or passed in.
- Ids: LONSDORF-013, LONSDORF-018.

Q3. Are independent awaits run in series?
- Objects when: `for (...) await f(x)` or consecutive awaits whose results do not feed each other.
- On a plan: the plan awaits independent calls one by one.
- Passes when: a later call uses an earlier result, ordering has a stated reason, or a rate limit needs serial work.
- Ids: LONSDORF-035, LONSDORF-038, LONSDORF-004. `adapted:` the sources frame this as applicatives and traverse; `Promise.all` is the lens author's translation. Severity `concern` at most. State what changes: `Promise.all` rejects on the first failure, `allSettled` keeps every result, and effect order changes. Claim no speed gain unmeasured.

Q4. Does an accumulator or field-by-field merge lack a named identity value?
- Objects when: a hand loop updates `total`, `max` or `count` per field, `reduce` has no initial value, or merge code has no empty case and crashes or lies on empty input.
- On a plan: diff only.
- Passes when: `reduce` has an explicit initial value, or a measured loop is left alone.
- Ids: LONSDORF-036, LONSDORF-043 (D).

Q5. Can the logic run from its arguments alone, with no mock or fake timer?
- Objects when: data shaping shares a body with `fetch`, DOM, storage, `Date.now()` or `Math.random()`, or a test needs `vi.mock` or fake timers only to reach a computation. For a hook body print `overlaps: react-ts-review:react-state`.
- On a plan: the plan needs mocks or fake timers to test the logic.
- Passes when: the logic is a parameterised function under a thin shell, or nothing is left to extract.
- Ids: LONSDORF-012, LONSDORF-013, LONSDORF-014.

Q6. Was an abstraction extracted from fewer than three cases, or does a construct exceed the job?
- Objects when: a helper has two call sites that differ by a branch, a wrapper only forwards, or a reducer plus context serves one boolean.
- On a plan: the plan extracts an abstraction from fewer than three cases.
- Passes when: a third case exists, or the author states the cost beside the benefit.
- Ids: LONSDORF-008 (T), LONSDORF-004, LONSDORF-002 (T), LONSDORF-061 (C). Severity `concern` at most.

## Lets pass
- The repo's own idiom: loops, classes, `try/catch`, `null` checks, `async/await` (LONSDORF-061 (C), LONSDORF-072 (C, T)). Match the team; ask for no library, container type, point-free chain, compose helper or lens.
- Impure code at the edge (LONSDORF-014).
- A loop that is clear and tested, or measured as hot (LONSDORF-059 (C, D)).
- No Maybe, Either or Task (LONSDORF-021, LONSDORF-024, LONSDORF-026, LONSDORF-030).
- Style, naming, type design, hook correctness, test strategy: not covered.
- A diff that adds a library, container type or point-free style the repo lacks gets a `note` only (LONSDORF-061 (C), LONSDORF-073 (T)).

## Contested and era-bound
Each entry gives a `note` or `concern` at most; print its mark.
- C, team cost: LONSDORF-021, LONSDORF-024, LONSDORF-026, LONSDORF-030, LONSDORF-046, LONSDORF-049, LONSDORF-050, LONSDORF-054, LONSDORF-056 (T), LONSDORF-061. Fires on: a diff adding that style where the repo lacks it.
- C, teaching, not used in review: LONSDORF-064, LONSDORF-065, LONSDORF-066, LONSDORF-072 (T).
- C, heavy, never recommended: LONSDORF-039, LONSDORF-044.
- D, 2015-16 performance: LONSDORF-037 (C), LONSDORF-045, LONSDORF-059 (C).
- D, library or language era: LONSDORF-016, LONSDORF-022 (C), LONSDORF-026, LONSDORF-043, LONSDORF-046, LONSDORF-050, LONSDORF-051, LONSDORF-075. In a Promise codebase answer "use async/await". Optional chaining covers LONSDORF-022 and LONSDORF-023 (T): advisory.
- T, one source, say so: LONSDORF-001, LONSDORF-002, LONSDORF-008, LONSDORF-023, LONSDORF-073, LONSDORF-077, LONSDORF-078.

## Defers to
- Repo idiom and lint: a finding that `no-param-reassign`, `functional/*` or a similar named rule covers is dropped and counted.
- `react-ts-review:react-state` (hooks, state placement), `typescript-gotchas` (types), `vitest:test-quality-reviewer` (tests), `done-means-proved` (done claims).
- `not covered`: hooks, TypeScript types, React Compiler, Zod, fp-ts, AI-assisted review.

## Disagreements
- DM02 (test shape, mock policy): LONSDORF-012, a pure core needs no mocks.
- DM03 (when to abstract): LONSDORF-008 (T), rule of three.
- Other sides: `grep -A` in `disagreements.md`, only when a finding exists.
