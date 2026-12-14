---
description: Tear the current changes apart — launches the hostile adversarial-reviewer:adversarial-reviewer subagent
---

Launch the `adversarial-reviewer:adversarial-reviewer` subagent via the Agent tool to review the
target below. It runs in isolated context, hunts for correctness/security/
concurrency/edge-case/architecture defects with zero sycophancy, and reports
findings with `file:line`, a concrete failure scenario, and a demanded fix.

Target: $ARGUMENTS

If no target is given above, tell the agent to review the current branch's diff
against `main`. Relay the agent's findings back verbatim — do not soften them,
and do not add a summary that reads as approval.

## Review loop

When findings get fixed and the change is reviewed again, you are the author
and these rules bind you, not the reviewer.

- **Budget.** 3 rounds. Round 1 reviews everything; later rounds get only the
  changed code and the open ids. Allow up to 5 only for security, auth, data
  loss or concurrency, and only while a blocker stays open with evidence. Stop
  early once a round returns only nits.
- **Ledger.** Keep one list across rounds: stable id, severity (blocker /
  should / nit), outcome (`fixed`, `disagree: <file:line or test output>`,
  `declined: <reason>`). Pass it to the next round and have the reviewer mark
  each id resolved or still open. Assign each new id and severity yourself;
  record only outcomes you have checked.
- **Judge each finding yourself.** Blocker: the intended case is wrong.
  Should: a real bug callers will hit, within the intent. Nit: the rest. A
  different path, a rare case or a small cost is a nit whatever label it came
  with, unless it loses data or breaches security. Accept a finding only when
  your own check says it holds; do not agree just to end the loop.
- **No scope creep.** Fix real bugs in the intended case. Decline the rest in
  one written line and list them for `pr-followups` to file. Prefer the fix
  that deletes or narrows code over a new lock, cache, helper or option; if a
  round grew the diff, cut back what no accepted finding needs.
- **The end is not approval.** A spent budget or a silent reviewer approves
  nothing. A point still disputed after two replies goes to the user, with both
  sides in 2-3 lines.
