---
name: subagent-orchestration
description: |
  Use FIRST, before answering or planning, whenever the user hands over a list of two
  or more separate tasks ("do A, B and C", numbered or in no order) that each need real
  exploration, even if they only ask how you would tackle them: it triages which can run
  as parallel sub-agents and which must stay serial. Also use when asked how to
  configure a sub-agent already chosen for a large search or exploration (agent type,
  model tier), and when about to spawn a sub-agent, fan out with the Workflow tool, or run a task
  that would put large tool output (more than ~50 lines, or ~3 file reads) into the
  main context. Routes the work to the main context, a single Agent call, or a
  Workflow; defines the compact handback a delegated agent should return; and picks
  the model tier. Use for "should I delegate this", "which agent do I use", or
  "keep my context small".
license: MIT
metadata:
  version: "1.0.0"
---

# Subagent orchestration

## Contract

- **Input:** a task about to be run, plus a rough guess at how much tool output it
  will produce and, if known, how full the context window is.
- **Output:** a routing decision (main context, `Agent`, or `Workflow`), a model
  tier for any sub-agent, and the handback format to request.
- **Does not:** run the delegated work, enforce the handback format, or decide
  whether a task is worth doing at all.

## Route the work

| Tier | Route here when | Notes |
|---|---|---|
| Main context | Small, bounded task: a single-file edit, a direct answer, a quick lookup. Expected output under ~50 lines. | Only for genuinely self-contained work. |
| `Agent` call (default) | Exploration, research, investigation. Output over ~50 lines or more than ~3 file reads. Context at 40% or more. | Default when in doubt. One `Agent` is always cheaper than a `Workflow`. |
| `Workflow` | The question is both high-stakes and high-uncertainty. Both, not either alone. | Start with one `Agent`; escalate only if it comes back insufficient. |

Open-ended search that will sweep many files goes to an `Agent` (the `Explore` agent
fits); a targeted `grep` for a known symbol can stay in the main context.

A sub-agent starts from your prompt alone. Use `subagent_type: "fork"` when the child
needs this conversation and a prompt would have to retell much of it. A fork runs on
the parent's model, so model tiering does not apply to it
([forks](https://code.claude.com/docs/en/sub-agents#fork-the-current-conversation)).

## Parallelize an unordered task list

When the user hands over several separate things to do ("fix X, add Y, update docs for
Z"), triage before starting item one:

1. **Classify each item** by the files it touches and whether it needs another item's
   output.
2. **Parallel set:** items with disjoint file surfaces and no ordering dependency. Send
   one `Agent` call per item in a single message, each in its own worktree if it edits
   files. Items that share a file, or one that feeds another, stay serial or go to one
   agent together. Grep each item's likely files and keep same-module items out of one
   wave. Shared generated or binary files (lockfiles, image baselines, snapshots) count
   as a file surface: git cannot merge them.
3. **Say the split in a line or two** (which run in parallel, which wait, why), then
   dispatch. Don't ask permission for the obvious split.
4. **Tier each agent** per "Pick the model tier"; a long list is not a reason to
   upgrade them. Cap the fan-out at a handful of agents (fewer when items overlap by module);
   batch the rest. Tell each agent to use its own dev-server port.

Tiny items (a one-line edit) stay in the main context: spawning costs more than doing.
A single task with substeps is not a task list; use the routing table above.

## Ask for a compact handback

Put this in the sub-agent's prompt. These are hints, not enforced; task-specific
fields are fine.

| Field | When | Contents |
|---|---|---|
| `summary` | Always | 1-2 sentences: what was done or found |
| `findings` | Research tasks | Bulleted list, at most 5 items |
| `files_changed` | Implementation tasks | Modified file paths |
| `next_actions` | A follow-up exists | At most 3 actionable items |
| `verbatim` | A snippet is explicitly needed | Raw output, clearly delimited |

Tell the agent to digest raw output (grep matches, file contents, CI logs) into
these fields rather than pasting it back. Keep failed steps and error messages; drop
passed steps, progress noise, and repeated lines.

## Pick the model tier

- **Cheapest tier (`haiku`):** Explore-style lookups, file reads, condensing command
  output, mechanical checks, and pattern-matchable tasks with objective success
  criteria and no cross-file reasoning.
- **Middle tier (`sonnet`):** well-specified edits, running tests and fixing simple
  failures, drafting docs or issue text, routine review passes. The brief names the
  files and what done looks like.
- **Parent tier (Fable, Opus):** judgment, synthesis, cross-file reasoning, open-ended
  investigation, and checking delegated output. Default when unsure.

Cheap-model overrides go through the `Agent` tool's `model` parameter (an alias such as
`haiku` or `sonnet`, not a full model ID) or an agent definition's `model:` field.
`CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` overrides both, so the parameter does nothing while
it is set ([sub-agents](https://code.claude.com/docs/en/sub-agents.md),
[env vars](https://code.claude.com/docs/en/env-vars.md)). What qualifies: Explore-style lookups ("find where X is
defined"), mechanical formatting or lint-style checks against a fixed checklist, and
other work with objective, pattern-matchable success criteria. Keep the parent tier for
security/architecture review, debugging, and design decisions: a cheaper model missing a
real finding costs more than the tokens saved. When unclear, default to the parent's
model. This repo's own reviewer agents show the spread: `shell-script-reviewer` (fixed
checklist, `haiku`), `docs-staleness-checker` (judges prose against code, `sonnet`),
`adversarial-reviewer` (deep cross-file reasoning, `opus`).

## When a heavy fan-out is worth its cost

A multi-agent fan-out (`Workflow`, `/code-review ultra`, a cloud multi-agent review) is
an order of magnitude or more expensive than a direct answer or one `Agent` call; one
`deep-research` run has burned 8.1M subagent tokens across 105 agent calls. Reserve it
for questions that are both high-stakes (expensive to get wrong, or gating other work)
and high-uncertainty (not knowable from existing knowledge, a targeted search, or one
agent's read of the files). Breadth across many independent sources, or a review that
needs several angles reconciled, are the concrete shapes.

Default lighter when the answer is findable (a file, a doc, a grep), the task is bounded
to known files or one sub-problem, or "run deep-research" is a reflex. Scale the cost
tier to what is riding on the answer; when unsure, start cheap and escalate only if it
comes back insufficient. This is a judgment call, not a hard gate (cost audit:
`docs/usage-optimization.md`).

An explicit ask for loops, fan-outs or a given depth overrides the lighter default and
the `Workflow` row's both-conditions bar: use the agents and rounds the user asked for,
including parallel reviewers on one file. For a loop, state the check that ends it before
starting, and repeat until it passes. If the same failure repeats or a round makes no
progress, stop, report the blocker and ask whether to continue.

The opt-in `context-preservation.md` convention carries the delegation threshold
(40%, with a turn-count fallback) that triggers this skill.
