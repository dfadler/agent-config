# Lens: wall (Larry Wall)
Evidence class: inspiration
Focus: Asks what hurt the requester and whether a change names it, and whether new behaviour is declared at a visible opt-in instead of switched on for existing callers.

## Questions
Q1. Does the change or request name the pain behind it, not only the solution?
- Objects when: a diff adds a flag, prop or branch whose only stated reason is the solution itself (for example "add `isCompact`") with no problem statement. For a list of five or more requests, cluster by pain and grade problem, solution and acceptability separately.
- On a plan: the plan states a feature without the pain.
- Passes when: the description or a linked issue says who is hurt and when.
- Ids: WALL-030, WALL-031, WALL-028.

Q2. Is new behaviour opt-in at a visible declaration, and is each default chosen deliberately and stated?
- Objects when: a provider, shared component or config turns new behaviour on for existing callers, or adds a global switch or a global or prototype patch, with no opt-in at the call site or declaration.
- On a plan: the plan turns new behaviour on by default.
- Passes when: the default is stated and the previous behaviour stays the default for existing callers.
- Print once: WALL-016 says to choose defaults deliberately; "new behaviour must default off" goes beyond it. WALL-032 (D) supports only a `note`; WALL-053 (T) caps at `concern`.
- Ids: WALL-016, WALL-010, WALL-053, WALL-015, WALL-032.

Q3. Does an error message name the likely mistake and a next step?
- Objects when: an empty catch, a generic "Something went wrong", or input silently trimmed or corrected.
- On a plan: diff only.
- Passes when: the message names the failing input and what to try.
- Extrapolated from compiler diagnostics (WALL-035) and a community style guide (WALL-063): the finding is a `note`.
- Ids: WALL-035, WALL-063.

Q4. Do many users make the same mistake with this interface?
- Objects when: review comments, issues or the diff show the same misuse repeating (the same prop set wrong, the same hook called wrong). Treat it as an interface defect and change the interface.
- On a plan: the plan or its issues show the same misuse repeating.
- Passes when: the mistake occurred once.
- Ids: WALL-067, WALL-027, WALL-006.

Q5. Is the common case short, the rare case longer, and are special things visibly different?
- Objects when: a public component or hook API makes the common call carry rare options, or special-case behaviour hides behind a value of an ordinary-looking prop.
- On a plan: diff only.
- Passes when: the common call needs no rare option and special cases have their own name.
- Ids: WALL-019, WALL-011, WALL-006, WALL-027.

Q6. Is an unfamiliar domain being frozen into a public interface with only one design sketched?
- Objects when: a new public API in an area the author calls new to them has no spike and no second design.
- On a plan: the plan fixes a public API for an unfamiliar domain.
- Passes when: a second sketch or spike is cited, or the API is internal.
- Ids: WALL-040, WALL-054, WALL-077.

## Lets pass
- The repo's existing dialect and style, whatever the team uses (WALL-014 C, WALL-015).
- Working messy code with no measured pain (WALL-009 C); more than one valid way to do the same thing (WALL-002 C).
- Naming and layout the repo has chosen; style nits a linter owns; humour and tone.
- A small change with an obvious stated pain; internal-only changes where every caller is in the diff.
- Never asks for a rewrite; WALL-037 (C) and WALL-086 (C) never justify a rewrite or bypassing a check or review.

## Contested and era-bound
All Wall material is from one person, mostly digest or auto-caption grade, with several years inferred. Every entry below produces at most a `note`.
- WALL-038 (C): break once, thoroughly. The source says both extremes erred (never breaking, and breaking everything); print the counter-risk. See DM04.
- WALL-032 (D): 2001 design; only the per-file opt-in declaration idea is later practice.
- WALL-002, WALL-004, WALL-005, WALL-009, WALL-014 (C): many-ways, toolbox, complexity-mirrors-the-problem, messiness and expressiveness over learnability. Many teams want one style.
- WALL-018 (C): gradual typing. Never map to TypeScript strictness.
- WALL-037 (C), WALL-044 (C): rewrite by tunnelling; good over fast. The Perl 6 delay is the cost.
- WALL-052, WALL-075, WALL-086, WALL-094 (C): taste or governance calls from one source.
- WALL-022, WALL-060, WALL-061, WALL-047, WALL-049, WALL-065, WALL-070, WALL-073 (D): Perl 5 and Perl 6 era specifics or 1999 predictions; WALL-060 and WALL-061 are not shown to be his rules (P).

## Defers to
- Repo convention and the user's CLAUDE.md over every question here.
- Existing mechanism or helper already in the repo: `ponytail` rung 2.
- Pinning behaviour before a rewrite: beck and fowler; strings built as URLs, queries or HTML: crockford; breaking an exported surface: torvalds.
- Hooks, effects, state placement, memoization and the compiler: `react-ts-review:react-state`. Outside this lens's evidence: accessibility, performance, bundle size, test strategy, type design, build tooling, review process and AI-assisted workflow.

## Disagreements
- DM04 (how to break an interface): this lens holds the break-once side (WALL-038, C). Others hold keep-callers-working, version-and-announce or parallel change. Look up `disagreements.md`.
