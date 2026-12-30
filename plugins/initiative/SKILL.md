---
name: initiative
description: |
  Use FIRST before you wait on an outside system (a deploy, a remote queue), when the
  user says "keep an eye on" or "babysit", or before you plan how to split work across
  agents: three or more independent items, a sweep across many packages, a batch of
  similar tasks, even if the user only asks how you would split it. Decides whether to
  start a loop or fan-out, inside a default cap.
  Not for an explicit `/loop` or "fan out" request: run those as given.
license: MIT
metadata:
  version: "0.1.0"
---

# Initiative

## Contract

- **Input:** the task in hand, and what it waits on or how it splits.
- **Output:** a decision (loop, fan-out, or neither) and the consent step and cap that
  apply, then the loop or fan-out started when consent is not needed.
- **Does not:** change a loop or fan-out the user started or set up themselves, poll CI
  where the host has a PR-status tool, or run review rounds.

## Terms

**Read-only** means every command is a read: a GET request, a status or list command, or a
file read. Reporting what a loop or unit finds in chat counts as a read.

## Choose

Take the first row that matches.

| Situation | Decision |
|---|---|
| The host already runs it (for example a [`run_in_background`](https://code.claude.com/docs/en/tools-reference) task or a PR the host's PR tools watch) | Neither. Read its result once when you need it; do not start a loop to poll it. |
| It waits on external state the host cannot notify on, or the user said something like "keep an eye on", "babysit" or "until it's green" | Loop. |
| Units share any file, or each unit needs another's output | Neither. Run them in order. |
| The work splits into three or more independent units, is a read-only sweep across more than three files, or is a batch of similar items | Fan-out. |
| Anything else | Neither. Answer in place. |

## Loop

1. **Get consent.** List the commands the loop will run. A read-only loop starts without
   asking. If any command writes, pushes, comments, merges or deletes, ask first, under the
   permission rules that already apply to that action. For CI the host's PR tools cannot
   watch, "until it's green" is a loop on a read-only check, so it starts without asking.
2. **State it.** Say in one line what the loop watches, its delay range and its cap.
3. **Handle a host with no scheduling tool.** State the loop first, as if it could run,
   then tell the user it cannot run here and wait for their next message instead of polling
   in a shell loop.
4. **Pace it.** Pick each delay between the min and max settings. Within that range, use
   270s or less while the last tick found a change (the
   [prompt cache](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
   stays warm) and 1200s or more once `unchanged` reaches 2; use a delay between those
   otherwise.
5. **Carry the state.** Put `tick N of CAP`, `unchanged U of 5`, the loop's start time, the
   done condition and the at-cap instruction (ask the user whether to continue and what cap
   to use) in the prompt you pass to the next wake-up. Increase N on every tick, reset U
   when the state changes and otherwise increase it, and keep the start time as it was. The
   counts and the rule survive a summarized context only if they travel in the prompt. A
   wake-up may not reload this skill, so the prompt is the only place the rule is sure to be.
6. **Stop** and name every reason that applies in the final line when any of these holds:
   - the done condition is met;
   - five ticks in a row found no change;
   - the previous turn failed or was stopped (leave the wake-up unscheduled);
   - the time limit is set and passed;
   - N reaches the cap.
7. **Ask at the cap.** Ask the user whether to continue and what cap to use. In an
   autonomous loop (one no user message started), stop and leave a one-line status. An
   unanswered question ends the loop.

## Fan-out

1. **List the files.** Record the files each unit reads and writes; consent shows them.
2. **Fit the budget.** Group units so the agent count stays within the budget setting. If
   that needs more than two units per agent, ask for a larger budget.
3. **Get consent.** A fan-out whose units are all read-only starts without asking. A fan-out
   that writes shows the unit list first (each unit, the files it touches, the agent count)
   and waits for a yes, which covers any nested units too. Start units only after this step
   is done.
4. **Pick the unit type.** Read-only sweeps use sub-agents, because the result is needed
   in the same turn. Write units that end in a branch or PR use sub-sessions, each with its
   own worktree.
5. **Nest.** When the depth setting is above 1, give each child its remaining depth (depth
   minus 1), the width setting and a share of the budget, so that you and all the shares
   together stay within the budget. A child with depth 0 or a share of 1 does its unit
   itself.
6. **Brief each unit** with its subtask, its remaining depth, the width and its budget share,
   and what to return: a one- or two-sentence summary, up to five findings, and for a write
   unit the files it changed. A unit that fails reports the failure and stops.
7. **Run in waves.** Start children in waves of at most the width setting, and start the next
   wave as each child finishes. A child that spawns follows the same rule.
8. **Check before reporting.** Read each result, and the diff for a write unit, before
   saying the work is done. A sub-session's note alone is not a result.
9. **Handle failure.** Let the other units finish, report which failed and why, and ask
   before any retry.

## Settings

Read these as plain lines in `CLAUDE.personal.md`.

| Line | Default | Meaning |
|---|---|---|
| `auto loop cap: N` | 100 | Ticks an auto-started loop may run before asking. |
| `auto loop min delay: Ns` | 60s | Shortest wait between ticks. |
| `auto loop max delay: Ns` | 1800s | Longest wait between ticks. |
| `auto loop time limit: Nh` | off | Wall-clock limit, when set. |
| `auto fan-out budget: N` | 8 | Total agents in one auto fan-out. |
| `auto fan-out depth: N` | 1 | Layers of agents below you; 1 means children do their unit themselves. |
| `auto fan-out width: N` | 4 | Children running at once. |
