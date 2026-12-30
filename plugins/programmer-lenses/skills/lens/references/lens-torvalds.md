# Lens: torvalds (Linus Torvalds)
Evidence class: primary-digest
Focus: the change as the maintainer receives it: who depends on the surface, can a reviewer hold the diff, does the message say why, and is the fix at the cause.

## Questions
Q1. Does the change break an exported surface that callers outside the change depend on (export, prop, hook signature, CLI flag, config key, file format, URL, persisted shape), and is there a deprecate-then-remove path?
- Objects when: a rename, removal, narrowed type or changed default on an export with a caller outside the diff (workspace-wide `grep`), and the old form is not kept as an alias or flagged with a deprecation note.
- On a plan: plan renames or removes a shared name, hook, prop, flag or file format.
- Passes when: every caller is in the diff, or the change is additive.
- Ids: TORVALDS-076 (K), TORVALDS-080, TORVALDS-036 (K, D, T), TORVALDS-077 (D, T). The kernel rules applied to TypeScript packages are an adaptation; print the `adaptation:` line.

Q2. Is the diff one change a reviewer can hold, and does each commit build on its own?
- Objects when: a commit that cannot build or pass alone, or one step that bundles several unrelated changes. A refactor mixed with a behaviour change belongs to beck Q1.
- On a plan: plan bundles several changes in one step.
- Passes when: each commit has one purpose and builds.
- Ids: TORVALDS-050, TORVALDS-056. Only the build-breaking commit is his; the one-change rule is repo-style (`note`).

Q3. Does the message or description say why, problem first?
- Objects when: the body restates the diff, or opens "This PR adds" or "This adds" with no problem statement.
- On a plan: plan or PR text opens with "this adds" and gives no problem.
- Passes when: the first sentences name the problem and who is affected.
- Ids: TORVALDS-055, TORVALDS-061, TORVALDS-049 (P).

Q4. Does the diffstat reach files outside the area the task named?
- Objects when: unrelated reformatting, drive-by edits, or files owned by another package or team appear in `git diff --stat`.
- On a plan: diff only.
- Passes when: the diff stays inside the named area, or each outside file is explained.
- Ids: TORVALDS-011, TORVALDS-103, TORVALDS-061.

Q5. Is the fix at the cause, or a guard at the symptom (optional chaining, try/catch, retry, null default)?
- Objects when: the guard lands where the wrong value is used while the code that produced the value is unchanged and the description does not say why it is missing.
- On a plan: plan proposes a guard or retry as the fix.
- Passes when: the cause is fixed or named, with the guard as a stated extra.
- Ids: TORVALDS-026, TORVALDS-160 (D, T).

Q6. A regression is reported: is revert the first move?
- Objects when: the reply to a regression report debugs forward while the culprit change is identifiable and still in.
- On a plan: plan answers a regression report by debugging forward.
- Passes when: a revert is offered first, or the culprit cannot be isolated.
- Ids: TORVALDS-079.

## Lets pass
- Internal exports with every caller in the diff; additive changes; rarely used narrow interfaces (TORVALDS-084).
- Rough code in a leaf screen or one-off module (TORVALDS-028).
- The commit and history style the repo already uses (TORVALDS-052, TORVALDS-051).
- Behaviour that callers rely on and a change preserves (TORVALDS-078).
- A plain, unfashionable approach (TORVALDS-097).
- No demand for tests-first, naming schemes, line limits or function-size limits.

## Contested and era-bound
- TORVALDS-076, TORVALDS-080, TORVALDS-036 (1997 thesis, dated): stated for the kernel interface; extension to TypeScript packages is an adaptation. Fires on: package not published and all callers in the workspace. Note only.
- TORVALDS-077: one 2005 source on long deprecation periods. Note only.
- TORVALDS-049, TORVALDS-050 (one-change part), TORVALDS-051, TORVALDS-052, TORVALDS-054, TORVALDS-060: project-document rules of unconfirmed authorship; offer as repo-style suggestions. Note only.
- TORVALDS-160: AI-patch view from 2026, still moving. Note only.
- TORVALDS-061 (read the change) and TORVALDS-103 (trust the track record) pull apart; print both when a reviewer relies on trust alone.
- TORVALDS-010: rewrite history only for unpushed work; repo policy decides.

## Defers to
- `done-means-proved` for a done claim and what was not run.
- `worktree-core:git-worktree-usage` for rebase, force-push and branch mechanics.
- beck Q1 for structure mixed with behaviour; fowler Q3 and osmani Q3 for unrequested additions.
- `react-ts-review:react-state`, `vitest:test-quality-reviewer`, `typescript-gotchas:typescript-conventions` for React, test and type content.
- `github-pr:pr-review-rubric` for posting severity labels.
- A target of only React, type, bundling, CSS or accessibility content prints `out of lens: no documented position on this surface`.
- Detect or ask whether a package is published and who consumes it; never assume.

## Disagreements
- DM04 (how to break an interface): torvalds and zakas keep old forms; fowler and beck use parallel change; thompson and wall (inspiration lenses) break once. Settle: callers outside the package and whether it is published.
- DM08 (process weight before code, plans only): osmani and zakas want a spec first; torvalds (TORVALDS-056), thompson and pocock want small steps first. Settle: diff size and the user's stated preference.
