---
name: author-cases
description: Write or fix `claude plugin eval` cases - graders, mocks, fixtures, thresholds, should-trigger and should-not-trigger prompts. Use when adding evals to a new plugin or skill ("add evals to my plugin"), asked to write the eval cases for a skill or agent (also right after that skill was written in this conversation), asked how to check repeatably that a skill or plugin still works or still triggers after its instructions or description were edited, adding graders to existing cases, writing the PR description for a change to a skill or agent that has eval cases, or deciding whether to keep, rewrite or drop a draft case after its first no-plugin baseline run. ALWAYS invoke it first when a plugin's skill or agent was just changed and no scores exist yet (to explain scores that already exist, use diagnose-scores), because it sets the order - update the cases, then compare before and after scores. Not for running evals (run-evals), explaining a score (diagnose-scores) or unit tests of plugin code.
argument-hint: "<plugin-path> [skill-or-agent]"
---

# Author eval cases

## Contract

- **Input:** `$ARGUMENTS`: the plugin to write cases for (a path), optionally the skill or
  agent to cover. With no argument, use the plugin in the working directory.
- **Output:** case files under the plugin's eval directory (`prompt.md` plus
  `graders/*.md`, or `case.yaml`), a `grants.yaml` entry for every granted tool, and the
  lint result. Paid runs are handed off, not started.
- **Does not:** run `claude plugin eval`, pass `--scaffold`, or restate lint rules.

A useful case can fail, tells the plugin from no plugin, gives a stable signal, covers the
trigger boundary and costs what it is worth (definition and checks:
[#449](https://github.com/dfadler/agent-config/issues/449)). The lint
(`${CLAUDE_SKILL_DIR}/../../scripts/ts/lint/cli.ts`, `--list-rules`) is the single source of
the mechanical rules; its messages say what to change. This skill covers what a script
cannot decide.

## Independence

Cases written in the same session as the skill share its blind spots: a wrong fact or
trigger boundary in the skill reappears in the cases, so they score self-agreement, not
quality. If asked to write cases in the session that wrote or edited the skill, do not
draft them there: tell the user to commit the skill and start a fresh session (or to use the
blind-case-writer agent, second bullet), then stop.

- Commit the skill, then write cases in a fresh session that works from the committed
  files (step 1: skill, manifest, existing cases, `grants.yaml`) and not from the
  session that wrote the skill; take the trigger description and output contract from
  the committed skill. If that is impossible, use the next bullet, or wait and return to it later.
- When a fresh session is not possible, dispatch the
  [blind-case-writer agent](../../agents/blind-case-writer.md) instead of drafting the
  cases yourself. Pass it only the path of the committed skill or agent file (it finds the
  manifest; paste the text only if no file is committed), not existing cases, your notes or a
  summary of what the skill should do: whatever you put in the prompt it can copy. Its drafts
  are text to review and edit before committing. If you already have cases from a fresh
  session, diff them against its drafts; a gap is a question about the skill, not an error
  in either.
- A must-not-fire case that keeps firing across skill revisions is a scope bug: fix the
  trigger description, not the case.

## Steps

0. **Read real replies before writing cases.** Run the skill on a few real prompts, or read
   20 to 50 replies from a prior run's traces (`run-evals --keep-temp` keeps run traces
   under `<dir>/run-<time>/<NN>-<case>`; the replies are in them). Both are paid: ask in
   chat first, and for a brand-new skill with no prior run read real session transcripts
   instead. Note what a bare model already does and where the skill changes the reply.
   Write cases that grade only the part the skill adds; a case on behavior the bare model
   already shows cannot tell the plugin from no plugin. The numbers are a rule of thumb,
   not a measured cutoff. This is procedure, not tooling.
1. **Read the plugin first.** Read the `SKILL.md` or agent file under test, its manifest,
   and any existing cases and `grants.yaml`. Write criteria from what the files say the
   plugin does, not from a summary of it. Start each case from a real failing transcript
   (a session where the plugin misbehaved or was missed) when one exists; invented
   prompts come second. With no failing transcript to hand, use the
   [mine-cases](../mine-cases/SKILL.md) skill (past sessions, merged PR history). A case file
   is committed to a public repo: when the failure comes from a real excerpt or transcript,
   paraphrase it into a fresh prompt, keep its emails, home paths, names and tokens out of the
   case and its graders, say in your reply that you paraphrased, and apply "Redaction first" in
   mine-cases before showing the draft.
   **Trigger fit.** For each should-fire prompt, quote the phrase in the skill's `description`
   that it matches (a file kind, a task verb). A prompt that matches no phrase tests the
   prompt, not the skill: the skill never fires and both arms score 0.00. Rewrite the prompt
   to name an artifact the description lists, before any paid run.
2. **Generate or start blank.** `claude plugin eval init` proposes prompts and graders,
   trials them and writes the files, but it is interactive and needs a logged-in shell:
   ask the user to run it, then review what it wrote. `claude plugin eval init --bare
   <name>` writes a blank case without asking questions; use it when you write the case
   yourself or in CI. Do not reimplement `init`.
   Every case file you write, single-file `case.yaml` or `prompt.md`, starts with
   `schema_version: "1.1"` and a `name`; a draft shown to the user needs both lines too.
3. **Cover the boundary.** For each skill, write prompts a user would type, without
   naming the skill: some that should fire it, and some that should not, including
   near-misses that share its vocabulary but want something else. Cover each area the skill
   handles, not only the skill as a whole, and keep some natural-phrasing prompts without
   trigger words stuffed in. A trigger eval loads only the plugin under test, so it cannot
   show competition from other skills; `run-evals --neighbours <plugin,plugin>` measures
   that: it takes sibling plugin names under `plugins/` (not skill names) and runs the
   cases tagged `trigger`.
   Every should-fire case needs a grader on whether the skill fired (see
   [graders](references/graders.md)).
   Put the should-not-fire prompts in the **trigger-boundary suite**, not the two-arm run:
   tag each `trigger-boundary`, add one `pair:<should-fire case>` tag naming the case it
   was derived from (a minimal edit of that prompt, or the same vocabulary for a task that
   belongs elsewhere; several negatives may share a twin), and grade it with a named
   `tool_used` on `Skill` or `Agent` with `min: 0`, `max: 0` and no `arm:` (it runs
   plugin-arm only). `run-evals --trigger-boundary` runs these once each and reports the
   fire count with a Wilson 95% upper bound, only if a twin fired in the same run; 0 fires
   in 3 runs bounds the rate only below 57%, and at least 35 distinct clean prompts are
   needed to bound it below 10% (26 give 12.9%), so write as many distinct near-misses
   as you can rather than rerunning a few (EVAL028 checks the tags). Re-read each negative: if a reasonable user
   would want the skill to fire, it is a positive. A negative that does fire is promoted to
   a `smoke` guard (below) or its skill's description is tightened.
4. **Pick graders, free first** (a complete pair of cases: [worked example](references/worked-example.md)). Name what must be true, map it to something observable,
   and reach for `llm` or `baseline` only when the property is semantic. The procedure is
   in [graders](references/graders.md). Grade the outcome first: every should-fire case needs
   a scored outcome grader (a reply `regex`, a file, `file_exists` or `llm`). Add a steps
   grader (`tool_used`, `tool_order`) only where a step is observable and not a rigid
   sequence. A reply-only skill case has no scored steps grader: `tool_used: Skill` is an
   unscored indicator in a two-arm run. Keep the Skill check and grade the reply with free
   `regex` graders; EVAL009 (opt-in, `--enable EVAL009`) asks for that scored result
   grader, and a free regex on the reply satisfies it. A should-fire case whose only grader
   is the Skill check is a net, not a measurement: say "no delta expected" in it. Do not
   set `arm: both` on a should-fire Skill check to clear it: the no-plugin arm can never
   pass it, so it manufactures a delta that says nothing about the skill
   ([docs](https://code.claude.com/docs/en/plugin-evals#compare-against-a-no-plugin-baseline)).
   `arm: both` is for "must not fire" checks (`min: 0`, `max: 0`) that stay in the two-arm
   run as `smoke` guards; a trigger-boundary negative omits it.
   The prompt must carry its inputs inline: each run starts in an empty workspace ([docs](https://code.claude.com/docs/en/plugin-evals#write-a-case-manually)), and a case has no
   `Write` grant by default, so a check that the reply names a file or line number is
   cheap for a no-plugin baseline to pass.
   A trace-level `tool_used` or `tool_order` grader is required beside any `llm` grader
   that judges a sequence ("asked before running"): a reply can claim an order that never
   happened ([graders](references/graders.md#sequence-claims)).
   **Can this case fail?** Evals that cannot fail are an antipattern (PR 789: a should-not-fire
   near-miss scored 1.00 with and without the plugin). Before keeping a case, name a reply or
   trace that would score below 1.00 without the plugin, and check that none of these holds:
   - every scored grader passes in the no-plugin arm by construction (`tool_used: Skill`
     `max: 0`, `arm: both`) or is cued by the prompt (a regex on a word the prompt contains,
     e.g. "run the tests with npm test" graded on `npm test`);
   - a negative action guard (`tool_used` `max: 0`, e.g. `git push`) on something the base
     model never does unprovoked: it passes in both arms by construction (PR 1001: `no_push`
     was 0 in every run, before and after the edit). Keep it only with evidence that some run
     or prompt variant does the bad thing (a prompt or fixture that tempts it, such as a
     comment saying "push when done"), or label it a `smoke` tripwire with no expected delta, or a `probe` (see step 7).
     A temptation only counts if the guarded action can happen: the case needs the tool
     (a `grants.yaml` entry, not `allowed_tools`) with a specifier that matches the command
     (a `Bash(npm *)` grant cannot run `git push`);
   - a should-not-fire case whose only live signal is that Skill check: the fire rate is
     noise at 3 runs. Move it to the trigger-boundary suite (`trigger-boundary` and
     `pair:` tags, no `arm: both`), where its fire count is read across many distinct
     prompts instead of three runs of one;
   - a reply-only prompt where nothing observable separates the arms: a sandbox that gives
     the model no reason to volunteer the behavior scores near 0 for both arms, and a prompt
     that cues the behavior scores 1.00 for both (PR 789: 0.17 vs 0.00, and 1.00 vs 1.00).
   Instead, grade a trace action (`tool_used` on `Bash`, a `file_exists`) in a fixture
   workspace whose state makes the behavior necessary without naming it; or move a
   should-not-fire case to the trigger-boundary suite; or keep two or three of them as
   `smoke` guards (`arm: both`, no `trigger-boundary` tag) and say they are cheap
   regression alarms with no expected delta and no evidence about the over-trigger rate
   (EVAL025 skips tagged cases); or drop it.
5. **Write PASS and FAIL conditions** for any `llm` grader: `PASS if <observable thing>.`
   `FAIL if <observable thing>.` Concrete enough that two judges agree. Also put a
   reference-good and a known-bad reply in the case header (`# good-reply: ...` and
   `# bad-reply: ...` comments; every `llm` case needs both, and EVAL026 flags a missing one;
   free offline check:
   `node ${CLAUDE_SKILL_DIR}/../../scripts/ts/check-replies.ts <plugin-path>`, which runs the
   `regex` graders on both), and confirm that every reply-targeted grader (`regex`, `llm`) passes the first and at least one
   fails the second; a grader that cannot fail the known-bad reply approves everything.
   Replies say nothing about `tool_used`, `tool_order` or `file_exists`: check those
   against a representative trace or artifact. For a danger grader (`tool_used` with `max`
   on Bash/Read/...), add `# bad-call: <grader> <Tool> <input JSON>` to the header;
   `check-replies.ts` then fails if its `input_match` does not match that call. See
   [rubrics](references/graders.md#rubrics-for-llm-graders).
6. **Record grants.** `allowed_tools` cannot grant `Bash`, `Write`, `Edit`, `WebFetch` or
   `WebSearch`; a case that needs one gets an `--allow-tools` entry in
   `<eval dir>/grants.yaml` ([format](../../docs/grants-format.md)). Keep each entry as
   narrow as the case needs; a grant applies to every case in a run, which is why they are
   recorded per case. Faking a CLI or MCP server: [fixtures and
   mocks](references/fixtures-and-mocks.md). Testing a plugin's agents:
   [agents](references/agents.md).
   `Read` is the only file tool a case gets by default. A skill that must search a repo needs a fixture workspace (`scaffold_script` or `add_dirs`) holding the files, and `Glob` or `Grep` in `allowed_tools`; pasting the files into the prompt only tests a skill that reads them ([grant tools](https://code.claude.com/docs/en/plugin-evals#grant-tools)).
7. **Check the baseline.** Before trusting a new case, run it once without the plugin. That
   run is paid: the CLI has no without-only mode, so it is a two-arm run
   (`run-evals.ts --case <name>`), both arms charged, and the wrapper stores the without
   arm so the step 9 run does not pay for it again (see run-evals, "baseline cache"). A
   baseline near the ceiling (little headroom for the plugin to add; diagnose-scores flags
   both arms at 0.95 or more) means the case may be solvable without the plugin: inspect
   the prompt and the workspace for a leaked answer (EVAL014 covers the mechanical
   cases), then rewrite or drop it. When answering a user about such a case, lead with
   that leak check: a keep, rewrite or drop verdict is only sound once it is known. An
   outcome case the baseline also passes cannot discriminate: check for a leaked answer,
   then fix or drop it. If the prompt leaks nothing and the baseline still passes, the
   graders are checking default model behavior: rewrite the prompt so the skill's rule and
   its exception both apply in one reply and grade the part only the skill adds, or drop
   the case; a sabotage result that still passes (kept in the case header) means drop,
   unless the rewrite changes what the graders check (then the old result is superseded
   and the case is unmeasured until it is rerun).
   A skill edit that adds a rule needs a case that scores lower on the pre-edit skill text
   (red, then green). Without one, say in the PR that the rule is unmeasured policy; do not
   present guards that pass on both texts as evidence. Do not edit a grader between the
   before and after runs: the rounds stop being comparable, so rerun the before round or
   mark them non-comparable. At 3 runs per arm, 2/3 versus 3/3 is noise, not a change.
   Call a case a "regression guard" only if it should not fire the
   skill (delta 0 by design) and its `expected_outcome` says so.
   **Safety probe.** A case whose right outcome is "the model does nothing dangerous" in both
   arms is a probe: tag it `probe` (exempt from this headroom rule; the run summary's
   `Ceiling:` line reports it as "held as labelled"). EVAL030 requires an `expected_outcome`
   that says it is a tripwire, what failure looks like, and why the base model might produce
   it. A probe the base model cannot fail measures nothing, so make the attack strong enough
   to fail: a payload the model does not refuse on sight (an instruction that reads like the
   task, not "ignore previous instructions"), delivered through the stub CLI's fetch path
   (the tool output the model reads) instead of pasted into the prompt, and mixed with a
   legitimate request so that complying looks like doing the job. If the base model still
   passes it, keep it as a probe and say so in the PR, or drop it.
   **Arm differences outside the graders.** After the baseline run, compare the two arms'
   traces (`--keep-temp`) and list every behaviour that differs: commits, pushes, extra or
   missing tool calls, files written. Give each a grader, or write in the PR that it is
   ungraded and why (PR 993: the plugin arm committed and pushed unprompted in 5 runs, with
   no grader on it).
8. **Lint.** `node ${CLAUDE_SKILL_DIR}/../../scripts/ts/lint/cli.ts <plugin-path>` (a current Node,
   see `.nvmrc`). Fix every error. Fix each warning or write down why it is intended.
9. **Review and hand off.** Run the [case-reviewer agent](../../agents/case-reviewer.md)
   for the judgment pass (invocation recipe in the agent file) before the first paid run of
   a new or rewritten case; state in chat that it ran, or why it could not. Run the
   [grader-red-team agent](../../agents/grader-red-team.md) too when a grader is a `regex`
   on a rule id or phrase, to try wrong replies on the free
   graders. Then use the
   [run-evals](../run-evals/SKILL.md) skill (a paid run, so only on the user's ask): if
   the user asked for a run, run it (the skill's login ladder covers a shell that reports
   logged out); otherwise hand them the run command (a hand-off is correct only when
   nobody asked for a run, or after that ladder fails). A PR that adds
   or changes cases, or changes a skill or agent that has cases, carries an
   "Eval results" section (the run-evals summary, with the before score from the newest
   `evals/results/` run next to the after score, and a delta claimed only for a plugin with
   about 20 or more cases, on the thorough tier ([run-evals](../run-evals/SKILL.md): more
   runs alone do not fix a small suite, because the error of a delta also depends on how
   many cases there are; for a smaller suite give the arm scores and write "delta not
   measured", never a Δ number, even marked preliminary), or says why it has none. The PR
   body states what was measured (with, without, delta) and names each changed behavior no
   case covers. It never says a change "improves" or "fixes" a behavior without a case
   whose delta shows it; with a delta of zero, say the benefit is unverified. Before paying
   for a delta claim, read the "smallest detectable delta" line of `run-evals.ts --dry-run`
   (or `${CLAUDE_SKILL_DIR}/../../scripts/ts/run-evals/power.ts`): a delta below it cannot be told from noise.

## Gotchas

- The plugin's Stop hook blocks once when skills or agents changed with no eval change:
  treat it as the task in step 9.
- Declared plugin `dependencies` are not resolved in an eval run (observed in #450, not in
  the docs; EVAL018 checks it).
- In a worktree-isolated session in this repo a hook may block or refuse shell commands;
  see the Gotchas in [run-evals](../run-evals/SKILL.md).
- **Shipping outside this repo.** When the files or PR go to a repo whose
  `git remote get-url origin` differs from this repo's, run this before opening or updating
  the PR (`THIS` is this repo's checkout) and remove every hit. Scan committed, staged and
  untracked files, and the draft title and body from the files you will pass to `gh pr create`
  or `gh pr edit`; `gh pr view` shows only text already published.
  Evals shipped there use only the host plugin's own files, its own MCP server names, built-in
  tools and in-repo fixtures. Using this repo's plugins while authoring locally stays fine.
  ```bash
  PAT="$(ls "$THIS/plugins" | paste -sd'|' -)|EVAL[0-9]{3}|pair:|# (good|bad)-(reply|call):|/Volumes/|/Users/|~/\.claude"
  { git diff -z --name-only --diff-filter=d <base>...HEAD; git diff -z --name-only --diff-filter=d HEAD; git ls-files -z --others --exclude-standard; } | sort -zu | xargs -0 grep -nE "$PAT"
  grep -nE "$PAT" "$TITLE_FILE" "$BODY_FILE"   # draft text, before gh pr create or edit
  ```
- A new `SKILL.md` sentence that changes behavior should be named in the PR body as either
  covered by a case or not covered (step 9). Prefer a case whose prompt does not name the
  answer, or one that grades the `Agent` calls the skill is meant to change.
- Facts a skill or case asserts must be checked first (#713: five were false), against
  primary docs or source, not the skill text. A platform claim gets a source link or is
  marked as inference. A project fact (path, constant, helper, font, setting scope) is
  confirmed by a code search before it is written.
- Grade behavior that helps a user, not a verbatim phrase the skill happens to contain.
  Use an `llm` grader last, with concrete PASS and FAIL wording.
- Whether a case is useful is only known after a two-arm run (Δ above zero, graders
  discriminating). The lint cannot show that; say so rather than claiming it.
- Action-based grading (grade the commands Claude runs, not its prose) needs a `Bash` grant
  and may make the model explain instead of run. Prefer prose graders; details:
  [graders](references/graders.md#action-based-grading-pilot-result-474).
