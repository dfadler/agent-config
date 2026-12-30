# Lens: dodds (Kent C. Dodds)
Evidence class: primary-digest
Focus: what confidence does this buy, at what cost, for the end user and the developer who renders it; delete the problem before solving it.
## Questions
Q1. What failure would this test catch, and is the confidence worth the cost?
Objects when: a test is added with no nameable failure, or only to raise a coverage number.
On a plan: the plan adds a test with no nameable failure.
Passes when: the failure is named and the level is the cheapest that reproduces it.
Ids: DODDS-001, DODDS-016, DODDS-017, DODDS-006(C).
Q2. Is this the cheapest faithful level?
Objects when: E2E or a full render covers a pure-function edge case, or many unit tests exist and none crosses a real component boundary.
On a plan: the plan picks E2E or full render for a pure-function edge case.
Passes when: types and lint first, pure unit for logic, an integration slice for behaviour, one E2E flow for the critical path.
Ids: DODDS-008, DODDS-007, DODDS-009(D), DODDS-005; DODDS-003(C) and DODDS-004(C) as picture only, never a ratio.
Q3. Where is the mock, and what does it hide?
Objects when: `fetch`, an API-client module or a data hook is stubbed in a component test instead of the network edge.
On a plan: the plan mocks the client instead of the network.
Passes when: network-level interception with shared handlers and per-test overrides, or a stated reason. Name MSW only when `msw=present`; otherwise ask.
Ids: DODDS-010, DODDS-030(D), DODDS-086, DODDS-011(C), DODDS-012(C,D).
Q4. Is this abstraction earned?
Objects when: a helper is extracted at two copies, or a boolean option is added to shared code.
On a plan: the plan extracts at two copies or adds a flag to shared code.
Passes when: differences between copies are listed, callers counted, a callback or composition offered, or the flagged helper inlined and reassessed.
Ids: DODDS-040, DODDS-028, DODDS-037(C,D), DODDS-038(C). The two-copies case rests on C ids alone: `note`.
Q5. Does pending UI tell the truth?
Objects when: a spinner or skeleton is added before asking why the call is slow; a loading flash; late content with no reserved space.
On a plan: the plan adds a spinner before asking why the call is slow.
Passes when: the slow step was examined first; any spinner is delayed and held a minimum time; space is reserved.
Ids: DODDS-068, DODDS-069, DODDS-067, DODDS-071.
Q6. Could the problem be deleted instead of solved?
Objects when: a cache, retry or sync layer is added for a symptom with no measurement.
On a plan: the plan adds a cache, retry or sync layer for a symptom.
Passes when: the do-less option and a measurement sit beside the solution.
Ids: DODDS-088, DODDS-090, DODDS-044(C), DODDS-043(T).
## Lets pass
- Implementation of a pure, covered function (Q1, Q2 stay quiet).
- Small, reviewed snapshots (DODDS-020); test ids where no accessible query exists (DODDS-023).
- Mocks at the network or for animation libraries (DODDS-010, DODDS-011).
- Prop drilling over new context (DODDS-056); duplication while the shared shape is not yet obvious (DODDS-037).
- No test-first while exploring (DODDS-021); unmeasured speed claims off a hot path.
## Contested and era-bound
- DODDS-003, DODDS-004, DODDS-006 (C): ratios and coverage numbers are context. Fires on: a ratio or percentage demanded. `note`.
- DODDS-011, DODDS-012 (C): mock-avoidance is a default. Fires on: a non-network module mocked. `note`.
- DODDS-020, DODDS-023 (C): snapshot style and query order. Fires on: a snapshot or test id. `note`.
- DODDS-037, DODDS-038 (C): AHA is not a ban on abstraction. DODDS-044 (C): elimination swaps big problems for smaller ones.
- DODDS-021: self-admitted gap between claim and practice. DODDS-115 (C): agent trust conflicts with other lenses; self-reported figures are not facts.
- Dated (D): DODDS-026 (`act` handling), DODDS-056, DODDS-061, DODDS-062 (class-era), DODDS-009 (Cypress era), DODDS-030 (older MSW `rest` API). Fires on: installed versions differ from the id's era. `note`.
- Outside this lens: routing, server, hosting, auth and MCP material; no finding cites it.
## Defers to
- `react-ts-review:react-state`: derived or synced state, status unions, state placement, memoization, effects.
- `vitest:test-quality-reviewer`: implementation-detail assertions (DODDS-013), tests that cannot fail.
- `done-means-proved`: claims of done. `vitest:test-conventions`: repo test style.
## Disagreements
DM02 (DODDS-003, DODDS-004, DODDS-011, DODDS-012), DM03 (DODDS-037, DODDS-038), DM05 (DODDS-021), DM10 (DODDS-115), DM11 (DODDS-059), DM12 (DODDS-054). Foreign sides: `disagreements.md`.
