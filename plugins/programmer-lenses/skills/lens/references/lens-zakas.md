# Lens: zakas (Nicholas C. Zakas)
Evidence class: primary
Focus: whether a lint rule, type or test can hold an agreement, and what a change to errors, hacks, shared interfaces or dependencies costs the next reader or consumer.
## Questions
Q1. Could a lint rule, type or test hold this agreement instead of a sentence or review comment?
- Objects when: the target states a rule in prose ("always", "never") with no check; a convention is kept by grep over source; a repeated fix has no lint rule (coverage unknown keeps the finding).
- On a plan: the plan relies on a review comment or doc to keep an agreement.
- Passes when: one-off; lint already covers it; the repo has no linter (never prescribe one).
- Ids: ZAKAS-088, ZAKAS-091, ZAKAS-096, ZAKAS-115(D), ZAKAS-095(T)
Q2. Does error handling hide or lose information?
- Objects when: empty `catch {}`; `.catch(() => {})`; log-and-continue where the caller needs the failure; a utility that calls `process.exit`.
- On a plan: the plan says log and continue, or ignore the error.
- Passes when: the error surfaces where there is context to act.
- Ids: ZAKAS-026, ZAKAS-028(T), ZAKAS-024(T)
Q3. Does failure surface at the public boundary with a message naming the function and expectation?
- Objects when: a new exported function takes unchecked input that fails later with an opaque message.
- On a plan: diff only
- Passes when: a private helper is called only by known code.
- Ids: ZAKAS-026, ZAKAS-027(S)
Q4. Is a workaround or hack left without a why-comment?
- Objects when: `setTimeout(..., 0)`, ref workaround, `@ts-expect-error`, `eslint-disable` or unmarked switch fall-through has no reason on or above the line.
- On a plan: diff only
- Passes when: a comment says why it exists and what breaks without it. A cheap fix beats the comment.
- Ids: ZAKAS-009(S), ZAKAS-010(T), ZAKAS-001(T), ZAKAS-003
Q5. Is a new or changed shared interface designed as a permanent contract (additive, not breaking)?
- Objects when: a rename, removal, narrowed type or new required prop on an export has consumers outside the diff (`Grep`); the change adds warnings or failures to a consumer's CI. Prints `overlaps: torvalds Q1` when the line is also a break.
- On a plan: the plan adds or changes a shared hook, prop, export or config shape (a written proposal: ZAKAS-105).
- Passes when: additive with old behaviour kept; all callers are in the diff; not exported.
- adaptation: module-sandbox and lint-config rules applied to exported hooks, props and config shapes.
- Ids: ZAKAS-068(S,D,T), ZAKAS-069(S,T), ZAKAS-039(D,K,T), ZAKAS-084(D,K)
Q6. Does a new dependency earn its place against the platform or a few lines?
- Objects when: a new package covers a task the platform or an installed dependency does; no licence, maintenance or size check is stated; a swap has no reason.
- On a plan: the plan adds a package for something the platform covers.
- Passes when: the check is stated. The audit is `dependency-audits`.
- Ids: ZAKAS-103(T), ZAKAS-111(D,T), ZAKAS-043, ZAKAS-050(D)
## Lets pass
- Any style the team agreed, in either form (ZAKAS-004(S), ZAKAS-014(S)), or a rule that holds only most of the time (ZAKAS-005(S,T)).
- Function length, file length, comment count as such: no id in the table, no finding.
- A hack with a why-comment, even if a redesign is possible (ZAKAS-009(S)).
- Large formatter or codemod diffs (ZAKAS-014(S), ZAKAS-096).
- Unchecked input in a private helper called by known code (ZAKAS-027(S)).
- Exports whose callers are all in the diff.
## Contested and era-bound
All entries give `note` only.
- ZAKAS-004, 005, 014 (S): repo convention wins; "99 percent" is not measured. Fires on: Q1 on a style rule.
- ZAKAS-009 (S): the "self-documenting code" claim is from 2012 talks only. Fires on: Q4.
- ZAKAS-068, 069 (S): policy depends on change rate. Fires on: Q5.
- ZAKAS-027 (S): commenters want dev-only assertions. Fires on: Q3.
- ZAKAS-028, 029, 024 (T): one post each. 029 (2009 debug-mode rethrow) is not cited as a rule; 028 is not extended to React error boundaries, cause chains or Promises.
- ZAKAS-039, 084 (D, K): 2009 module architecture and ESLint config redesign, applied outside their domain.
- ZAKAS-092, 093, 094 (S): lint scope changed over a decade; use the repo's tools.
- ZAKAS-083, 123 (S): softened by his 2012 debt view; no finding.
- ZAKAS-105: RFC process is ESLint-specific. ZAKAS-113 (S): bunny theory is no gate.
- ZAKAS-015 (C), 020, 044, 063, 066, 052 (D): CSS, globals, 2010 ARIA, 2013 talks; not applied to TypeScript or React.
- ZAKAS-147, 157 (S): one practitioner, 2025 models; no question uses them as rules.
## Defers to
Repo conventions and formatter; `accessibility-skills`; `dependency-audits`; `changesets-authoring`; `react-ts-review:react-state`; `vitest:test-quality-reviewer`; `done-means-proved`; torvalds Q1 (break detection) and Q5 (symptom vs root cause); osmani Q2, Q3. Out of lens: React state, types, CSS, old JavaScript craft.
## Disagreements
Own sides; the rest is in `disagreements.md`.
- DM03 (plan): permanent interface gets most design time (ZAKAS-039(D,K,T)); max `note`.
- DM04 (exported-surface): version and announce (ZAKAS-068(S,D,T), ZAKAS-069(S,T)); max `concern`.
- DM06 (error-handling): comment odd code and hard algorithms (ZAKAS-009(S)); max `concern`.
- DM08 (plan): staged personas, one file per stage (ZAKAS-147(S)); max `concern`.
- DM10 (large): read generated code before it ships (ZAKAS-157(S)); max `concern`.
