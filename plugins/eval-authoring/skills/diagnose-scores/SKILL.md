---
name: diagnose-scores
description: ALWAYS invoke this skill first when scores already exist and you are asked where to start on an eval case with a negative Delta or a low score on replies that look correct, even when nothing is to hand to run, because it sets the order of suspects (judge first). Explain why an eval case scored low - "my eval fails", "score 0.4", negative or zero Δ, 0.00 on output that looks correct, exit 1 or 2 with fine-looking results. Free, read-only. Not for running evals (run-evals) or writing cases (author-cases).
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/../../scripts/ts/diagnose/diagnose.ts *), Bash(node ${CLAUDE_SKILL_DIR}/../../scripts/ts/judge-agreement.ts *), Bash(node ${CLAUDE_SKILL_DIR}/../../scripts/ts/run-evals/actors.ts *)
argument-hint: "[results-dir | aggregate-result.json | plugin-path]"
---

# Diagnose eval scores

## Contract

- **Input:** `$ARGUMENTS`: an `aggregate-result.json`, the results directory holding one,
  or a plugin path. With no argument, use the plugin in the working directory.
- **Output:** per case that is not useful, a cause, whether the failing reply is worse for
  the user, the evidence and the next step.
- **Does not:** start a paid run, edit cases or the plugin, or compute a Δ, mean or
  verdict itself.

The diagnosis script (`${CLAUDE_SKILL_DIR}/../../scripts/ts/diagnose/diagnose.ts`, run with
`--help`) finds the facts and gives each case a verdict. It is free (no model calls), and its
text output is short enough to read in this context, so no subagent is used. This skill
interprets the verdict.

## Steps

1. **Find the result file.** A file argument is used as given. A directory is searched for
   `aggregate-result.json`. A plugin path means `<plugin>/evals/results/<timestamp>/`:
   take the newest timestamp that has one. Say which file you chose. If none exists, stop
   and say so: a run is needed first, and starting it is the user's call (see the
   [run-evals](../run-evals/SKILL.md) skill).
2. **Run the script:** `node ${CLAUDE_SKILL_DIR}/../../scripts/ts/diagnose/diagnose.ts --format text RESULT.json`
   (a current Node, see `.nvmrc`). If it fails, report the error and stop; do not estimate a verdict by
   hand. Never run `claude plugin eval`.
3. **Read the replies** of every case that is not `discriminates`, whatever its verdict:
   each `## Final reply` in the replies files the script lists, both arms. For each failing
   grader, write whether the reply that failed it is worse for the user than one that
   passed or the other arm's, with a short quote. With no replies files, write "replies not
   read" in the output and name no cause in the skill.
4. **Suspect the case before the skill.** Answer each with yes, no, unknown or n/a, and
   the evidence. Name a cause in the skill only when no answer is no or unknown; otherwise
   the next step is the case or the run setup.
   - **Premise:** is the failing reply worse for the user, as written in the replies step?
   - **Reproduces:** does the case come from a reported failure, and does that failure show
     in the without arm or on the pre-edit skill text? n/a when no failure was reported.
   - **Tools:** do the runs have the tools the skill branches on? Read the skill, then the
     tool calls in the replies files.
   - **Tool errors:** did every call the skill depends on succeed? Read the script's
     `tool error` and `tool errors unknown` lines.
5. **Interpret** each case below, using the script's numbers as given. Read the result file
   only in slices (`jq`, `grep`) for detail the verdict lacks (grader names, which grader
   failed in which arm, `arms.with[].error`, judge explanations); it is verbose. Read the
   case files and the skill under test to name the concrete change.

## Interpretation

- **`run-error`, or 0 across many runs:** read `arms.with[].error`. A usage or rate-limit
  message means the zeros are not a regression. Recommend a re-run after the limit resets;
  do not diagnose the skill from those runs.
- **`negative-delta`:** suspect the judge first. Find the failing `llm` grader in the with
  arm and read its explanation. If the judges disagree (PASS and FAIL votes in one
  explanation), the rubric is unstable: tighten the PASS and FAIL conditions, then re-run (paid:
  cases x runs x arms). `--judge-model sonnet` is unmeasured advice, and judge scores
  compare only at the same pinned judge.
- **`negative-delta` with a consistent judge:** if every vote agrees (say 24 of 24 FAIL in
  the with arm) the judge is stable, so re-running it with the same configuration is
  unlikely to move the score (a different `--judge-model` is only a sensitivity check, not a
  fix). Unanimity does not say which side is wrong: the with-arm replies may really
  be worse, or the rubric may consistently reject acceptable replies. Read the judge's
  explanation and a with-arm transcript (or the `mock-recordings/` below) to decide. If the
  replies are worse, the next step is an edit to the skill's text, not to the case; if they
  look right, fix the rubric's PASS and FAIL conditions.
- **`no-discrimination` with a `tool_used: Skill` grader failing in the with arm:** the
  skill's description did not trigger on the prompt. Compare the two and propose a
  description change. If the Skill grader passes and Δ is still about zero, the model does
  this by default: reword the case around what the skill adds, or drop it. If the
  behavior is wanted whatever the skill does, the skill may be retired and the case kept
  as a regression net. Only a
  should-not-fire case is a regression guard (delta 0 by design; say so in `expected_outcome`).
  For a case that dispatches a subagent with delta 0 or a low score, first run
  `node ${CLAUDE_SKILL_DIR}/../../scripts/ts/run-evals/actors.ts TRACE` (free): denied tools or reads in the subagent explain the score before the judge does.
- **`split-judge-votes`, `high-variance`:** an unstable criterion. Name the grader, the
  condition two judges could read differently, and the rewording. To size the noise, run
  `node ${CLAUDE_SKILL_DIR}/../../scripts/ts/judge-agreement.ts RESULTS` (free; `--labels FILE` of
  human PASS/FAIL adds agreement, kappa, TPR and TNR). It cannot re-run the judge; to put the
  judge on labelled replies, hand off to [validate-judge](../validate-judge/SKILL.md) (paid, tiny).
- **`no-scored-graders`, `no-delta-signal`:** every grader is excluded from scoring
  (`arm: with-only`, `tool_used: Skill` without `arm: both`, mock-calls on plugin mocks) or
  only one arm ran. Name which, and the change (`arm: both`, a free grader that counts, or
  `--ablation` back to two arms).
- **`judge-skipped`:** the cost ceiling skipped paid graders; not a signal. Recommend a higher
  ceiling or a free grader.
- **`weak-signal`:** Δ inside noise, positive or negative (a drop within the t cutoff below lands here, not under `negative-delta`). Do not change anything on this case alone: read its replies, and recommend more cases before more runs (unless an arm has under two usable runs, so its noise is unknown: then rerun first, as the `single-run` finding says). More runs are pointless when both arms have SD 0 (the 0.05 floor sets the bar, so more identical runs cannot change the verdict): then a larger effect or a sharper grader is the lever.
  A case you are looking at because it scored unusually low or high was selected by that
  score, and on a re-run it will tend to land closer to average (regression to the mean). Re-run it
  (paid: cases x runs x arms, hand to [run-evals](../run-evals/SKILL.md)) before changing the
  skill or the case on that score alone, unless both arms have SD 0: identical re-runs cannot
  move the verdict, so use the larger-effect or sharper-grader lever above. A case whose grader was edited after seeing a run is
  selected too: say the later number is not independent evidence the edit worked.
- **`both-arms-pass-all` / `both-arms-fail-all`:** a case that cannot fail (or has almost no headroom, both means at least 0.95: check for a leaked answer, then fix or drop it), or never passes
  (check graders and grants).
- **`turn-limit`:** a run used every allowed turn and every non-guard `last_message` grader
  failed, which is consistent with a cut-off (no final reply, so those graders failed for the
  wrong reason; its score still counts). Recommend a higher `max_turns` or less work in the
  prompt before reading anything else into the case. At `info` the result could not tell a
  cut-off from a reply on the last turn: no grader definitions, no `last_message` grader, every
  `last_message` grader is a `not_contains` guard (see `vacuous-graders` below for the guard
  shapes), or a grader has no pass/fail value. In the guard-only case the case cannot detect a
  cut-off at all; it needs one positive `last_message` grader.
- **`vacuous-graders`:** the named graders pass in every run of both arms, so they cannot
  discriminate: a check the baseline satisfies trivially ("did not read X" with no X), or a
  negative pattern the prompt itself contains. A guard (`match: not_contains`, `tool_used` with `max` 0 or 1, `file_exists` with `exists: false`) is
  expected to pass in both arms and is not named when the result carries the case's grader
  definitions; at `info` it could not be told apart, so check `case.yaml` first. Otherwise
  reword each one; a should-not-fire case is the exception.
- **`discriminates`:** one line; do not invent a problem.

Partial results (the script prints `PARTIAL`) are left out of trends; say so.

A rise on the case you singled out is not evidence for your fix; credit the fix from the
delta over the suite, not from that case's with-arm score. A run that loads only the plugin
under test (the only kind `claude plugin eval` makes) cannot show how a `tool_used: Skill`
grader fares when other skills compete for the prompt; `run-evals --neighbours <siblings>`
measures that for sibling plugins.

## Verdict cutoffs

The numbers behind the verdicts, as set in
`plugins/eval-authoring/scripts/ts/diagnose/verdict.ts` (`DEFAULT_THRESHOLDS`). Scores run 0 to 1; Δ is the with-arm mean minus the
without-arm mean over usable runs.

| Verdict | Rule |
|---|---|
| `negative-delta` | Δ < 0 and beyond the t cutoff |
| `no-discrimination` | Δ = 0 exactly |
| `weak-signal` | Δ ≠ 0 and within the t cutoff, positive or negative; also any positive Δ beyond it when an arm has under two usable runs (noise unknown) |
| `discriminates` | Δ > 0 and Δ > the t cutoff, with both arms' standard deviations known |

There is no fixed neutral band: a small Δ is called noise by the t cutoff, not by a dead zone around zero.

The t cutoff is the two-sided 95% t quantile at the smaller arm's run count minus one (4.30 at 3 runs, 2.78 at 5, 2 from 31) times the standard error of Δ, floored at 0.05 so two arms with SD 0 do not count as noise-free. With an arm under two usable runs the SE is the 0.05 floor and the quantile is 2, so the cutoff is 0.10. The `both-arms-pass-all` finding fires when both arm means are at least 0.95.

| Finding | Rule |
|---|---|
| `high-variance` | an arm's run-score standard deviation is above 0.35 when the arm has 5 usable runs or fewer, above 0.25 with more |

The t cutoff, the 0.05 SE floor, the 0.95 ceiling and the 0.35 / 0.25 SD cutoffs are rules of thumb the script chose,
not measured limits. They may change; `verdict.ts` is the authority. Override one for a run with
`--se-floor N`, `--near-ceiling N` or `--high-variance N` (replaces both SD cutoffs), or opt in to a dead zone with
`--neutral-band N`: a Δ below N reads as `no-discrimination`.

## Reading `mock-recordings/`

A case with a `type: agent` mock has a model answer as the fake server, so its output varies
between runs. The results directory then holds a `mock-recordings/` folder (with an
`ADOPT.txt`). Open the recordings for the with-arm runs of the failing case and compare:
if the mock answered differently from run to run, the variation came from the mock, not the
skill. Copy the recordings to `mocks/.replay/<server>/` as `ADOPT.txt` says to make runs
repeatable, then re-run
([fixtures and mocks](../author-cases/references/fixtures-and-mocks.md)). If the mock
answered the same every time, look at the transcript instead.

## Output

Per case that is not `discriminates`: **Cause** (one line), **Case checks** (the four
answers), **Evidence** (verdict, finding,
and the file, grader or error text you read), **Next step** (smallest change naming the file
to edit, or the one question that settles it). No preamble. When the next step is a case edit
(graders, prompt, mocks), hand it to [author-cases](../author-cases/SKILL.md); when it is a
re-run, say it is paid (cases x runs x arms) and hand it to [run-evals](../run-evals/SKILL.md).

## Sample answer

Illustrative numbers, not from a real run. Script output for one case: `negative-delta: the plugin scores -0.208 below no plugin`;
with-arm mean 0.5, without-arm 0.708. The `llm` grader `friendly_tone` shows `PASS PASS PASS`
in the without arm and `FAIL FAIL FAIL` in every with-arm run.

> **Cause:** the judge is consistent; the with-arm replies are worse (they drop the
> breaking-change guidance in 4 of 6 runs).
> **Case checks:** premise yes, reproduces yes, tools yes, tool errors yes.
> **Evidence:** `negative-delta`, Δ -0.208; `friendly_tone` votes are unanimous in all 6
> with-arm runs (the grader explanations in `aggregate-result.json`).
> **Next step:** edit the skill's output section in `skills/release-notes/SKILL.md` to
> require the breaking-change line; leave the case as is.

## Gotchas

- `claude plugin eval` fails a run below its pass threshold, and the default is strict
  (`1.0`), so exit 1 with scores that look fine is common. A low score and a failed gate
  are different questions; say which one it is.
- Partial or rate-limited runs (exit 7 from the [run-evals](../run-evals/SKILL.md) wrapper)
  are not regressions.
