---
status: proposed
---

# An event-driven PR watcher reuses the snapshot, only prints, and ships small

`plugins/github-pr` gets one optional TypeScript script, `pr-watch.ts`, that watches a single PR and prints one stdout line per real event, for the Monitor tool to turn into agent wakeups. It imports `buildSnapshot` from `pr-snapshot.ts` as its poll source, diffs successive snapshots, and never acts. `pr-babysit` stays the one place that decides and acts. Design only; nothing is built.

Idea from t3dotgg/tstack's `babysit-pr/scripts/pr-wait`. We borrow the design, not the code or the language (Python). The full design, with the reason for each choice and the rate-limit figures, is in the issue: [#1054 design comment](https://github.com/dfadler/agent-config/issues/1054#issuecomment-7664082431).

## Decision

- **Events:** required check failed, required checks finished, new comment or review from someone else, gating bot finished on the head, base moved under this PR's files, `BEHIND` or `DIRTY`, merged or closed. Edits, status-bot comments and no-op pushes are noise.
- **Gaps in the snapshot, and how the watcher covers them:** the snapshot reads one page of 100 comments and reviews, so when `generalCommentsTruncated` or `threadsTruncated` is true the watcher prints `event=snapshot-truncated` once and `pr-babysit` re-reads the PR (no pagination in the watcher). The snapshot has no base SHA or changed-file list and folds merged and closed-unmerged into `skipped: not-open`, so the watcher makes its own small extra read: base branch SHA plus a compare against the PR's file list (only when the SHA changed) for "base moved", and `state`/`mergedAt` when the snapshot says `not-open`. Merged exits `0`; closed unmerged exits `1`.
- **Bots:** gating bots are named in config (default none); every other bot is advisory and never waited on.
- **Exit codes:** `0` condition met or merged, `1` needs action or deadline, `2` bad input or lock held.
- **Lock and state:** one watcher per PR, state under `${XDG_STATE_HOME:-~/.local/state}/pr-watch/`, so a restart reports only what arrived meanwhile.
- **Run model:** Monitor tool with a hard `--deadline`, then one `pr-babysit` pass per event line. Not combined with `/loop` on the same PR.
- **Rate limits:** 30 s default interval with backoff; on exhaustion wait for reset or fall back to REST, and exit `1` past the deadline.
- **Security:** print-only, identifiers only (never PR text), no write-capable `gh` call.
- **Composition:** a wake source, not a second action model. The never-auto-merge-workflow-PRs rule and delegation stay in `pr-babysit`.
- **Go, narrow:** one PR, print-only. The turn saving versus `/loop` is an estimate, and REST calls per poll are not yet counted. Delete it if a measured week shows under 30% fewer turns.

## Considered options

Keep `/loop` only (pays a model turn per tick), port `pr-wait` (Python, fetch-and-execute), poll GitHub separately from the snapshot (forks its logic), a model-driven waiter, webhooks (need a public endpoint). All rejected; reasons in the issue.
