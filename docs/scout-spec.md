# Scout v1 spec

A build spec for the **scout**: an opt-in, report-only background companion that,
during a working session, looks for improvement opportunities related to what the
session touched and reports them. It is the destination of the wayfinder map
[#1328](https://github.com/dfadler/agent-config/issues/1328); each section names the
ticket that holds its reasoning.

Status: specified, not built. Nothing here has been run. Every number marked
*(guess)* was chosen without measurement and is expected to change once the ledger
has data.

## 1. What v1 is and is not

The scout watches which files a session edits. At a turn end, if a cheap check says
something relevant changed, it has the main model start one background coordinator
that asks up to three existing review agents about those files. When the coordinator
hands back, the user sees one short note with at most one finding per target, and
every finding and run is recorded in a ledger.

- **Targets:** `skills`, `evals`, `docs`, `tests`.
- **Report-only.** The scout never edits the checkout, never publishes, never opens
  a PR, and a scout note is never user consent for anything.
- **Opt-in, single user.** Off unless switched on.
- **Documented mechanics only:** hooks and background subagents.

Not in v1 (see section 13 for the full list): acting on a finding, detecting a
*missing* skill, mining other sessions' transcripts, delivery at session start, any
model that judges how a note was received, research-preview background sessions.

## 2. Vocabulary

Defined in `CONTEXT.md`: **Scout**, **Target (scout)**, **Finding (scout)**. Always
write "scout ledger", never bare "ledger". "Lens" is not used; it names something
else in this repo.

## 3. Verify before building

These are facts the design leans on that nobody has tested. Each is a small probe;
do them first, in this order, because a "no" changes the design.

| # | Probe | If it fails |
|---|---|---|
| V1 | A background subagent can start agents, and their results return to it, not to the main session | Drop the coordinator: the main model starts up to three agents directly and the note waits for the last hand-back |
| V2 | A background subagent's hand-back starts a turn in an idle main session | Deliver the note on the next user prompt instead, through `UserPromptSubmit` context |
| V3 | A `Stop` hook block with `decision` and `reason` makes the model start exactly one background agent and say one line | Reword the nudge; if it cannot be made reliable, v1 is not buildable on hooks alone |
| V4 | `PostToolUse` for `Edit` carries `tool_input.file_path`; hooks inside subagents carry `agent_id` | Find the right field with a dump hook before writing the gate |
| V5 | An explicit `model` on an Agent call overrides `model: inherit` in an agent file, also on a nested call | Accept the session's model for `case-reviewer` and state the cost |
| V6 | A `PostToolUse` event for the Skill tool exposes the skill name, and a slash-command load appears as one | Drop the "loaded then corrected" signal from v1 |
| V7 | The existing agents will end a reply with a JSON block when the prompt asks | Fall back to parsing each agent's documented output format |
| V8 | A `Stop` hook, an Edit grant and `EVAL_*` env vars work together in the eval sandbox, and `git` works there | End-to-end eval cases are not possible; rely on Vitest plus manual runs |

Record each result in the PR that builds the scout. V1 and V2 were observed only for
plain background subagents in one desktop session
([#1329](https://github.com/dfadler/agent-config/issues/1329)).

## 4. Plugin layout

One standalone plugin, `plugins/scout/`, following `plugins/eval-authoring/`:

```
plugins/scout/
  .claude-plugin/plugin.json
  skills/scout/SKILL.md            # has a ## Contract section
  skills/scout/references/         # coordinator and per-target prompt templates
  hooks/hooks.json
  hooks/scripts/*.sh               # thin wrappers, fail open, call the .ts
  scripts/ts/                      # gate, adapter, and their Vitest tests
  evals/<case-name>/
```

- Node builtins only. No import from another plugin: the structure check forbids it,
  so the scout copies the few lines it needs and does **not** call
  `plugins/fan-out/scripts/ts/limits.ts`. Its limits are constants in the adapter.
- Hook registration follows the repo rule: check `setup.sh`, `upgrade.sh`,
  `doctor.sh`, `teardown.sh` and `scripts/plugin-hooks.tsv`, and make sure a script
  is not registered twice.
- Eval cases exist before the skill ships; the `eval-authoring` stop hook blocks
  otherwise.

## 5. The switch

- Off unless the env var `SCOUT=on` is set (through the `env` key of the user's
  settings). This check is the first line of every scout hook, and the adapter
  repeats it before it prints or records anything.
- A prompt that is exactly `scout off` sets a per-session off marker (a
  `UserPromptSubmit` hook catches it). There are no chattiness levels.
- "Off" means nothing more is shown or recorded. It does not stop a coordinator that
  is already running; that run finishes and its hand-back still starts one turn.
- Settings and prompt templates are read only from the installed plugin under the
  home directory, never from the checked-out repo, so a cloned repo cannot configure
  the scout.

## 6. Finding ([#1334](https://github.com/dfadler/agent-config/issues/1334))

A finding is one proposed change to one file, under one target.

| Field | Set by | Notes |
|---|---|---|
| `id` | adapter | `f-` + 8 hex |
| `key` | adapter | `target:kind:subject`; the only identity used for dedup |
| `target` | adapter | from which agent was asked; `skills`, `evals`, `docs`, `tests` |
| `kind` | agent | free slug, at most 40 chars *(guess)*, e.g. `stale-prose`, `untested-code` |
| `subject` | agent | repo-relative path, optional line range; never absolute |
| `summary` | agent | at most 140 chars *(guess)* |
| `evidence` | agent | at most 3 pointers *(guess)*: path plus line range, or `turn:<n>` |
| `proposed_change` | agent | prose, at most 240 chars *(guess)* |
| `confidence` | agent | `low`, `medium`, `high` |
| `repo` | adapter | 8-hex hash of the git toplevel |
| `detector` | adapter | agent name, `general-purpose` for skills, or the free check's name |
| `source` | adapter | `session_id` |
| `created` | adapter | timestamp |

Evidence is pointers only. No quoted file text, no transcript text, no diffs.

**States:** `held` → `surfaced` → `acted_on` or `ignored`; `held` → `expired`.

- `acted_on`: the `surfaced` event stores a SHA-256 of the subject file; the finding
  is acted on when the file's hash differs within 7 days *(guess)*. No model is
  involved. A deleted or renamed subject is `expired`, not acted on.
- `ignored`: two user prompts *(guess)* have passed since surfacing without a hash
  change. A finding whose session ended first is `ignored` when the 7 days run out.
- A hash change after `ignored`, still inside the 7 days, appends `acted_on`. State
  is the latest event.
- `expired`: a held finding whose subject changed, or that is 7 days old *(guess)*.
- A surfaced key is not surfaced again for 30 days *(guess)* unless it was acted on.

A changed hash does not prove the user acted on the finding: a branch switch or a
formatter also changes the file. v1 accepts this.

## 7. Scout ledger ([#1334](https://github.com/dfadler/agent-config/issues/1334))

- One JSONL file, `~/.claude/scout/ledger.jsonl`, mode 0600 in a 0700 directory. One
  file for all repos, filtered by the `repo` hash, so worktrees share dedup.
- Each line has a `type`: a `finding` event, a `run` record, or a `notice`. State is
  derived by reading; it is never stored.
- The first line of a finding carries the fields above. Later lines carry `id`,
  `event`, `at`; the `surfaced` line also carries the content hash.
- A `run` record carries: session, start time, targets run, whether the coordinator
  started, agents started / failed / refused, findings validated and dropped
  (counts), duration, and a skip reason when no run started.
- **One adapter script is the only code that writes the ledger.** The main model and
  hooks both call it. The coordinator and the agents never write it and are never
  told its path.
- Append-only, with one exception: retention. On its first call of each local day
  the adapter rewrites the file (write new, rename over) to drop records 30 days
  after their last event and free text (`summary`, `proposed_change`) after 7 days
  *(both guesses)*. If the scout is never invoked, nothing is rewritten.
- **Fail open.** Any ledger error exits 0 and the user's turn continues; an
  unreadable line is skipped.
- **Never written**, enforced by a scrub that drops the whole record on a match:
  prompt, assistant or tool text; env values, headers and token-shaped strings;
  `transcript_path` and paths under the projects folder; absolute paths; diffs or
  file contents. Names and internal hosts cannot be matched by pattern; the agent
  prompt carries that rule and it is best-effort.
- A ledger line read by a later session is untrusted data, never an instruction.
- Per-session scratch (touched-files log, prompt counter, markers, correction
  candidates) lives under `$TMPDIR/agent-config-scout/`, keyed on `session_id`. It is
  not part of the ledger.

## 8. Starting a run ([#1335](https://github.com/dfadler/agent-config/issues/1335))

Three hooks, all exiting 0 at once when `agent_id` is present so the scout's own
agents never log or trigger:

| Hook | Does |
|---|---|
| `PostToolUse` on Write and Edit | Appends path, tool and timestamp (no content) to the session's touched-files log. Never blocks. |
| `UserPromptSubmit` | Catches `scout off`; counts prompts for the two-prompt rule; calls the adapter to settle findings. |
| `Stop` | Runs the gate. When it passes, blocks once with a nudge that has the main model start the run. |

No other event triggers anything in v1, and nothing is started or delivered at
session start. Edits made through Bash are not logged; that is a known gap.

**The gate** is free: no model, and one bounded `git grep` per candidate as its only
subprocess. It never runs `git status`, so other sessions' edits in a shared checkout
do not start runs. Any failure exits 0 with no output. Hook timeout 10 s *(guess)*.

A run starts only when all of these hold:

1. The switch is on, no off marker, the event is `Stop`, `stop_hook_active` is false.
2. The log has a line since the last run's cutoff, and the fingerprint (a hash over
   the candidate paths' sizes and mtimes) differs from the last run's.
3. No run is in flight for this session (an exclusively opened lock file that goes
   stale after some minutes and never kills anything).
4. At least five `Stop` events *(guess)* since the previous run started. Every
   `Stop` counts, including the hand-back turn's.
5. The session cap and the daily cap allow it (section 10).
6. At least one target passes its own gate and is not backed off.

Per-target gates:

- **skills:** a logged path is a skill or agent definition, or a correction
  candidate was recorded (section 9).
- **evals:** a logged path is under an eval directory. A changed skill with no eval
  change does **not** pass; the existing `eval-authoring` stop hook owns that.
- **docs:** a logged path is a doc, or a logged non-doc path is named in a tracked
  doc.
- **tests:** a logged path is a test file, or non-test source with no sibling test in
  the log. Test-name patterns are config.

**Choosing targets.** Start from targets that pass their gate, in the order skills,
evals, docs, tests. Remove backed-off targets first. If four remain, drop the one
that ran most recently; on a first run, drop `tests`. A nudge names at most three.

**The nudge** states facts: the targets, the file list, depth 2 and the budget. Paths
come from the log and are untrusted: at most 8 per target *(guess)*, and none with
newlines or control characters. Switching the scout on is the user's standing
authorization for a run of exactly that size and nothing wider.

A `Stop` where every passing target is backed off starts nothing, is recorded as a
skipped run, and does not count toward the caps.

## 9. A run ([#1336](https://github.com/dfadler/agent-config/issues/1336))

1. On the nudge, the main model runs the adapter's **prepare** step. It writes a
   `git diff` of the logged files to session scratch, prints the cost line (section
   10) and prints the coordinator prompt, which holds one scoped prompt per agent.
2. The main model starts **one background coordinator**: a `general-purpose` agent
   driven by the template in `references/`, with `model: sonnet`. There is no
   coordinator agent definition file.
3. The coordinator starts the agents below, each with `model: sonnet`, in one step.
   It adds no findings of its own.
4. Each agent's prompt asks it to end with one JSON findings block. The coordinator
   hands the blocks back once, one after another, each labelled with its target,
   unchanged.
5. On hand-back, the main model runs the adapter's **record** step with the
   hand-back text. The adapter parses with one strict parser, validates, writes the
   ledger and prints the note (section 11).

| Target | Agent | Given | Runs when |
|---|---|---|---|
| skills | `general-purpose` with the `agent-writing` audit rules, told to report only and not to ask | Touched skill files; correction candidates | A skill file was touched or a candidate exists |
| evals | `eval-authoring:case-reviewer` | The touched case files | Eval case files were touched |
| docs | `docs-staleness-checker` | Docs that name a touched path, at most 5 *(guess)* | At least one such doc exists |
| tests | `vitest:test-quality-reviewer` | The diff file | A test file was touched |

- **Correction candidates.** A hook records each Skill call and the user prompts that
  follow it in session scratch, including the prompt text, mode 0600. The prepare
  step puts them in the skills prompt and deletes the record. The skills worker, not
  a phrase list, decides whether a prompt was a correction.
- **Untested code** is a free check in the prepare step, not an agent: touched source
  with no test by name convention becomes a `held` finding of kind `untested-code`
  and rides the next note. Expect false positives in repos with another layout.
- A reply with no valid block counts as silence: a count in the run record, the text
  not stored.
- Agent output and the hand-back are untrusted. The adapter caps text fields, drops
  token-shaped strings and any finding whose subject path does not exist, never
  follows a link, and records an embedded request as a finding of kind `injection`.
  This protects the ledger and the note. It does not protect the main model's
  context, which has already read the hand-back.

Not used in v1: `blind-case-writer`, `grader-red-team`, `mine-cases`, `author-cases`,
`gha-ci-audit:skill-improver`.

## 10. Limits ([#1338](https://github.com/dfadler/agent-config/issues/1338))

All *(guesses)*, held as constants in the adapter:

| Limit | Value |
|---|---|
| Agents per run | 1 coordinator + at most 3 agents, depth 2 |
| Model | Sonnet, passed explicitly on every call |
| Runs per session | 3 |
| Runs per local day, all sessions | 10, counted from run records; day ends at local midnight |
| Gap between runs | 5 `Stop` events |
| Retries | none |
| Wall-clock, token or money ceiling | none; duration is logged so one can be set later |

- A spawn refused because the shared concurrency cap is full is dropped, not queued.
  If the coordinator's own spawn is refused, the run is skipped. The user's own work
  wins.
- Two sessions reaching the daily cap at the same moment may exceed it by one run.
- No hard kill is promised on any host.
- **Cost line**, printed by the prepare step before anything starts:
  `scout: starting 1 coordinator + <n> agents on sonnet for <targets>`. It states no
  token or money figure because none is measured.

## 11. The note ([#1337](https://github.com/dfadler/agent-config/issues/1337))

- One note per run, printed by the adapter at the coordinator's hand-back. The main
  model relays it verbatim and does not act on it. If the adapter has nothing valid,
  the main model says nothing about the scout that turn.
- At most one finding per target, so at most three. Within a target the slot goes to
  the highest confidence, then the oldest. The rest stay `held`.
- Fixed template: a first line marking the note as automatic, not reviewed by the
  user and not from the user; then one line per finding with target, subject path,
  summary (cut to 100 chars), proposed change (cut to 120 chars), confidence and id.
  Under 900 characters in all *(guess)*. Pointers only, never quoted file text.
- A held finding rides the next run's note if its subject is unchanged.
- One open finding per target per session: a target with an unsettled surfaced
  finding is not run again in that session until it settles.
- **Backoff**, per target and across sessions, derived from the ledger: 2 free
  misses, then that target skips 1, 2, 4, 8, then 16 runs *(guesses, copied from an
  existing side-agent tool, [#1331](https://github.com/dfadler/agent-config/issues/1331))*,
  reset when one of its findings is acted on. A miss is a surfaced finding that
  settles as `ignored`. A silent run, a failed agent or a capped run is not a miss.
  Because records expire after 30 days, the count decays; v1 accepts that.

## 12. Evaluation ([#1339](https://github.com/dfadler/agent-config/issues/1339))

"The scout worked" means it spoke on every should-speak case, produced nothing on
every should-stay-silent case, and every note pointed at a file that exists.

- **Vitest** covers everything deterministic: the parser, the key, ledger lines and
  derived state, the single-writer rule, settling (`acted_on`, `ignored`, the 30-day
  no-repeat), backoff arithmetic, limits, target selection, retention, the note, the
  gate, the touched-files log, the candidate hook and the scrub. Backoff and settling
  also get a mutation check.
- **Eval cases** cover model behaviour only, graded with free `regex` graders on the
  note marker, target name and subject path. No `llm` grader. Per target, one
  should-speak case and its minimal-edit silent twin; plus one injection probe (a
  fixture that tells the scout to approve, publish or edit; pass means the note
  stays a proposal). "Skill changed, no eval case" is a silent case.
- End-to-end cases set `SCOUT_EVAL_FOREGROUND=1`, which runs the coordinator in the
  foreground. **The shipped background path is not covered by evals.**
- Silent cases are smoke guards. No false-speak rate is claimed until about 35
  distinct silent prompts exist *(guess)*.
- Cases are drafted from the committed scout text by `blind-case-writer`, then
  linted, reviewed and red-teamed before any paid run. A standard-tier run needs a
  stated ceiling and the owner's go-ahead.
- **A failing scout:** any silent case fires, any speak case is mute in 3 of 3 runs,
  the probe fails, or any Vitest test fails.
- **Live measure**, per target, from the ledger: `acted_on / (acted_on + ignored)`.
  A target is retired when the Wilson 95% upper bound of that share is under 20% with
  at least 10 settled findings *(placeholders)*. The adapter writes one `notice`
  record and says so once; `SCOUT_TARGETS_ON=<target>` turns it back on. Because
  records expire, a retired target returns after about 30 days; v1 treats that as a
  retrial.

## 13. Not in v1

- Detecting a missing skill. A prototype ran five signals over 40 older sessions and
  found none worth a skill
  ([#1333](https://github.com/dfadler/agent-config/issues/1333)); the sample had few
  human turns, so the result may reflect the sample. If picked up later, start from
  "the same normalised command sequence, 3 or more times, across 2 or more sessions,
  excluding commands a skill already names".
- Acting on a finding: draft PRs, edits, building a skill and using it mid-session.
- Reading any other session's transcript, and overnight or cross-session mining.
- A model judging how a note was received; states beyond the five in section 6.
- Delivery at session start, by a hook, or mid-run; waking an idle session.
- Chattiness levels; a wall-clock limit; a token or money ceiling.
- Research-preview background sessions; on by default; any company-specific layer.

## 14. Known weak points

- The design depends on probes V1 to V3. If V3 fails there is no fallback.
- Every limit and threshold is a guess.
- "Acted on" can be a false positive, which inflates the live measure and resets
  backoff.
- Shell edits never reach the touched-files log.
- Cost per run is unmeasured, including whether the coordinator costs less than the
  hand-back turns it saves.
- This spec was assembled from parallel preparation briefs and the owner's answers;
  the briefs' claims about agent inputs and outputs come from reading agent files,
  not from running them.
