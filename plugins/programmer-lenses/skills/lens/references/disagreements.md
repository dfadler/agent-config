# Disagreement map

Each `## DMnn` block records one axis on which two lens groups hold documented, opposing positions. A lens loads only the blocks it takes a side in: the `Grep` tool with pattern `^## DM04` and `-A 30`. The orchestrator reads the `tags:` and `max-severity:` lines of every block and the full block of a selected entry.

Block fields:

- `axis:` the question the lenses answer differently.
- `tags:` the target tags from `selection.md` that select the entry.
- `sides:` the lens slugs on side A, then side B, in `A | B` form.
- `max-severity:` the highest severity any position on each side can reach, in the same `A | B` order.
- Position lines: `- <A|B|ref> | <lens> | <ID> | <mark> | <max severity> | <position> | <URL>`. A `ref` line carries an id cited only under `Not disputed:`.
- `Not disputed:` the common ground, then `Settle here:` the file to read or the measurement that decides the entry, using evidence the caller supplies (`lens-log.txt`, `lens-stat.txt`) or a `grep` count the lens runs.

Severity of a position: a `C`, `D`, `K` or `P` mark gives `note`; an `S`, `T` or `I` mark gives `concern`; no mark gives `objection`; a position held by the `wall` or `thompson` lens never exceeds `concern`. A side takes the highest value among its positions. A panel row uses only the positions of the lenses that ran. An entry whose two sides are both `note` is skipped by selection.

Foreign ids appear only in this file, each with its URL on the same line. `check-lens-refs.ts` checks every id here against `ids.lock`. The ids `DM07`, `DM14` and `DM15` are retired and are not reused.

## DM01
axis: function size and extraction
tags: structure-only
sides: martin | fowler,pocock
max-severity: note | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | martin | MARTIN-001 | C | note | extract until nothing meaningful can be extracted | https://github.com/johnousterhout/aposd-vs-clean-code
- A | martin | MARTIN-015 | C,D | note | small files and functions are a style choice | https://www.youtube.com/watch?v=2a_ytyt9sf8
- B | fowler | FOWLER-017 | S,D | note | judge by the gap between name and body, not line count | https://martinfowler.com/bliki/FunctionLength.html
- B | pocock | POCOCK-028 | - | objection | deep modules with small interfaces | https://www.aihero.dev/how-to-make-codebases-ai-agents-love
- ref | - | ZAKAS-007 | - | - | cited under Not disputed | https://humanwhocodes.com/blog/2012/02/13/book-review-the-art-of-readable-code

Not disputed: none recorded.
Settle here: read the extracted helpers. Does the extraction hide state or add a file the reader must open (time until understanding, ZAKAS-007)? Evidence: the target; `no evidence in the target` when the function is untouched.

## DM02
axis: test shape and mock policy
tags: tests
sides: dodds,lonsdorf | martin,fowler
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | dodds | DODDS-003 | C | note | weight effort toward integration tests | https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications
- A | dodds | DODDS-004 | C | note | mostly integration, not exclusively | https://kentcdodds.com/blog/write-tests
- A | dodds | DODDS-011 | C | note | mock less; mocks trade confidence for convenience | https://kentcdodds.com/blog/the-merits-of-mocking
- A | dodds | DODDS-012 | C,D | note | avoid shallow rendering | https://kentcdodds.com/blog/why-i-never-use-shallow-rendering
- A | lonsdorf | LONSDORF-012 | - | objection | a pure core needs no mocks | https://funpress.github.io/mostly-adequate-guide-to-fp
- B | martin | MARTIN-052 | - | objection | layer the tests: stubbed business rules under the UI | https://www.youtube.com/watch?v=hG4LH6P8Syk
- B | martin | MARTIN-046 | C | note | mock only across significant architectural boundaries | https://blog.cleancoder.com/uncle-bob/2014/05/10/WhenToMock.html
- B | fowler | FOWLER-053 | C,P,D | note | balance tests as a pyramid | https://martinfowler.com/bliki/TestPyramid.html
- B | fowler | FOWLER-060 | - | objection | doubles for remote services plus contract tests | https://martinfowler.com/articles/nonDeterminism.html
- ref | - | DODDS-013 | - | - | cited under Not disputed | https://kentcdodds.com/blog/testing-implementation-details
- ref | - | BECK-033 | - | - | cited under Not disputed | https://www.youtube.com/watch?v=z9quxZsLcfo
- ref | - | POCOCK-040 | - | - | cited under Not disputed | https://www.aihero.dev/skill-test-driven-development-claude-code
- ref | - | MARTIN-041 | - | - | cited under Not disputed | https://blog.cleancoder.com/uncle-bob/2017/03/03/TDD-Harms-Architecture.html

Not disputed: tests assert behaviour, not implementation (DODDS-013, BECK-033, POCOCK-040, MARTIN-041 agree). Disputed: the ratio of test levels and the mock policy.
Settle here: which tests caught the last three regressions in the touched paths. Evidence: fix commits in `lens-log.txt` and the test level that failed first; `no evidence in the target` when the log is empty.

## DM03
axis: when to abstract
tags: plan
sides: lonsdorf,dodds,beck,fowler,tan | pocock,zakas,martin
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | lonsdorf | LONSDORF-008 | T | concern | rule of three before abstracting | https://www.youtube.com/watch?v=YR8zXjGcOWw
- A | dodds | DODDS-037 | C,D | note | avoid hasty abstractions; duplicate until the pattern is clear | https://kentcdodds.com/blog/aha-programming
- A | dodds | DODDS-038 | C | note | copy first; add the abstraction after a second use | https://kentcdodds.com/blog/aha-programming
- A | beck | BECK-017 | - | objection | waiting is a design technique | https://www.youtube.com/watch?v=PVMOCU2zjZg
- A | beck | BECK-011 | T | concern | YAGNI is a timing rule with two economic costs | https://newsletter.kentbeck.com/p/the-cost-yagni-was-never-about
- A | fowler | FOWLER-030 | - | objection | YAGNI weighs four costs of presumptive features | https://martinfowler.com/bliki/Yagni.html
- A | tan | TAN-062 | - | objection | abstract only when repetition shows the shape; duplication costs less than the wrong abstraction | https://www.softwaresessions.com/episodes/senior-engineers-and-baby-managers/
- B | pocock | POCOCK-028 | - | objection | design the small interface first | https://www.aihero.dev/how-to-make-codebases-ai-agents-love
- B | zakas | ZAKAS-039 | D,K,T | note | a permanent interface gets the most design time | https://www.youtube.com/watch?v=vXjVFPosQHw
- B | martin | MARTIN-092 | C | note | dependency inversion; extend by adding code | https://blog.cleancoder.com/uncle-bob/2014/05/12/TheOpenClosedPrinciple.html

Not disputed: do not build for a need nobody has. Disputed: how long to wait and who designs the interface first.
Settle here: the number of existing callers. Evidence: `grep -rn "<symbol>"` count run by the lens.

## DM04
axis: how to break an interface
tags: exported-surface
sides: torvalds,zakas | fowler,beck,thompson,wall
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | torvalds | TORVALDS-076 | K | note | do not break callers | https://lkml.iu.edu/hypermail/linux/kernel/0512.3/0985.html
- A | torvalds | TORVALDS-077 | D,T | note | keep old interface versions alongside new ones | https://lkml.iu.edu/hypermail/linux/kernel/0512.3/0985.html
- A | torvalds | TORVALDS-080 | - | objection | add user-visible interfaces with great caution | https://www.cs.utexas.edu/~witchel/S25-380L/papers/linus99opensources.html
- A | zakas | ZAKAS-068 | S,D,T | note | version and announce a public API | https://humanwhocodes.com/blog/2011/02/22/the-importance-of-being-versioned
- A | zakas | ZAKAS-069 | S,T | concern | treat a change that can flag new problems as breaking | https://developerexperience.buzzsprout.com/1806381/episodes/10224229-sustaining-open-source-nicholas-zakas-eslint
- B | fowler | FOWLER-074 | P | note | parallel change: expand, migrate, contract | https://martinfowler.com/bliki/ParallelChange.html
- B | beck | BECK-014 | - | objection | make big design changes interruptible | https://www.youtube.com/watch?v=BFFY9Zor6zw
- B | thompson | THOMPSON-074 | P | note | sweep early with a codemod (the Go team practice, not Thompson's own) | https://golang.google.cn/talks/2015/how-go-was-made.slide
- B | wall | WALL-038 | C | note | break compatibility once, completely | https://www.perl.com/pub/2000/10/23/soto2000.html/
- ref | - | FOWLER-020 | - | - | cited under Not disputed | https://martinfowler.com/bliki/PublishedInterface.html

Not disputed: a published interface needs a migration path (FOWLER-020). An internal export whose every caller sits in the diff has no dispute.
Settle here: callers outside the package, and whether the package is published. Evidence: `grep -rn "<symbol>"` outside the package path; `private` field in the package `package.json`.

## DM05
axis: tdd strictness
tags: tests
sides: martin,beck,pocock,fowler | dodds,crockford,thompson
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | martin | MARTIN-021 | C | note | the three laws of TDD | https://blog.cleancoder.com/uncle-bob/2014/12/17/TheCyclesOfTDD.html
- A | beck | BECK-029 | C | note | TDD as anxiety management and a next small step | https://newsletter.pragmaticengineer.com/p/how-kent-beck-shapes-the-software
- A | beck | BECK-030 | C | note | canon TDD loop | https://www.youtube.com/watch?v=C5IH0ABmyc0
- A | beck | BECK-031 | C | note | judge TDD and test depth by trade-offs | https://www.youtube.com/watch?v=YNw4baDz6WA
- A | pocock | POCOCK-039 | C | note | one test, one implementation, vertical slices | https://www.aihero.dev/skill-test-driven-development-claude-code
- A | fowler | FOWLER-048 | - | objection | self-testing code: one command runs the checks | https://martinfowler.com/bliki/SelfTestingCode.html
- A | fowler | FOWLER-049 | C | note | red-green-refactor with a written test list | https://martinfowler.com/bliki/TestDrivenDevelopment.html
- B | dodds | DODDS-021 | - | objection | TDD in three situations; skip it while exploring | https://kentcdodds.com/blog/when-i-follow-tdd
- B | crockford | CROCKFORD-141 | C | note | unit tests overrated; prefer property-based tests | https://www.youtube.com/watch?v=DxnYQRuLX7Q
- B | thompson | THOMPSON-004 | - | concern | settle design disputes by building the alternatives | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson
- ref | - | FOWLER-050 | - | - | cited under Not disputed | https://www.youtube.com/watch?v=JDi3MSUd3zs
- ref | - | TAN-095 | - | - | cited under Not disputed | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/05-build-and-clean.md

Not disputed: prove behaviour with a failing-then-passing run. Disputed: whether the test comes first for every line. FOWLER-050 is the same lens on the other side: scale testing weight to the software and context.
Settle here: is the code exploratory or a defect fix with a known cause. Evidence: the diff adds a new module with no callers (exploratory) or fixes a reported failure.

## DM06
axis: comments
tags: error-handling
sides: martin,tan,pocock | zakas,crockford
max-severity: concern | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | martin | MARTIN-006 | C | note | a comment is a last resort | https://blog.cleancoder.com/uncle-bob/2017/02/23/NecessaryComments.html
- A | tan | TAN-094 | C | note | a comment explaining surprise is a refactor flag | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/05-build-and-clean.md
- A | pocock | POCOCK-057 | S | concern | a large workaround comment means redesign | https://www.youtube.com/watch?v=jVBlkOF8sHk
- B | zakas | ZAKAS-009 | S | concern | comment purpose, hard algorithms and odd code | https://www.youtube.com/watch?v=pebHk8S5c6o
- B | crockford | CROCKFORD-017 | - | objection | comment the why and keep it current | https://www.crockford.com/code.html

Not disputed: none recorded.
Settle here: the repo convention. Evidence: the convention files the caller passed.

## DM08
axis: process weight before code
tags: plan
sides: osmani,zakas | thompson,torvalds,pocock,tan
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | osmani | OSMANI-001 | - | objection | brief, then spec, reviewed before code | https://addyosmani.com/blog/good-spec/
- A | zakas | ZAKAS-147 | S | concern | staged personas for AI-assisted work | https://humanwhocodes.com/blog/2025/06/persona-based-approach-ai-assisted-programming
- B | thompson | THOMPSON-003 | - | concern | grow the system from the next thing needed | https://www.youtube.com/watch?v=8E2cCqAS9AM
- B | torvalds | TORVALDS-056 | - | objection | read the code first; start with small fixes | https://github.com/torvalds/linux/blob/master/Documentation/process/howto.rst
- B | torvalds | TORVALDS-050 | - | objection | one logical change per patch (project document) | https://docs.kernel.org/process/submitting-patches.html
- B | pocock | POCOCK-001 | C | note | interview the human first | https://www.aihero.dev/my-grill-me-skill-has-gone-viral
- B | pocock | POCOCK-020 | C | note | the spec is a disposable destination | https://www.youtube.com/watch?v=F3lL98Pj90o
- B | tan | TAN-060 | C | note | answer open questions with a prototype; plan after the design settles | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/04-design.md

Not disputed: none recorded.
Settle here: diff size and layers touched, and the user's stated preference. Evidence: `lens-stat.txt` and the user's constraints.

## DM09
axis: cleanup: morality, economics, scope
tags: structure-only
sides: martin | fowler,beck,tan,osmani
max-severity: note | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | martin | MARTIN-107 | C | note | leave the module cleaner than found | https://www.youtube.com/watch?v=Wibk0IfjfaI
- B | fowler | FOWLER-040 | C | note | argue for cleanup in economic terms | https://www.infoq.com/articles/book-review-refactoring-second-edition
- B | fowler | FOWLER-009 | - | objection | leave stable, rarely touched code alone | https://www.artima.com/intv/refactor.html
- B | beck | BECK-006 | - | objection | tidy first is a when-and-how-much question | https://www.youtube.com/watch?v=XmsyvStDuqI
- B | tan | TAN-091 | S | concern | subtract before you add | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/08-principles.md
- B | osmani | OSMANI-019 | - | objection | touch only what was asked | https://addyosmani.com/blog/agent-skills/

Not disputed: none recorded.
Settle here: will this file change again soon. Evidence: per-path commit counts in `lens-log.txt`.

## DM10
axis: who reads agent code and how a claim is checked
tags: large
sides: beck,fowler,osmani,zakas | martin,dodds,tan
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | beck | BECK-063 | - | objection | distrust the agent report; verify with tests it cannot touch | https://www.heavybit.com/library/podcasts/o11ycast/ep-80-augmented-coding-with-kent-beck
- A | beck | BECK-064 | - | objection | read the tests and the agent code every time | https://www.youtube.com/watch?v=ouGJSC5SdRQ
- A | fowler | FOWLER-118 | D | note | run the tests yourself; do not just trust | https://martinfowler.com/articles/202508-ai-thoughts.html
- A | osmani | OSMANI-046 | - | objection | read test changes more closely than code changes | https://addyosmani.com/blog/agentic-code-review/
- A | zakas | ZAKAS-157 | S | concern | review generated code before it ships | https://www.youtube.com/watch?v=JpXUcXor9YU
- B | martin | MARTIN-191 | C | note | stop reading line by line; review structure and metrics | https://www.youtube.com/watch?v=5kCISBJwoZo
- B | martin | MARTIN-056 | - | objection | ship with a quick, sure, repeatable proof | https://www.youtube.com/watch?v=p0O1VVqRSK0
- B | dodds | DODDS-115 | C | note | review the outcome behind automated gates | https://kentcdodds.com/blog/building-semantic-search-on-my-content
- B | tan | TAN-032 | - | objection | review evidence (video, screenshots, proofs), not just diffs | https://hexis.ltd/en/articles/all-code-is-slop

Not disputed: a claim is proved by a run. Disputed: how much of the code a human reads.
Settle here: does the change touch a path the repo marks risky. Evidence: the convention files and `lens-stat.txt`.

## DM11
axis: memoization and the compiler
tags: react-state, perf-claim
sides: dodds,crockford | tan
max-severity: objection | note

Sides (side | lens | id | mark | max severity | position | url):
- A | dodds | DODDS-059 | - | objection | do not memoize by default; fix the slow render first | https://kentcdodds.com/blog/usememo-and-usecallback
- A | crockford | CROCKFORD-061 | - | objection | measure before optimizing | https://www.crockford.com/pp/managing.pptx
- B | tan | TAN-103 | D,S | note | let the compiler memoize new code (thin evidence, DM11 cap) | https://react.dev/blog/2025/10/07/react-compiler-1
- B | tan | TAN-106 | D | note | confirm the compiler ran (resolved by detection, DM11 cap) | https://www.youtube.com/watch?v=lvhPq5chokM

Not disputed: none recorded. Detection resolves the entry.
Settle here: the `compiler=` value in the `Detected:` line. `on`: no hand memoization. `off` or `unknown`: measure first. TAN-103 has thin evidence and prints as a `note`.

## DM12
axis: where state lives
tags: react-state
sides: pocock | dodds,tan
max-severity: note | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | pocock | POCOCK-035 | C | note | centralize state in reducers or machines | https://www.youtube.com/watch?v=n_5EDfJ6-uA
- B | dodds | DODDS-054 | - | objection | keep state local; lift only to the common ancestor | https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster
- B | tan | TAN-072 | D | note | data down, actions up | https://no.lol/2015-12-03-ember-js-goodbye-mvc/
- ref | - | DODDS-051 | - | - | cited under Not disputed | https://kentcdodds.com/blog/stop-using-isloading-booleans
- ref | - | POCOCK-092 | - | - | cited under Not disputed | https://reactiflux.com/transcripts/matt-pocock_mapleleaf

Not disputed: one status value beats a set of booleans (DODDS-051, POCOCK-092). Disputed: where the state lives.
Settle here: how many components read the state. Evidence: `grep -rn "<state hook or store name>"` count run by the lens.

## DM13
axis: does every correction become a check
tags: perf-claim, types-boundary
sides: tan,pocock | osmani,tan
max-severity: objection | objection

Sides (side | lens | id | mark | max severity | position | url):
- A | tan | TAN-037 | S | concern | every correction becomes a deterministic check | https://cho.sh/7D77B5
- A | tan | TAN-041 | - | objection | write the lint rule first, then clean up | https://www.youtube.com/watch?v=NjoZoUm85x0
- A | pocock | POCOCK-044 | C | note | add custom lint rules freely | https://www.youtube.com/watch?v=n_5EDfJ6-uA
- B | osmani | OSMANI-022 | - | objection | add a constraint only after a real failure | https://addyosmani.com/blog/agent-harness-engineering/
- B | tan | TAN-047 | - | objection | start smaller; add a check only when the failure repeats | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/09-make-it-yours.md

The same lens (tan) holds both positions; both print. Not disputed: a repeated failure deserves a check.
Settle here: has the failure occurred twice. Evidence: `lens-log.txt` and the review comments the caller supplies.
