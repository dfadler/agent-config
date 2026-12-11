# Review: t3dotgg/tstack

Refs #1054. Source: <https://github.com/t3dotgg/tstack> at commit `11e37a74` (MIT). Review
only: nothing was installed or copied, and no skill was run.

The full review, with per-skill comparisons and guardrail checks, is in
[the comment on #1054](https://github.com/dfadler/agent-config/issues/1054#issuecomment-7631978531).

## Summary

tstack is nine agent skills organised around taking a change to a merged PR. No wholesale
adoption: `github-pr` already covers most of it with stricter guardrails. Seven ideas are
worth taking, ranked by gain:

| Rank | Idea | Source | Where it would go |
|---|---|---|---|
| 1 | Disposition before rebase (MODERNIZE/REWORK/CLOSE) | `modernize` | new skill in `github-pr` |
| 2 | REST fallback when GraphQL is exhausted | `babysit-pr`, `file-pr` | lines in `pr-babysit` |
| 3 | Event-driven watcher, base-moved and gating-bot checks | `pr-wait` | design issue, TypeScript |
| 4 | Problem-first PR body and title examples | `file-pr` | `github-pr-workflow` |
| 5 | Credit-preserving takeover | `takeover` | short skill |
| 6 | Review budget, ledger, scope-creep rule | `sol-loop`, `babysit-pr` | `adversarial-reviewer` / `pr-babysit` |
| 7 | One combined merge gate that stops before merge | `full-stop` | owner call |

Not worth building: `full-send` (it grants itself merge and overrides ask-first rules),
`leaving-pr-comments`, and the cross-provider skills until a multi-provider route exists.
