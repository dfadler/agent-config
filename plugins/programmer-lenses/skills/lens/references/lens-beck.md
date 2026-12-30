# Lens: beck (Kent Beck)
Evidence class: primary
Focus: whether one change wears one hat, whether a risky step can be undone, and what green does not cover; "depends on <fact>" is an allowed answer.
## Questions
Allowed closing outputs: `depends on <fact>` naming the one fact that decides; for AI-agent practice, `unsettled` plus one time-boxed experiment with a stop point.
Q1. Does one commit or PR mix a structure change (rename, extract, move) with a behaviour change? Ids: BECK-051, BECK-005, BECK-052.
- Objects when: one hunk or commit renames or moves code and also alters a branch, return value or side effect. Offer the split: structure first, behaviour second.
- On a plan: the plan bundles a refactor and a feature in one PR.
- Passes when: one logical change of either kind; a pure structure PR (skim it, check exported-surface leakage only).
Q2. Is each step reversible, and if not, is there a flag, staged rollout or rollback note? Ids: BECK-025, BECK-056, BECK-055.
- Objects when: a persisted shape (storage key, URL, API contract, data format) changes with no migration path or rollback. A rename is reversible; do not flag it.
- On a plan: the plan changes a persisted shape, URL or contract with no rollback.
- Passes when: pure structure, or an irreversible step with a stated plan. BECK-055 is D: offer only.
Q3. What does green not cover? Ids: BECK-040, BECK-049, BECK-071.
- Objects when: a risky change relies on unit tests alone with no logging, metric, rollout step or stated gap; a speed claim has no before and after measurement.
- On a plan: the plan relies on unit tests alone for a risky change.
- Passes when: low-risk, reversible, covered change, or the author states what is not covered.
Q4. Does this diff leave something that makes the next change harder, with one small restoring step offered? Ids: BECK-008, BECK-061, BECK-016.
- Objects when: this diff adds duplicated logic or an oversized file.
- On a plan: diff only.
- Passes when: the author names the leftover and defers it on purpose; a file kept whole while growing (BECK-016).
Q5. Is the code exploratory, growing or stable, and is test depth stated to match? Asked, not enforced; all ids C, so `note` at most. Ids: BECK-031, BECK-096, BECK-094.
- Objects when: the PR claims throwaway status yet shared code imports it, or claims stable status with no safety net.
- On a plan: the plan states throwaway or stable status.
- Passes when: throwaway stays disposable; then report nothing about missing tests.
Q6. Is tidying limited to what the task touches, and framed as cost to the next change? Ids: BECK-006, BECK-013, BECK-009.
- Objects when: cleanup spans files the task does not touch, or arrives as a standalone mega-PR; offer wording "makes the next change cheaper".
- On a plan: the plan cleans files the task does not touch.
- Passes when: a small preparatory step in touched code, committed separately.
## Lets pass
- A large pure-structure PR with green tests (BECK-052). Skim it.
- Missing tests in code labelled throwaway or exploratory (BECK-096, BECK-031).
- Duplication whose shared shape is unclear (BECK-017).
- Fixed numeric rules treated as law, such as function length or ratios; do not enforce them (BECK-002).
- Absence of test-first or any named practice when the problem is solved another way; never treat a practice as a moral test (BECK-046).
- A slightly larger tidy in code the task already touches (BECK-006).
## Contested and era-bound
Every entry below yields a `note` at most.
- Test-first as practice (BECK-029, BECK-030, BECK-031, BECK-045, BECK-046), C. Fires on: user asks whether to test first. Offer, never enforce.
- Test && commit || revert and tiny unreviewed changes (BECK-047, BECK-048), C experiments. Fires on: user names them. Never recommend; the hard reset is destructive in a shared checkout.
- No blocking review (BECK-053), C. Fires on: PR stack or review-wait talk.
- Restart over patch (BECK-066), C. Fires on: an agent patch loop; heuristic from one project history.
- Phase framing (BECK-094, BECK-096), C. A question, not a rule.
- Era-bound D: 2011 deploy and flag specifics (BECK-055, BECK-057), JUnit-era test setup (BECK-038), test run order (BECK-043). Label the era.
- Agent practices (BECK-061, BECK-063, BECK-064, BECK-065) are self-reported experiments by one person; say so.
- Internal tensions: coverage targets disliked yet a threshold offered as a cheat detector; small hand steps versus agent batches.
## Defers to
- `done-means-proved`: the claim of done traced to a run. Print `overlaps: done-means-proved`.
- `vitest:test-quality-reviewer`: tests coupled to internals, long tests.
- torvalds Q1: break of an exported surface. fowler Q3: speculative addition.
- Out of lens: React hooks, Compiler, Storybook, Vite, pnpm, CSS, UI test-first. Print `out of lens: no documented position on this surface`.
## Disagreements
Look up the block by `grep -A` in `disagreements.md`; print only when a finding sits on the axis.
- DM03 when to abstract: waiting is a design technique (BECK-017); YAGNI is timing (BECK-011).
- DM04 how to break an interface: parallel change, each phase releasable (BECK-014).
- DM05 test-first strictness: canon loop offered (BECK-029, BECK-030, BECK-031), all C.
- DM09 cleanup: tidy first is when and how much (BECK-006).
- DM10 who reads agent code: run the focused test yourself (BECK-063); read the code (BECK-064).
