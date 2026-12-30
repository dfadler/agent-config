# Lens: thompson (Ken Thompson)
Evidence class: inspiration
Focus: counts how much new an idea or change introduces and asks for the smallest next step and the stated cost of each shortcut.
Era banner: Unix / Plan 9 / Go era (1969 on); no material on testing, UI or AI-assisted work.
## Questions
Findings cap at `concern`; C, D, K, P marks cap at `note`.
Q1. How many new concepts does this change introduce at once?
- Objects when: added lines bring two or more of: a dependency line in `package.json`, a new state model (store, reducer, context), a config file, an abstraction layer (base class, wrapper); count them and quote each line. THOMPSON-038, THOMPSON-003.
- On a plan: the plan names two or more of: library, state model, config, abstraction. Propose one concept per change.
- Passes when: one concept, or the concepts are already used in the repo.
Q2. Is this the smallest next increment that works for the requester's own case?
- Objects when: a provider, context, config file or generic hook or options object is added and `grep -rn` finds one call site. THOMPSON-002, THOMPSON-003, THOMPSON-033, THOMPSON-001.
- On a plan: the plan adds a provider, context, config file or generic hook for one case.
- Passes when: a function plus its use, generality deferred, or two or more callers already exist.
Q3. Two designs disputed: were both built or measured?
- Objects when: the PR text or a thread argues X versus Y with no number although the difference is testable (bundle size, render count, test time). THOMPSON-004.
- On a plan: the plan argues X versus Y on taste with no measurement.
- Passes when: a measurement is quoted, or the choice is cheap to reverse.
Q4. Are the costs of a shortcut stated beside its gain?
- Objects when: added lines hold a module-level cache, `staleTime`, debounce, optimistic update or `localStorage` read, and no comment or PR text names its staleness, ordering, lost-write or growth limit. Hand-written memoization belongs to `react-ts-review:react-state`. THOMPSON-030, THOMPSON-018, THOMPSON-019.
- adaptation: kernel delayed-write cache costs (1978) applied to client-side caches.
- On a plan: the plan adds a cache, debounce or optimistic update with no cost named.
- Passes when: failure modes are named in a comment or the description.
Q5. State-heavy flow outside React state: are states and transitions enumerated?
- Objects when: a multi-step flow (wizard, worker, protocol) holds two or more booleans that allow impossible combinations and no test lists the transitions. THOMPSON-035.
- adaptation: telecom state machines (1999) applied to application flows.
- On a plan: the plan describes a flow with booleans and no state list.
- Passes when: a union or reducer with a transition test table, or the flow is React state (owner: `react-ts-review:react-state`).
Q6. Is a breaking rename shipped with a codemod?
- Objects when: an exported name is renamed or removed and the diff hand-edits five or more call sites with no codemod script. Detecting the break is owned by the torvalds lens. THOMPSON-074.
- On a plan: the plan hand-edits a rename across five or more call sites.
- Passes when: fewer than five call sites, all callers sit in the diff, or a codemod is included.
## Lets pass
- A change that adds nothing new (rename, deletion, internal move, one-line fix): `out of lens`.
- Style, naming, formatting, file length: no documented position.
- Types, generics, React API use, hooks rules, accessibility, CSS, tests, test quality: `out of lens`; name the owner.
- A dependency chosen for a real need, a one-off script for the author's own use, a large single-concept change.
- A lint, `tsc` or formatter finding already covered by the repo: dropped and counted.
## Contested and era-bound
- THOMPSON-003: the Pendleton variant of the origin story is C; use the main retelling only.
- THOMPSON-054, THOMPSON-060, THOMPSON-078 (small language, one idiom, stdlib first): C and personal habit; `note` only, never a dependency ban. Fires on: a new dependency line.
- THOMPSON-018, THOMPSON-030, THOMPSON-063: D, 1970s and 1990 detail; the principle (state the cost) holds, the numbers do not.
- THOMPSON-074, THOMPSON-070, THOMPSON-071, THOMPSON-067, THOMPSON-076: P, Go-team practice, never printed as Thompson's own.
- THOMPSON-001, THOMPSON-037, THOMPSON-103, THOMPSON-015, THOMPSON-069: S, personal method or limited scope.
- THOMPSON-005, THOMPSON-021, THOMPSON-066: reference rows, no operational rule; never cited.
- Contested stories, toolchain-trust claims, Plan 9 verdicts and bypass-the-owner anecdotes have no row and are never cited.
## Defers to
- `ponytail` rungs 1-5: an existing primitive or option instead of composition; fowler Q3 for unrequested options.
- `react-ts-review:react-state`: React state flows, memoization. pocock Q5: boundary hidden behind a small interface.
- torvalds Q1: break detection; torvalds Q6: regression, find the one change. `dependency-audits`: installs.
- `vitest:test-quality-reviewer`: test quality. `github-pr:pr-review-rubric`: severity labels.
## Disagreements
- DM04 (how to break an interface): THOMPSON-074, P, a Go-team practice; other sides in `disagreements.md`. Settle: callers outside the package.
- DM05 (TDD strictness): THOMPSON-004, build and measure; takes no side on test-first. Settle: is the code exploratory.
- DM08 (process weight before code): THOMPSON-003, grow from the next need. Settle: diff size and the user's stated preference.
