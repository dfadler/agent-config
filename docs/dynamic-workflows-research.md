# Claude Code dynamic workflows

Research for [agent-config#1322](https://github.com/dfadler/agent-config/issues/1322).
Read from [the official workflows page](https://code.claude.com/docs/en/workflows) on
2026-12-18, plus a bundled `/deep-research` run the same day (see
[Beyond the docs](#beyond-the-docs-deep-research-run)). Nothing was installed, and none of
this was checked against a live session. Recommendations at the end are mine, not the docs'.

## What they are

A dynamic workflow is a JavaScript script that Claude writes and a background runtime
executes. The script spawns and coordinates many subagents. The session stays responsive,
and intermediate results live in script variables, so Claude's context holds only the
final answer.

## How they differ from what this repo uses

| | Subagents | Skills | Agent teams | Workflows |
| :- | :- | :- | :- | :- |
| Who decides what runs next | Claude, turn by turn | Claude, following the prompt | The lead agent | The script |
| Intermediate results live in | Claude's context | Claude's context | A shared task list | Script variables |
| What is repeatable | The worker definition | The instructions | The team definition | The orchestration itself |
| Scale | A few tasks per turn | Same as subagents | A handful of peers | Dozens to hundreds per run |

The plan moves into code. That allows quality patterns such as independent agents
adversarially reviewing each other's findings, or drafting a plan from several angles.

## Using them

- **Bundled:** `/deep-research <question>` fans out searches, cross-checks sources, votes on
  claims and returns a cited report. Needs WebSearch.
- **Ask for one:** the keyword `ultracode` in a typed prompt, or "use a workflow". The
  keyword does nothing in `-p` prompts, scheduled tasks, or relayed webhook/PR-comment text.
- **`/effort ultracode`:** plans a workflow for every substantive task in the session.
  Costs more tokens, and skips the large-workflow warning and the first-launch approval in
  auto mode.
- **Watch:** `/workflows`. Keys: `p` pause, `x` stop, `r` restart agent, `s` save.
- **Save:** `s` writes the script to `.claude/workflows/` (project, shared) or
  `~/.claude/workflows/` (personal). It then runs as `/<name>`. The project copy wins on a
  name clash.
- **Plugins:** a `workflows/` directory at the plugin root (or the `workflows` manifest
  field). Namespaced as `/<plugin>:<name>`.
- **Input:** a saved workflow reads a global `args`.
- **Authoring reference:** the bundled `/workflow-authoring` skill (v2.1.248 or later).

## Script API

The file starts with `export const meta = { name, description, phases? }`, a pure literal
(anything computed drops the command from autocomplete). The body is plain JavaScript with
top-level `await`:

- `agent(prompt, opts)`: one subagent. Options include `schema`, `label`, `stallMs`.
  Resolves to `null` if stopped or on an unrecoverable API error.
- `pipeline(items, fn)`: one agent per item. Keeps `null` slots, so filter them.
- `parallel(tasks)`: runs tasks at once. Takes functions, not promises.
- `phase(title)`, `log(msg)`: group agents in the progress view, show a message.
- `Date.now()`, `Math.random()`, no-argument `new Date()` throw, so a relaunch repeats the
  same calls. Pass timestamps via `args`. `import()` fails the run before it starts.

## Limits

| Limit | Value |
| :- | :- |
| Concurrent agents | 16 default, 1 to 256 via `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS` (v2.1.269+) |
| Items per `parallel()` / `pipeline()` | 4,096 |
| `agent()` calls per run | 1,000 |
| Mid-run user input | None. Stage-by-stage sign-off means one workflow per stage |
| Workflow script's own filesystem/shell access | None. Only agents act |
| Agent restarts after a stall | Up to 5 (6 attempts) |
| Schema size in auto mode from 2027-02-16 | 4,096 characters, else the call resolves to `null` |

## Resume, cost and permissions

- **Resume:** within the same session. Completed agents return saved results. The first
  agent whose prompt differs reruns, and so does every agent after it. Leaving the session
  stops the run unless it was backgrounded and Claude relaunches it.
- **Usage limits:** a run pauses and continues after the reset, only for interactive
  terminal or local Code-tab sessions with `autoContinueAtUsageLimit` on, a reset within
  24 hours, and at most two waits.
- **Cost:** a `Large workflow` warning shows above 25 agents or about 1.5M projected
  tokens. It is advisory. `workflowSizeGuideline` (`small` <5, `medium` <10, `large` <50,
  `unrestricted`) is advice to Claude, not a cap. Default `medium`, `small` on Pro.
- **Prompt cache:** agents with matching model, tools, schema and directory share a cache
  prefix. The default TTL is 5 minutes. `subagentPromptCacheTtl: "1h"` extends it at a
  higher write price.
- **Permissions:** agents follow the session's rules. Prompts depend on mode: auto asks on
  first launch only, manual and accept-edits ask every run, bypass and `-p` never ask. In
  `-p`/SDK runs the `Workflow` tool needs an allow rule (`Workflow` or `Workflow(<name>)`),
  auto mode, bypass, a `PreToolUse` hook, or a host approval.
- **Off switches:** `/config`, `"disableWorkflows": true`, `CLAUDE_CODE_DISABLE_WORKFLOWS=1`,
  or the managed-settings toggle. Disabling also removes `ultracode`.

## Beyond the docs (deep-research run)

Source: the bundled `/deep-research` workflow, run 2026-12-18 (104 agents, about 5.3M
subagent tokens, no errors). It fetched 22 sources and extracted 99 claims. It verified 25
of them by 3-vote adversarial check: 22 held and 3 were refuted. Most evidence is
Anthropic's own posts, single-author tests, or single-reporter GitHub issues. No official
CHANGELOG.md was opened, and no bug was re-tested on a current version.

### Release history (medium confidence, partly from changelog aggregators)

| Version | Date | Change |
| :- | :- | :- |
| v2.1.154 | 2026-05-28 | Dynamic workflows ship |
| v2.1.160 | about 2026-06-01/02 | In-prompt trigger keyword renamed from `workflow` to `ultracode` (breaks prompts that used the old word) |
| v2.1.269 | | `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS` |
| v2.1.271 | | `small` size guideline default on Pro |
| v2.1.284 | | Ultracode becomes its own toggle and no longer forces `xhigh` |
| not named | by 2026-08-17 | Plugins can bundle workflows (maintainer comment on [#66032](https://github.com/anthropics/claude-code/issues/66032)). Before then, plugins could not bundle them and user-global ones did not resolve by name |

### Cost (high confidence on the shape, anecdotal on the numbers)

- Anthropic's own screenshots: `review-changes` 14 agents and 482k tokens, `deep-research`
  22 agents and 1.1M tokens ([announcement](https://claude.com/resources/articles/introducing-dynamic-workflows-in-claude-code)).
- Community runs: 142k (4 agents), 807k (27 agents), 11.4M (160 agents). Secondary sources.
- One vendor test (Opus 5.5, Claude Code 2.1.318, same six-file bug review): ultracode used
  about 7x the input tokens, 4x the list-price cost and 2.3x the wall time of `xhigh`. One
  run per arm, no quality comparison.
- Ultracode removes the large-workflow warning, so it removes a cost guardrail. Anthropic
  publishes no fixed multiplier.

### Effectiveness

No source benchmarks workflows against subagents, skills or agent teams on quality or cost.
Anthropic's argument ([claude.dev post](https://claude.dev/blog/a-harness-for-every-task-dynamic-workflows-in-claude-code/))
is that isolated subagent contexts avoid three single-context failure modes: agentic
laziness, self-preferential bias and goal drift. That is a claim, not a measurement. The
"tens to hundreds of agents" figure most likely means total agents over a run, not
simultaneous ones, given the 16-agent default concurrency.

### Known bugs (single reporters, mostly closed by the stale bot, status on current versions unverified)

| Bug | Seen on | Issue | Workaround |
| :- | :- | :- | :- |
| Name discovery only picks up `.js`. `.mjs`, `.cjs` and `.ts` are silently skipped. `scriptPath` accepts `.mjs` | 2.1.212, also 2.1.299 | [#73731](https://github.com/anthropics/claude-code/issues/73731) | Use `.js` |
| A workflow written to `~/.claude/workflows/` mid-session cannot be invoked by name until restart. It runs via `scriptPath`. The error does not mention restart | 2.1.289 | [#103659](https://github.com/anthropics/claude-code/issues/103659) | Restart, or use `scriptPath` |
| `args` arrives as a JSON string, so `args.field` is `undefined`. Duplicate reports: #72248, #75945, #76906, #77529, #78906, #80158 | 2.1.179 (Windows 11) | [#68969](https://github.com/anthropics/claude-code/issues/68969) | Normalize at the top of the script: use `args` if an object, else `JSON.parse`, else `{ task: args }` |

### Refuted claims (excluded)

A community guide ([claude-code-ultimate-guide](https://github.com/FlorianBruniaux/claude-code-ultimate-guide/blob/main/guide/workflows/dynamic-workflows.md))
claimed a `min(16, cpu_cores - 2)` concurrency cap, a one-level nested-workflow limit, a
zero-token orchestrator, and a `parallel()` vs `pipeline()` token benchmark. All three
claim groups were refuted 0-3 in verification. Do not rely on them. A claim that project
`.mjs` workflows fail with a misleading built-ins-only error was refuted 1-2.

### Open questions from the run

- Do the three bugs still reproduce on v2.1.305 or later?
- How do workflows compare with subagent fan-out and agent teams on quality and cost for
  the same task?
- Which release first shipped plugin-bundled workflows, and does `scriptPath` still resolve
  plugin or home-directory paths?
- What community patterns exist beyond the two built-ins (shared libraries, testing
  workflow scripts, cost-control conventions)?

## What it means for this repo (my reading, unverified)

- `fan-out` and `subagent-orchestration` overlap most. Both have Claude drive the fan-out
  turn by turn. A workflow moves that loop into a rerunnable script.
- Candidates to ship as plugin workflows: eval sweeps (`eval-authoring:run-evals`), PR
  review fan-outs, the programmer-research orchestration. Fit not tested.
- Cautious, opt-in adoption fits the evidence. Ship a few plugin workflows for large tasks
  only. Write them as `.js` files with a literal `meta` block, normalize `args` defensively,
  and keep `fan-out` and `subagent-orchestration` for small and medium work. Cost is the
  main risk: no source shows workflows beat a single subagent pass on quality.
- Open questions:
  - When should a task use a workflow instead of `fan-out` or a single subagent?
  - Does the `context-preservation` convention's "delegate large-output work" rule need a
    workflow branch?
  - Do `claude plugin eval` cases or `check-plugin-structure` understand a plugin's
    `workflows/` directory?
  - Should the repo document `ultracode` cost expectations?
