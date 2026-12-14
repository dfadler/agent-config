Ids for Thompson. Looked up by `grep -n "THOMPSON-nnn"`; never read whole. Marks: C contested, D dated, S soft, K kernel rule applied outside its domain, P not attributable to Thompson, T thin (n=1).
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| THOMPSON-038 | Too many new interacting concepts and ample money produced an unbuildable system; stage one new concept at a time. | - | 5 | https://www.youtube.com/watch?v=rDyoiy04g3c |
| THOMPSON-003 | Grow the system from the next thing needed; build the smallest next increment and avoid up-front frameworks. | - | 7 | https://www.youtube.com/watch?v=8E2cCqAS9AM |
| THOMPSON-002 | Make a tool work for the requester's own workflow before adding generality. | - | 7 | https://cseweb.ucsd.edu/~ricko/CSE80/Unix_TimeSharing_System_cacm.html |
| THOMPSON-033 | Think on a request, ship a small version quickly, and name it with care. | - | 3 | https://www.youtube.com/watch?v=EY6q5dv_B-o |
| THOMPSON-001 | Understand and build from the smallest working piece upward; stated as a personal cognitive style, not a rule. | S | 2 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-004 | Settle a design dispute by building small versions of both and comparing measured results. | - | 2 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-005 | Design as try, discard, repeat. Reference only; no operational rule. | T | 1 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-030 | adapted: a delayed-write cache cuts disk traffic but weakens error reporting and risks data loss; list failure modes beside the speed gain. | D,K,T | 1 | https://archive.org/details/bstj57-6-1931 |
| THOMPSON-018 | Document limits and weak spots plainly in a known-limits note. | D | 3 | https://archive.org/details/bstj57-6-1931 |
| THOMPSON-019 | Teach through short worked examples in documentation. | T | 1 | https://www.talisman.org/b-manual.html |
| THOMPSON-035 | adapted: for state-heavy logic, build an explicit state machine and enumerate its transitions in tests. | K,T | 1 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-074 | Go-team practice: make sweeping changes early and ship a mechanical migration tool with the break. | P | 2 | https://golang.google.cn/talks/2015/how-go-was-made.slide |
| THOMPSON-009 | adapted: prefer the smaller implementation one reader can hold in mind; treat growth in size as a cost. | K | 2 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-054 | Prefer plain language features; avoid constructs a reviewer cannot hold in mind. Introspective evidence. | C,S | 4 | https://www.youtube.com/watch?v=xKNaCzdn6sY |
| THOMPSON-060 | Prefer one idiom per task over languages large enough that each team picks a subset; 2009 C++ view. | C,D | 3 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-078 | Prefer a small language and the standard library; a personal practice, not a stated rule. | C,S | 5 | https://www.youtube.com/watch?v=NTrAISNdf70 |
| THOMPSON-103 | Hold the code in mind well enough to review a day's diff away from the machine; single-author, secondhand. | S,T | 1 | https://bryanpendleton.blogspot.com/2009/12/coders-at-work-ken-thompson.html |
| THOMPSON-109 | Estimate the cost of each idea and drop the very expensive ones early. | S,T | 1 | https://www.youtube.com/watch?v=ua9QEKffpdE |
| THOMPSON-112 | Define a collection as finite and measurable so completion is testable; a personal project. | S,T | 1 | https://www.youtube.com/watch?v=kaandEt_pKw |
| THOMPSON-006 | adapted: before adding an API, check whether an existing small primitive covers it. | K | 2 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-011 | adapted: offer one common way to do each task; accept complexity only if it can be contained. | K,T | 1 | https://archive.org/details/bstj57-6-1931 |
| THOMPSON-015 | Look first for deletions that remove bug sources; a paraphrase of a role, not a stated rule. | S,T | 1 | https://bryanpendleton.blogspot.com/2009/12/coders-at-work-ken-thompson.html |
| THOMPSON-063 | Do not automate what is small and fiddly; estimate whether hand-writing is cheaper. | D,T | 1 | https://plan9.io/sources/plan9/sys/doc/compiler.ms |
| THOMPSON-020 | Compose small filters through pipes instead of adding options to every command. | T | 1 | https://cseweb.ucsd.edu/~ricko/CSE80/Unix_TimeSharing_System_cacm.html |
| THOMPSON-022 | Make tools filters: print only data to stdout so output can feed the next tool. | T | 1 | https://www.youtube.com/watch?v=EY6q5dv_B-o |
| THOMPSON-021 | Pipes were simple once the pieces existed. Reference only; no operational rule. | T | 1 | https://www.youtube.com/watch?v=EY6q5dv_B-o |
| THOMPSON-007 | adapted: keep a boundary that may later be remote explicit instead of blurring local and remote. | K,T | 1 | https://www.cs.princeton.edu/courses/archive/spring03/cs333/thompson |
| THOMPSON-010 | adapted: keep policy out of the core; put configurable policy in replaceable layers. | K,T | 1 | https://archive.org/details/bstj57-6-1931 |
| THOMPSON-083 | Hide representation choices behind a small stable interface so a large change is a small swap. | T | 1 | https://plan9.io/sys/doc/utf.html |
| THOMPSON-053 | When an abstraction fails on a real task, change it and retry; measure the size cost of a higher-level rewrite. | - | 8 | https://cseweb.ucsd.edu/~ricko/CSE80/Unix_TimeSharing_System_cacm.html |
| THOMPSON-037 | Take a cheap snapshot before a risky wide change; bisect on regression. A personal method. | S | 2 | https://www.youtube.com/watch?v=EoYUZtZl02g |
| THOMPSON-105 | When a regression is reported, find the one change by bisecting before theorizing. | T | 1 | https://www.youtube.com/watch?v=OmVHkL0IWk4 |
| THOMPSON-016 | adapted: keep the edit-build-test loop fast; a quick check beats a full pipeline while iterating. | K | 3 | https://www.youtube.com/watch?v=8E2cCqAS9AM |
| THOMPSON-069 | Go-team practice: no option or API without agreement of all owners; three trusted people, pre-release. | S | 5 | https://golang.google.cn/talks/2015/how-go-was-made.slide |
| THOMPSON-071 | Go-team practice: defer an unclear design decision and ship the parts that do not depend on it. | P,T | 1 | https://golang.google.cn/talks/2015/how-go-was-made.slide |
| THOMPSON-070 | Go-team practice: write the contract or spec with a runnable example before implementing. | P | 2 | https://golang.google.cn/talks/2015/how-go-was-made.slide |
| THOMPSON-067 | Secondhand report: forbid nested includes; flag transitive pulls that are not needed. | P | 2 | https://go.dev/talks/2012/splash.article |
| THOMPSON-068 | adapted: when build time is the complaint, examine dependency structure before micro-optimizing the compiler. | K | 6 | https://www.youtube.com/watch?v=NTrAISNdf70 |
| THOMPSON-066 | Keep language extensions small and aimed at real needs. Reference only; no operational rule. | D,T | 1 | https://plan9.io/sources/plan9/sys/doc/compiler.ms |
| THOMPSON-076 | Pike's rationale: small implicit interfaces over type hierarchies; Thompson only co-discussed the origin problem. | P | 2 | https://go.dev/talks/2012/splash.article |
