# Ids: fowler (Martin Fowler). Look up with grep; never read whole. n = source count in the corpus; it overstates independence.
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| FOWLER-020 | Published interfaces have callers you cannot reach; the published/public line matters more than public/private. | - | 2 | https://martinfowler.com/bliki/PublishedInterface.html |
| FOWLER-074 | Backward-incompatible interface changes use expand, migrate, contract; every phase is releasable. Page authored by a guest. | P | 2 | https://martinfowler.com/bliki/ParallelChange.html |
| FOWLER-066 | Hide unfinished work behind toggles or branch by abstraction; toggles are inventory to remove. Partly guest-authored. | P, D | 4 | https://martinfowler.com/bliki/BranchByAbstraction.html |
| FOWLER-039 | Good design sustains pace past a payoff line, guessed at weeks not months; an admitted, unprovable hypothesis. | S | 7 | https://martinfowler.com/bliki/DesignStaminaHypothesis.html |
| FOWLER-009 | Refactor only when it pays; leave stable, rarely touched code alone; team conventions beat personal taste. | - | 4 | https://www.artima.com/intv/refactor.html |
| FOWLER-038 | Internal quality lowers total cost; evidence is conversation with experienced developers, acknowledged as soft. | S | 7 | https://martinfowler.com/articles/is-quality-worth-cost.html |
| FOWLER-003 | Refactor opportunistically inside normal work, in proportion to how often the code is touched, not as a scheduled phase. | - | 6 | https://martinfowler.com/bliki/OpportunisticRefactoring.html |
| FOWLER-043 | Expect cruft anyway; keep it low by clearing it quickly with tests, refactoring and continuous integration. | - | 2 | https://martinfowler.com/articles/is-quality-worth-cost.html |
| FOWLER-040 | Argue for quality in economic terms, not morality or professionalism; skipping permission to refactor is controversial. | C | 8 | https://www.infoq.com/articles/book-review-refactoring-second-edition |
| FOWLER-041 | Cruft slowdown is interest, cleanup is principal; compare cleanup cost with interest on expected future change. All numbers are estimates. | C | 6 | https://martinfowler.com/bliki/TechnicalDebt.html |
| FOWLER-042 | Classify debt on deliberate/inadvertent and prudent/reckless axes before arguing about it; contested by another author. | C | 5 | https://martinfowler.com/bliki/TechnicalDebtQuadrant.html |
| FOWLER-030 | Do not build presumptive features; weigh build, delay, carry and repair costs; needs malleable code and tests. | - | 6 | https://martinfowler.com/bliki/Yagni.html |
| FOWLER-031 | Do the simplest thing that could work; concrete first, then generalise by refactoring. | - | 3 | https://martinfowler.com/articles/designDead.html |
| FOWLER-029 | Evolutionary design works only on top of automated tests, continuous integration and refactoring. | - | 8 | https://martinfowler.com/articles/designDead.html |
| FOWLER-016 | Judge design by four rules in order: tests pass, reveals intention, no duplication, fewest elements. | - | 5 | https://martinfowler.com/bliki/BeckDesignRules.html |
| FOWLER-044 | Lines of code and function points do not measure productivity; no single number exists. | - | 7 | https://martinfowler.com/bliki/CannotMeasureProductivity.html |
| FOWLER-046 | Use coverage to find untested code, never as a target; targets get gamed with assertion-free tests. | - | 3 | https://martinfowler.com/bliki/TestCoverage.html |
| FOWLER-045 | Judge measures by correlation with outcomes; cycle time and recovery, with the correlation caveat; never turn metrics into goals. | - | 5 | https://www.youtube.com/watch?v=Md92s2jn1Uk |
| FOWLER-015 | Smells are prompts to look deeper, not verdicts; some long methods are fine; duplication goes first. | - | 4 | https://martinfowler.com/bliki/CodeSmell.html |
| FOWLER-017 | Extract unclear code and name it for intent; judge a function by the name-to-body gap. Preference; first-job line rule is dated. | S, D | 3 | https://martinfowler.com/bliki/FunctionLength.html |
| FOWLER-018 | Prefer separate intention-revealing methods to boolean flag arguments, unless the body is tangled or the caller holds the boolean. | S, T | 1 | https://martinfowler.com/bliki/FlagArgument.html |
| FOWLER-078 | Start new systems as a monolith; microservices are a premium. Tentative 2015 pattern; colleagues disagree. | C, D | 8 | https://martinfowler.com/bliki/MonolithFirst.html |
| FOWLER-079 | Before microservices, have rapid provisioning, monitoring, deployment and DevOps culture. 2014 prerequisites; size heuristics dated. | C, D | 7 | https://martinfowler.com/articles/microservice-trade-offs.html |
| FOWLER-032 | Prefer reversible decisions; isolate irreversible ones behind one seam; test a design by whether it can be replaced gradually. | - | 6 | https://www.youtube.com/watch?v=0oaHRy3PMMA |
| FOWLER-075 | Architecture is the hard-to-change part; make hard things changeable and they stop being architecture. | - | 7 | https://martinfowler.com/architecture/ |
| FOWLER-037 | Record decisions as short ADRs with alternatives and consequences; supersede an accepted record, never edit it. | T | 1 | https://martinfowler.com/bliki/ArchitectureDecisionRecord.html |
| FOWLER-082 | Conway's law is unavoidable; align module splits and team ownership; flag splits that need cross-team change for small features. | - | 9 | https://martinfowler.com/bliki/ConwaysLaw.html |
| FOWLER-084 | Replace legacy incrementally, not by rewrite or feature-parity cutover. Partly guest and relayed material. | P | 8 | https://martinfowler.com/bliki/StranglerFigApplication.html |
| FOWLER-053 | Balance tests as a pyramid; fewer as you go up; fast high-level tests reduce the need. Guest part is JVM-specific. | C, P, D | 4 | https://martinfowler.com/bliki/TestPyramid.html |
| FOWLER-056 | Default to sociable tests with real collaborators; double awkward ones. Admits no serious mockist practice. | C, S, D | 6 | https://martinfowler.com/articles/mocksArentStubs.html |
| FOWLER-060 | Replace remote services in tests with doubles you control; keep them honest with periodic contract tests. | - | 2 | https://martinfowler.com/articles/nonDeterminism.html |
| FOWLER-048 | Make code self-testing: one command runs comprehensive tests; untested non-trivial code is unfinished; TDD is one route. | - | 10 | https://martinfowler.com/bliki/SelfTestingCode.html |
| FOWLER-049 | TDD is red, green, refactor with a test list; test first designs the interface. Separate from self-testing code. | C | 7 | https://martinfowler.com/bliki/TestDrivenDevelopment.html |
| FOWLER-050 | Scale testing weight to context; diff against known-good output where TDD does not fit. | C | 4 | https://www.youtube.com/watch?v=JDi3MSUd3zs |
| FOWLER-118 | Verify: run the tests yourself and give every piece of working LLM code a test. AI-era; backed by 048. | D | 4 | https://martinfowler.com/articles/202508-ai-thoughts.html |
| FOWLER-059 | Cure flaky causes mechanically: isolate state, no bare sleeps, wrap the clock, constrain resources. | - | 3 | https://martinfowler.com/articles/nonDeterminism.html |
| FOWLER-001 | Refactor in tiny behaviour-preserving steps, test after each; on failure revert and take a smaller step. | - | 9 | https://refactoring.com |
| FOWLER-002 | Refactoring means behaviour-preserving change; do not use the word for general cleanup or mixed changes. | - | 5 | https://refactoring.com |
| FOWLER-004 | Make the change easy, then make the easy change; prepare with a refactor first. | - | 5 | https://martinfowler.com/articles/preparatory-refactoring-example.html |
| FOWLER-005 | Wear one hat at a time: never change behaviour while refactoring, never refactor on red. | P, D | 4 | https://www.youtube.com/watch?v=vqEg37e4Mkw |
