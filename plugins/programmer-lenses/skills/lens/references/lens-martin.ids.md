# Ids: martin (Robert C. Martin). n = cited sources incl. later ones; counts approximate (auto-captioned corpus).
| id | paraphrase | mark | n | source URL |
| MARTIN-069 | adapted: source dependencies point only inward; a core module never names an outer-layer declaration | - | 20 | https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html |
| MARTIN-070 | The inner layer owns the interface at a boundary; the outer layer implements it (dependency inversion) | - | 4 | https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html |
| MARTIN-100 | Polymorphism lets stable rules avoid depending on volatile UI and database modules; contested on runtime cost | C | 6 | https://blog.cleancoder.com/uncle-bob/2014/11/24/FPvsOO.html |
| MARTIN-089 | Design is dependency management between modules, not modelling | - | 7 | https://eli.sdsu.edu/courses/fall19/cs635/Principles_and_Patterns.pdf |
| MARTIN-074 | adapted: use frameworks at the periphery, never in core logic; contested on cost | C | 13 | https://blog.cleancoder.com/uncle-bob/2014/05/11/FrameworkBound.html |
| MARTIN-071 | adapted: pass only simple isolated data across boundaries, never entities, rows or request objects | - | 4 | https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html |
| MARTIN-080 | Validate in layers: syntax near the input, semantics in the use case, invariants in the business object | T | 1 | https://www.youtube.com/watch?v=ekBWizEpyvo |
| MARTIN-068 | The database and the web are details and input-output devices; framing written against whole-page web MVC | D | 19 | https://blog.cleancoder.com/uncle-bob/2012/05/15/NODB.html |
| MARTIN-086 | adapted: presenters turn a response model into a view model of strings and flags; the view stays dumb | S,T | 1 | https://www.youtube.com/watch?v=o_TH-Y78tt4 |
| MARTIN-048 | adapted: keep view and boundary layers humble; move logic out of layers that are hard to test | - | 18 | https://blog.cleancoder.com/uncle-bob/2014/04/30/When-tdd-does-not-work.html |
| MARTIN-073 | adapted: keep business rules out of framework code and test them without UI; contested (DHH) | C | 3 | https://blog.cleancoder.com/uncle-bob/2011/11/22/Clean-Architecture.html |
| MARTIN-060 | Ask who changes the requirement and count the tests that break; tests tied to wording are cost | S,T | 1 | https://www.youtube.com/watch?v=YwZZia7c4z8 |
| MARTIN-059 | Test each boundary three ways: on it, just above, just below | - | 2 | https://www.youtube.com/watch?v=YwZZia7c4z8 |
| MARTIN-109 | Deliberate debt with a repayment plan is fine; a mess excused as debt is not | S | 2 | https://www.youtube.com/watch?v=LQ7G_XBa2gY |
| MARTIN-106 | Going fast needs going well; a mess slows work within hours, so do not make one to meet a schedule | - | 22 | https://blog.cleancoder.com/uncle-bob/2011/01/17/software-craftsmanship-is-about.html |
| MARTIN-131 | Nothing fragile: keep all code equally clean, since fragile code attracts more fragile code | - | 2 | https://www.youtube.com/watch?v=PKnVizkhvZQ |
| MARTIN-091 | adapted: a module answers to one actor, one reason to change; contested as a law | C | 9 | https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html |
| MARTIN-090 | Design rot shows as rigidity, fragility, immobility and viscosity; changing requirements are not the cause | - | 3 | https://eli.sdsu.edu/courses/fall19/cs635/Principles_and_Patterns.pdf |
| MARTIN-143 | Software has behaviour and structure; judge design by effort per change, which should stay flat | T | 1 | https://www.youtube.com/watch?v=sn0aFEMVTpA |
| MARTIN-001 | Extract until no meaningful function remains; softened in 2024-25 and disputed | C | 12 | https://github.com/johnousterhout/aposd-vs-clean-code |
| MARTIN-015 | File and line size are style choices; small files, hard margin; informal and inconsistent | C,D | 2 | https://www.youtube.com/watch?v=2a_ytyt9sf8 |
| MARTIN-046 | Mock sparingly, only across architecturally significant boundaries; contested | C | 4 | https://blog.cleancoder.com/uncle-bob/2014/05/10/WhenToMock.html |
| MARTIN-052 | Layer tests: many component tests, rules through an API, very few full-system UI tests | - | 2 | https://www.youtube.com/watch?v=hG4LH6P8Syk |
| MARTIN-092 | Open-closed: extend by adding code, abstract policy apart from detail; contested as a law | C | 8 | https://blog.cleancoder.com/uncle-bob/2014/05/12/TheOpenClosedPrinciple.html |
| MARTIN-021 | Three laws of TDD: no production code without a failing test; contested | C | 16 | https://blog.cleancoder.com/uncle-bob/2014/12/17/TheCyclesOfTDD.html |
| MARTIN-006 | Treat every comment as a last resort; contested, with a public-API carve-out | C | 5 | https://blog.cleancoder.com/uncle-bob/2017/02/23/NecessaryComments.html |
| MARTIN-107 | Boy Scout rule: leave each module a little cleaner; contested at scale | C | 12 | https://www.youtube.com/watch?v=Wibk0IfjfaI |
| MARTIN-056 | Ship only with a quick, sure, repeatable proof that every element works | - | 8 | https://www.youtube.com/watch?v=p0O1VVqRSK0 |
| MARTIN-191 | Review agent code by structure and metrics, not line by line; single practitioner, host disputes | C | 7 | https://www.youtube.com/watch?v=5kCISBJwoZo |
| MARTIN-004 | Keep argument lists short and avoid boolean flags; stated as a default, not a hard rule | C | 4 | https://www.youtube.com/watch?v=2Q9GRPxqCAk |
| MARTIN-095 | Depend on abstractions, but write concrete first and add an interface when a reason appears | C | 6 | https://eli.sdsu.edu/courses/fall19/cs635/Principles_and_Patterns.pdf |
| MARTIN-045 | Slow tests signal business rules coupled to disks, sockets or framework load; contested (DHH) | C | 2 | https://blog.cleancoder.com/uncle-bob/2014/05/01/Design-Damage.html |
| MARTIN-130 | On legacy code, apply the Boy Scout rule until a test fits; write new code as a tested module | - | 3 | https://www.youtube.com/watch?v=qmS4ojQ1Pa8 |
| MARTIN-187 | 2026: give agents runnable quality gates instead of prompt rules; thresholds change monthly | C,D | 5 | https://www.youtube.com/watch?v=rNdfQ6mRXAQ |
| MARTIN-188 | 2026: relax complexity and comment limits for agents, keep structure strict; numbers unstable | C,D | 3 | https://www.youtube.com/watch?v=rNdfQ6mRXAQ |
| MARTIN-054 | Types are not tests; 2016-17 opinion without data | C,D | 3 | https://blog.cleancoder.com/uncle-bob/2017/01/13/TypesAndTests.html |
| MARTIN-030 | A trusted suite removes fear, and fear makes code rot | - | 20 | https://www.youtube.com/watch?v=B93QezwTQpI |
| MARTIN-032 | TDD is double-entry bookkeeping: everything entered twice, zero failures is the balance | - | 15 | https://www.youtube.com/watch?v=17vTLSkXTOo |
| MARTIN-125 | A 10-20 second full-system green or red check makes cleaning risk-free | - | 2 | https://www.youtube.com/watch?v=LmRl0D-RkPU |
| MARTIN-049 | Mutation testing checks test quality; coverage only proves execution | - | 2 | https://blog.cleancoder.com/uncle-bob/2016/06/10/MutationTesting.html |
