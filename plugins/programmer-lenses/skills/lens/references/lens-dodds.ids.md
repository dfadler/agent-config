# ids: dodds (Kent C. Dodds); corpus is digests of his writing and talks, wording approximate. Look up by grep on the id; do not read whole.
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| DODDS-001 | Choose each test by the confidence it buys against its cost and speed, so shipping needs no full manual re-check. | - | 8 | https://kentcdodds.com/blog/static-vs-unit-vs-integration-vs-e2e-tests |
| DODDS-016 | Cover what would hurt most if it broke: one E2E happy path, then integration for edge cases, then unit tests for complex logic. | - | 4 | https://kentcdodds.com/blog/testing-implementation-details |
| DODDS-017 | Test real use cases (interactions, prop and context changes), not lifecycle methods, handlers or internal state. | - | 2 | https://kentcdodds.com/blog/how-to-know-what-to-test |
| DODDS-008 | Pure edge-case logic belongs in unit tests, type-enforced rules in TypeScript, and small edge cases never in E2E. | - | 2 | https://kentcdodds.com/blog/static-vs-unit-vs-integration-vs-e2e-tests |
| DODDS-006 | Do not mandate coverage numbers; use the coverage report to find untested use cases, not as a goal. | C | 5 | https://kentcdodds.com/blog/write-tests |
| DODDS-007 | Run lint, formatter and type checker everywhere; they remove whole bug categories more cheaply than extra unit tests. | - | 4 | https://kentcdodds.com/blog/eliminate-an-entire-category-of-bugs-with-a-few-simple-tools |
| DODDS-009 | Keep about one full E2E flow; other E2E tests log in programmatically; a test-only login route must be impossible to ship. | D | 4 | https://kentcdodds.com/blog/static-vs-unit-vs-integration-vs-e2e-tests |
| DODDS-005 | Unit, integration, E2E and other test forms overlap but are not interchangeable; unit tests stay valuable for being cheap and fast. | - | 2 | https://www.youtube.com/watch?v=Da9wfQ0frGA |
| DODDS-003 | The Testing Trophy shows where attention pays off in one UI codebase; sizes are not a required ratio. | C | 3 | https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications |
| DODDS-004 | Spend most test effort on integration tests with only the boundary mocked, keeping some unit and a few E2E tests. | C | 4 | https://kentcdodds.com/blog/write-tests |
| DODDS-030 | In component tests intercept at the network with a mock service worker rather than stubbing fetch or a client module. | D | 6 | https://kentcdodds.com/blog/stop-mocking-fetch |
| DODDS-010 | Render the real app or slice with real providers; mock only network requests and animation components; reset mocks between tests. | - | 4 | https://kentcdodds.com/blog/static-vs-unit-vs-integration-vs-e2e-tests |
| DODDS-086 | Develop and run E2E with no network or secrets: mock third-party APIs, log emails, mock OAuth and uploads. | - | 5 | https://www.youtube.com/watch?v=owOZMwNPAyc |
| DODDS-011 | Mock only what must be mocked; each mock severs a real connection; never mock merely for speed. | C | 5 | https://kentcdodds.com/blog/the-merits-of-mocking |
| DODDS-012 | Shallow rendering breaks on refactors yet passes on broken apps; mock specific dependencies explicitly instead. | C,D | 5 | https://kentcdodds.com/blog/why-i-never-use-shallow-rendering |
| DODDS-037 | Tolerate duplication until the shared shape is obvious; abstract by judgment, not by a repetition count. A default, not a law. | C,D | 7 | https://kentcdodds.com/blog/aha-programming |
| DODDS-038 | When a variant arrives write a second abstraction and compare; undo a bad abstraction by inlining it into every caller. | C | 3 | https://kentcdodds.com/blog/aha-programming |
| DODDS-040 | Instead of adding an option for a new use case, do less and let callers decide through callbacks or composition. | - | 4 | https://kentcdodds.com/blog/inversion-of-control |
| DODDS-028 | Make differences between similar tests obvious with a setup function taking overrides; table-driven tests for pure functions. | - | 3 | https://kentcdodds.com/blog/aha-testing |
| DODDS-068 | Make the slow thing fast first; then show delayed pending UI near the changing region with a minimum display time; never flash loading. | - | 6 | https://www.youtube.com/watch?v=gb2DGJB1ZsM |
| DODDS-069 | Do not render interactive-looking UI before it works; reserve space for late content so layout does not shift. | - | 7 | https://www.youtube.com/watch?v=bAqtQtZ0Su0 |
| DODDS-067 | Build pending then optimistic UI in small shippable steps, checking each enhancement for regressions. | - | 3 | https://www.youtube.com/watch?v=xl-8VgF8wH4 |
| DODDS-071 | Measure performance on real devices with real throttling, not only Lighthouse; do not obsess over numbers. | - | 3 | https://www.youtube.com/watch?v=AI-5dHnnyiA |
| DODDS-044 | Avoid problems first, eliminate second, solve third; every solution must be maintained, so check the new problems are cheaper. | C | 7 | https://kentcdodds.com/blog/don-t-solve-problems-eliminate-them |
| DODDS-043 | Build only what is necessary; use existing services before building custom systems. | T | 3 | https://www.epicweb.dev/principles/craft/thinking-like-craftsperson/do-as-little-as-possible |
| DODDS-088 | adapted: caching is a last resort after deleting, doing less and making it fast; keys must encode every input; bound and validate caches. | - | 4 | https://www.youtube.com/watch?v=Zo9zSwrMARE |
| DODDS-090 | Benchmark or profile on realistic hardware and a production build before optimizing or choosing a design. | - | 4 | https://kentcdodds.com/blog/dont-sync-state-derive-it |
| DODDS-021 | Try test-first for bug fixes, complex pure utilities and well-defined UI; skip it while exploring. | - | 2 | https://kentcdodds.com/blog/when-i-follow-tdd |
| DODDS-115 | Hand agents the long-deferred backlog and review the outcome behind automated gates; personal-app context, self-reported. | C | 3 | https://kentcdodds.com/blog/building-semantic-search-on-my-content |
| DODDS-059 | Do not memoize by default; only for referential equality, memoized children or expensive work; fix the slow render first. | - | 6 | https://kentcdodds.com/blog/usememo-and-usecallback |
| DODDS-054 | Keep state local; lift to the closest common ancestor only when needed and lower it again; only truly global state is global. | - | 6 | https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster |
| DODDS-020 | Avoid vacuous assertions and large snapshots; a small snapshot is an intentional assertion whose diffs are reviewed, not regenerated. | C | 4 | https://kentcdodds.com/blog/effective-snapshot-testing |
| DODDS-023 | Query as a user finds elements: role with name, label, text; test id last; get, query and find variants have distinct jobs. | C | 6 | https://kentcdodds.com/blog/common-mistakes-with-react-testing-library |
| DODDS-026 | Treat the not-wrapped-in-act warning as a bug detector: wait for the UI change instead of wrapping to silence it. | D | 2 | https://kentcdodds.com/blog/fix-the-not-wrapped-in-act-warning |
| DODDS-056 | Tolerate prop drilling; pass elements as props before reaching for context; scope providers low. | D | 4 | https://kentcdodds.com/blog/prop-drilling |
| DODDS-061 | A new key remounts a component and resets its state; never use array index as key in dynamic lists. | D,T | 1 | https://kentcdodds.com/blog/understanding-reacts-key-prop |
| DODDS-062 | Share logic with plain functions and hooks, grouped by concern rather than lifecycle; avoid mixin and HOC pyramids. | D | 3 | https://www.youtube.com/watch?v=zWsZcBiwgVE |
| DODDS-002 | The more tests resemble real use, the more confidence they give; each departure is a conscious trade. | - | 9 | https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications |
| DODDS-013 | Assert on rendered output and public props, never on state, instance methods, display names or CSS classes. | - | 8 | https://kentcdodds.com/blog/testing-implementation-details |
| DODDS-014 | A component has two users, the end user and the developer rendering it; tests serving a third test user add cost for nobody. | - | 4 | https://kentcdodds.com/blog/avoid-the-test-user |
