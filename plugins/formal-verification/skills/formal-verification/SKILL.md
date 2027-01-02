---
name: formal-verification
description: Check one risky rule in this project's code (never charge twice, never lose a write) in every order of events, with a small TLA+ model and the TLC checker. Runs only when the user invokes it. Creates a check, reruns one, or brings one back in line after the code changed. Not for ordinary features, UI, or questions a test answers.
disable-model-invocation: true
argument-hint: "[the rule or area to check | path to an existing check]"
license: MIT
metadata:
  version: "0.1.0"
---

# Formal verification

Adapted from pstack's
[`create-formal-verification-skill`](https://github.com/cursor/plugins/blob/main/pstack/skills/create-formal-verification-skill/SKILL.md)
and
[`maintain-formal-verification-skill`](https://github.com/cursor/plugins/blob/main/pstack/skills/maintain-formal-verification-skill/SKILL.md)
in cursor/plugins (MIT, copyright Lauren Tan; see `LICENSE` in the plugin root).

A test checks the orders of events someone thought of. TLC checks every order, within the limits
the model sets. It checks a **model** of the code, so a pass means little if the model is wrong,
and it cannot say whether you picked the right rule.

## Contract

- **Input:** `$ARGUMENTS`: a rule or an area of the code, or the path of an existing check.
- **Output:** a folder holding `check.json`, one `.tla` model and its `.cfg` files, and a report:
  the rule, what was found, the limits, and the command that reruns it.
- **Does not:** change product code unless the user asks; change the rule or the model to make a
  failure go away; download or install anything without a yes to the exact command; commit.

## The checker

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/tlc.ts" tool            # is everything installed?
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/tlc.ts" check <dir>     # run it; add --sync to record the code as checked
```

Needs a current Node, Java 11 or newer, and one pinned `tla2tools.jar`. The script never downloads. If `tool` says
the jar is missing, show the user the exact command it prints, say that it fetches a program that
the next step runs, and wait for a yes to that command. "Go ahead with the check" is not that yes.
Installing Java needs its own yes. If they decline, write the model if they still want it, and say
plainly that nothing has been checked. Never swap in another version or skip the checksum.

If `$ARGUMENTS` names a folder with a `check.json`, go to [Recheck](#recheck). Otherwise start here.

## Create a check

### 1. Pick one rule

Read the code and choose the promise whose break costs the most and that tests reach the least:
payments, retries, locks, permissions, deletes. If the user named an area, stay in it. State the
rule and the harm in one plain sentence each. If a few ordinary tests would settle it, say so and
stop. TLC suits "can these steps happen in a bad order?". It does not suit "does this function
handle every input?"; for that, suggest tests with generated inputs on the real code.

### 2. Model the code as it is

Put the check in `formal/<short-name>/`, or where the project keeps such files. Copy the shape of
`${CLAUDE_PLUGIN_ROOT}/examples/charge-once/`.

- One step in the model is one step nothing can interrupt in the code: one SQL statement, one
  git command, one `await`. Getting this wrong is the usual way a model hides the bug.
- Use the code's names. Comment each step with the function or statement it stands for.
- Include what else can act at the same time: a second worker, a retry, the user.
- State the rule as an `INVARIANT`. The script refuses `PROPERTY`.
- Start with the smallest sizes that can show the problem, usually two or three actors.

### 3. Write `check.json`

| Field | Holds |
| --- | --- |
| `rule`, `harm` | The two sentences from step 1 |
| `limits` | Sizes used, what is assumed, what is left out |
| `module` | The `.tla` file |
| `covers` | Each file the model describes, from the repository root. `""` until the first `--sync`, which writes the git blob id |
| `commit` | Written by `--sync`: the commit checked out at that moment |
| `runs` | One entry per `.cfg` file, below |

| `kind` | Means | Also needs |
| --- | --- | --- |
| `holds` | The code as it is keeps the rule | |
| `sabotage` | The code broken on purpose, so the rule must fail | `violates`, `breaks` |
| `finding` | The code as it is breaks the rule | `violates`, `repro` |

### 4. Show that it can fail

Add a constant that removes the protection the rule depends on, and a `sabotage` config that turns
it on. The script refuses a `holds` run whose invariant no other run breaks. Break something a
real edit could break, such as a removed check or two steps swapped. Do not add a step that just
sets the bad state.

### 5. Run it and take a failure seriously

Walk the steps TLC printed through the real code, one at a time.

- **A step cannot happen in the code:** the model is wrong. Fix it, and say what was wrong.
- **Every step can happen:** it is a finding. Keep the rule and the model as they are, even if
  the user wants a passing check; offer to fix the code instead. Reproduce it on the real code in
  a throwaway copy with fake data, by forcing the other actor in at that exact point. Put the
  result in `repro`. If it cannot be reproduced, write why there and call it unconfirmed.

### 6. Record and report

When every run does what `check.json` says and you have compared each modelled step with the code,
run `check <dir> --sync`. Then tell the user, in this order:

1. What was found, as a short list of steps in the code's words, or that nothing was.
2. The rule, and that it was seen failing on deliberately broken code.
3. The limits. Say "no order of events breaks this, with three workers and one order", never
   "proven correct".
4. The command that reruns it.

This skill does not start by itself, so offer one line for the project's `CLAUDE.md` that names
the covered files and the folder. Add it only on a yes.

## Recheck

1. Run `check <dir>` before changing anything, and keep the result.
2. For each `STALE` file, run the `git diff` it prints. If git no longer has the old version, use
   `git log -p` on the file. Also look for new code that touches the same data.
3. Decide what each change did to the model:
   - **Nothing the model describes.** Check this against the model, not the commit message.
   - **The steps changed.** Update the model from the code before rerunning, never from the result.
   - **The promise changed on purpose.** Change the rule only with evidence (a test, a doc, the
     commit message), and report the old and new wording.
4. Run it again. A failure is handled as in step 5 above. After any change to the model, the
   sabotage runs must still fail; if the protection moved, move the sabotage with it.
5. Run `--sync` only once the model describes the code as it is now. Never sync just to clear
   `STALE`.

Report one outcome per check: **in sync**, **updated**, **finding**, or **blocked** and why. If a
check passed before the update and fails after, say that the earlier pass described old code.
