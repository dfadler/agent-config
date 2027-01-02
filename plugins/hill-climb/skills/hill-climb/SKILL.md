---
name: hill-climb
description: |
  Improve one number that a command prints, in scored rounds: make one change, score it, keep
  it if the score improves, undo it if not, log it, repeat until a limit. Use when asked to
  "hill climb" something, or to keep changing something until a measured number (load time,
  bundle size, test time, a pass rate) gets as good as it can. Commits each kept round on a
  branch. Not for a single fix or optimization, for work with no scoring command, or for an
  app that calls the Claude API and has an eval (use `/claude-api hillclimb`).
argument-hint: "[what to improve] [the command that scores it]"
license: MIT
metadata:
  version: "0.2.0"
---

# Hill climb

A score stands in for what the user wants, and a loop that only sees the score will drift
toward whatever raises it. The script keeps the loop honest about the number. You keep it
honest about the goal.

## Contract

- **Input:** `$ARGUMENTS`: what to improve and, if the user has one, the command that scores it.
- **Output:** one commit per kept round on the current branch, and a report: score before and
  after, held-back score before and after, a fresh reader's verdict, and the table of rounds.
- **Does not:** change the scorer, the check or the held-back examples during a climb; push;
  call a gain real on the practice score alone.

The script is `${CLAUDE_PLUGIN_ROOT}/scripts/ts/climb.ts` (current Node). `--help` lists every flag.

## 1. Set it up

If one cause obviously explains the number, make fixing it round 1. Work these out from the repo,
and ask only for what you cannot find:

- **Score:** a command whose last line is a bare number. If there is none, write a small one,
  show it to the user and commit it before the climb. Read some of the real output behind the number
  first, so the score measures what is wrong with it. Prefer a count or a size to a time: times
  drift as the machine gets busy, so print the best of several runs and expect small gains to be undone. If the goal has no honest number, say so and stop.
- **Scope:** the files a round may change. The scorer, the check and the held-back examples stay outside it.
- **Check:** a command that must pass for a change to be kept, usually the tests. Put a
  floor under anything else that matters here too, such as memory when you climb speed.
  When behaviour must stay the same, tests alone miss too much: have the check also compare old and
  new code on fresh random inputs, including broken ones.
- **Lock:** `--lock` every file the score reads that git ignores or that lives outside the repo. The
  scope rule cannot see edits there.
- **Held-back score:** the same measure on examples or inputs you will not look at while
  climbing. Set one whenever the score comes from a list of examples. If there is no second
  measure, say that in the report.

Then answer one question in a sentence to the user: **what is the cheapest way to raise this
number without giving them what they want?** (Delete the feature, skip the tests, memorise the
examples.) If the check would not catch it, tighten the check first.

If a score run costs money, the climb costs up to `repeats x (3 x rounds + 3)` runs, plus
`2 x repeats + 1` held-back runs. Most cost far less: only a round that looks like a gain is scored
three times. Give the user that figure and wait for a yes.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/climb.ts" start --score "npm run -s score" --goal down \
  --scope src --check "npm test" --holdout "npm run -s score:held-back" --max-rounds 20
```

`start` refuses `main`, uncommitted work and a check that already fails. It scores three times to
learn the noise, and scores an apparent gain again, old code against new, before keeping it. Use
`--repeats 1` for a score that never varies, which skips both.

## 2. Climb

Each round:

1. Look at evidence for what holds the score back (a profile, the failing examples), not only the number.
2. Make **one** change. With two, you cannot tell which one moved the score.
3. `node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/climb.ts" round --note "<the change, in a few words>"`

The script runs the check, scores the change, then commits or undoes it. Take its verdict: no
re-rolls of an undone change, no commits of your own. Start with the change you expect most from. If it refuses
because a file is outside the scope, put that file back. Undone changes are saved as patches, so nothing is lost.

If a kept round turns out to have broken something, repair it next and run
`round --fix --note "<what broke>"`, which keeps a repair even though the score does not improve. Use
it for nothing else.

After two undone rounds in a row, try a different kind of change, not a variation. Stop when the
script says so, or sooner when you have no idea left that the evidence supports. If the only way left
to raise the score is to cheat it, stop and say so: the score is wrong, and that is the finding.

## 3. Finish

1. `node "${CLAUDE_PLUGIN_ROOT}/scripts/ts/climb.ts" finish` scores the start and the end again side by side, then prints the report.
2. Get **fresh eyes**: give a subagent the result and the goal in plain words, without the score,
   the log or your opinion, and ask whether it meets the goal and what got worse. Without
   subagents, ask the user to look.
3. Report the held-back change first, then the practice score, what the fresh reader said, and
   the table. If the held-back score did not improve, or the reader says it got worse, say that the climb did
   not work, whatever the practice score shows.
