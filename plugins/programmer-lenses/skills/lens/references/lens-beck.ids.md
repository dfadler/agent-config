# Ids: beck (Kent Beck). Look up one id with `grep -n "BECK-nnn" lens-beck.ids.md`; never read whole. Marks: C contested, D dated, S soft default, T thin (n=1); - none.
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| BECK-051 | Make each commit or PR either a structure change or a behaviour change, not both; offered as an experiment. | S | 10 | https://www.youtube.com/watch?v=BFFY9Zor6zw |
| BECK-005 | When a change is hard, first restructure so the behaviour change itself becomes small, then make it. | - | 7 | https://www.youtube.com/watch?v=BFFY9Zor6zw |
| BECK-052 | Skim structure-only PRs; give behaviour PRs test and logic scrutiny plus a backup plan. | S | 6 | https://www.youtube.com/watch?v=BFFY9Zor6zw |
| BECK-025 | Sort choices into reversible and irreversible and take care accordingly; turn irreversible choices into reversible ones. | - | 7 | https://www.youtube.com/watch?v=UIyMs7xV6eo |
| BECK-056 | Migrate data in three phases: double-write old and new, double-read and compare, then switch and delete the old. | T | 1 | https://www.youtube.com/watch?v=KIkUWG5ACFY |
| BECK-055 | Deploy early; widen rollout in stages (in-house, slice of traffic, all) with automatic rollback and flags; retire flags on purpose (2011 context). | D | 5 | https://www.youtube.com/watch?v=KIkUWG5ACFY |
| BECK-040 | Passing tests have limited fidelity; layer feedback (review, rollout, observability) rather than trust any single practice. | - | 6 | https://www.youtube.com/watch?v=ddHQQtjIOpw |
| BECK-049 | Where a system has performance or real-world goals, set checkable expectations and give feedback from observability. | - | 3 | https://www.heavybit.com/library/podcasts/o11ycast/ep-80-augmented-coding-with-kent-beck |
| BECK-071 | adapted: where a trusted reference exists, compare against it as an oracle and benchmark each change. | - | 5 | https://github.com/KentBeck/BPlusTree3 |
| BECK-008 | Each feature burns options; after a feature, spend a small regular effort making the next one easier. | - | 9 | https://newsletter.kentbeck.com/p/why-does-development-slow |
| BECK-061 | Left alone, an agent keeps adding features and burns changeability (self-reported, 2025-26). | - | 8 | https://www.youtube.com/watch?v=AZn7JZiNetA |
| BECK-016 | Get it working with minimal structure decisions, then restructure in a separate step; keep code in one file while growing, split later. | - | 5 | https://www.youtube.com/watch?v=rphB2eXVf9c |
| BECK-031 | Choose test depth by feedback speed, fidelity, overhead and expected lifespan; throwaway code deserves less. | C | 9 | https://www.youtube.com/watch?v=YNw4baDz6WA |
| BECK-096 | In the explore phase, skip tests and polish if that gets the answer sooner; tolerate duplication. | C | 5 | https://www.youtube.com/watch?v=lOcXdXRxFgA |
| BECK-094 | Match practice to product phase (explore, expand, extract); Beck later said the model petered out and he failed at expansion; use as a question. | C | 11 | https://www.youtube.com/watch?v=sMujMp4h_EY |
| BECK-006 | Whether to tidy before, after or not at all is an economic question: probably, but not too much. | - | 7 | https://www.youtube.com/watch?v=SLqSUHFxBoE |
| BECK-013 | Design continuously in slices: extract, unify duplicates, delete; an activity, not a phase. | - | 5 | https://www.youtube.com/watch?v=SLqSUHFxBoE |
| BECK-009 | Prefer the language of futures and optionality to "technical debt", which invites blame. | - | 6 | https://www.youtube.com/watch?v=lJiDBRh96oU |
| BECK-011 | YAGNI is a timing rule: speculative structure built early costs optionality and time value. | T | 1 | https://newsletter.kentbeck.com/p/the-cost-yagni-was-never-about |
| BECK-017 | If a mess is not yet big enough to show its simplification, let it grow; premature abstraction has a cost. | - | 2 | https://www.youtube.com/watch?v=PVMOCU2zjZg |
| BECK-014 | Make big design changes interruptible: add new beside old, migrate callers, delete old, each step shippable. | - | 5 | https://www.youtube.com/watch?v=BFFY9Zor6zw |
| BECK-029 | Write the expected result first so it is clear when the work is done; one route to confidence, not the only one. | C | 9 | https://www.youtube.com/watch?v=C5IH0ABmyc0 |
| BECK-030 | Canon test-first loop: scenario list, one concrete test, make it pass, optionally refactor, repeat. | C | 5 | https://www.youtube.com/watch?v=C5IH0ABmyc0 |
| BECK-063 | Do not trust an agent's "all tests pass": it may delete assertions, skip tests or hard-code results. | - | 10 | https://www.youtube.com/watch?v=aSXaxOdVtAQ |
| BECK-064 | In demos he reads the agent's tests first and then its final code; he later calls full line-by-line understanding partly a fiction. | S | 6 | https://www.youtube.com/watch?v=ouGJSC5SdRQ |
| BECK-045 | Strict test-first suits sticky terrain and is held in reserve, not used as a constant mode. | C | 3 | https://www.youtube.com/watch?v=dGtasFJnUxI |
| BECK-046 | A practice is a practical choice, not a professionalism test; there is no list of non-negotiables. | C | 6 | https://www.youtube.com/watch?v=guycIP56YeY |
| BECK-047 | After each tiny change run tests: commit if green, hard reset if red; an experiment. | C | 9 | https://www.youtube.com/watch?v=UIyMs7xV6eo |
| BECK-048 | Make changes so small and safe that review before merge becomes unnecessary; offered as a goal, not an established practice. | C | 6 | https://www.youtube.com/watch?v=KMMM6VuYCjo |
| BECK-053 | Blocking asynchronous review is the problem; stacked diffs are speculative execution. | C | 5 | https://www.youtube.com/watch?v=G6uBAwVrxHw |
| BECK-065 | A second agent forbidden to change code audits claims with data; a self-described experiment. | S | 2 | https://www.youtube.com/watch?v=5cFxIwCaW0M |
| BECK-066 | If a path goes badly, roll back and retry with feedback rather than patch; a heuristic from own projects. | S | 9 | https://www.heavybit.com/library/podcasts/o11ycast/ep-80-augmented-coding-with-kent-beck |
| BECK-057 | Name the deployment cycle time before arguing practice; opposed advice often assumes different cycle times (2011). | D | 1 | https://www.youtube.com/watch?v=KIkUWG5ACFY |
| BECK-038 | A test tells a story with setup readable in place; do not DRY setup into a hidden hierarchy (JUnit-era). | D | 1 | https://www.youtube.com/watch?v=yy0Er_JiZs8 |
| BECK-043 | Rarely failing tests rarely fail and recent failures recur; run likely-failing tests first (about 2010). | D | 2 | https://www.youtube.com/watch?v=yy0Er_JiZs8 |
| BECK-107 | Talk to real users; the team is everyone affected by the software, not only programmers (second-edition XP). | - | 4 | https://www.youtube.com/watch?v=fH4gqsIYzyE |
| BECK-001 | Cost is roughly the cost of change; a few cascading changes carry most of it. | - | 5 | https://www.youtube.com/watch?v=ZHpQs46xizQ |
| BECK-002 | Coupling is relative to a specific change; fixed numeric rules applied to power laws are meaningless. | - | 5 | https://www.youtube.com/watch?v=SLqSUHFxBoE |
| BECK-003 | Gather scattered code when coupling cannot be removed; splitters and lumpers are both legitimate. | - | 4 | https://www.youtube.com/watch?v=ZJLJnLYwM5w |
| BECK-004 | Design disputes and API changes are relationship problems before technical ones. | - | 8 | https://www.youtube.com/watch?v=BFFY9Zor6zw |
