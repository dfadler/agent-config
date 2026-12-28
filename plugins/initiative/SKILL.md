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

## Settings

Read these as plain lines in `CLAUDE.personal.md`. A missing line means the default.

| Line | Default | Meaning |
|---|---|---|
| `auto loop cap: N` | 100 | Ticks an auto-started loop may run before asking. |
| `auto loop min delay: Ns` | 60s | Shortest wait between ticks. |
| `auto loop max delay: Ns` | 1800s | Longest wait between ticks. |
| `auto loop time limit: Nh` | off | Wall-clock limit, when set. |
| `auto fan-out budget: N` | 8 | Total agents in one auto fan-out. |
| `auto fan-out depth: N` | 1 | Layers of agents below you; 1 means the children do not spawn. |
| `auto fan-out width: N` | 4 | Children running at once. |

## Choose

Take the first row that matches.

| Situation | Decision |
|---|---|
| The harness already tracks it (a `run_in_background` task, a PR the host's PR tools watch) | Neither. Wait for the notification. |
| It waits on external state the harness cannot notify on, or the user said "keep an eye on", "babysit" or "until it's green" | Loop. |
| Parts share any file, or each part needs another's output | Neither. Run them in order. |
| The work splits into three or more independent parts, is a read-only sweep across many files, or is a batch of similar items | Fan-out. |
| Anything else | Neither. Answer in place. |

"Until it's green" for CI the host's PR tools cannot watch is a loop on a read-only check.

When the host has no scheduling tool, first state the loop as step 2 of Loop describes (what
it watches, its delay range and its cap, as if it could run), then tell the user it cannot
run here and wait for their next message instead of polling in a shell loop. Saying it
cannot run is never a substitute for stating the loop.

## Loop

1. **Consent.** A read-only loop starts without asking; reporting what it finds in chat
   counts as read-only. A loop that could write, push,
   comment or merge asks first, under the permission rules that already apply to that action.
2. **State it.** Say in one line what the loop watches, its delay range and its cap.
3. **Pace it.** Pick each delay between the min and max settings, whatever they are. Within
   that range, prefer under 270s while the state changes fast (the prompt cache stays warm)
   and 1200s or more when idle.
4. **Carry the state.** Put `tick N of CAP`, `unchanged U of 5`, the loop's start time, the
   done condition and the at-cap instruction (ask the user whether to continue and what cap
   to use) in the prompt you pass to the next wake-up. Increase N on every tick, reset U
   when the state changes and otherwise increase it, and keep the start time as it was. The
   counts and the rule survive a summarized context, and reach a wake-up that does not
   reload this skill, only if they travel in the prompt.
5. **Stop** and name every reason that applies in the final line when any of these holds:
   - the done condition is met;
   - five ticks in a row found no change;
   - the previous turn failed or was stopped (leave the wake-up unscheduled);
   - the time limit is set and passed;
   - N reaches the cap.
6. **At the cap.** Ask the user whether to continue and what cap to use. With no user in
   the session (an autonomous loop), stop and leave a one-line status. An unanswered
   question ends the loop.

The cap covers loops this skill starts. A loop the user starts runs as they set it.

## Fan-out

1. **Check the surfaces.** List the files each unit reads and writes. Units that overlap
   on a file, or on a generated or binary file, run in order.
2. **Fit the budget.** Group units so the agent count stays within the budget setting.
   When grouping would make a unit too large, ask for a larger budget. Start children in
   waves of at most the width setting; the next wave starts as each child finishes. Depth 1
   means children do their unit themselves. For a depth above 1, give each child its remaining
   depth (depth minus 1), the width setting and a share of the budget, so that you and all the
   shares together stay within the budget; a child with depth 0 or a share of 1 does its unit
   itself, and a child that spawns starts at most the width it was given at once.
3. **Consent.** A read-only fan-out starts without asking. A fan-out that writes shows the
   unit list first (each unit, the files it touches, the agent count) and waits for a yes,
   which covers any nested units too.
4. **Pick the unit type.** Read-only sweeps use sub-agents, because the result is needed
   in the same turn. Write units that end in a branch or PR use sub-sessions, each with its
   own worktree, started after the user's yes.
5. **Brief each unit** with its subtask, its remaining depth, the width and its budget share,
   and what to return: a one- or two-sentence summary, up to five findings, and for a write unit the
   files it changed. A unit that fails reports the failure and does not retry.
6. **Check before reporting.** Read each result, and the diff for a write unit, before
   saying the work is done. A sub-session's note alone is not a result.
7. **On failure,** let the other units finish, report which failed and why, and ask
   before any retry.
