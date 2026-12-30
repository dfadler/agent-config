# eval-authoring

Helps Claude author, lint, run and diagnose `claude plugin eval` cases
([official docs](https://code.claude.com/docs/en/plugin-evals)) for this repo's plugins.
Design and decisions: [#449](https://github.com/dfadler/agent-config/issues/449). Audience
is this repo for now; the docs are kept short on purpose.

## What a useful eval is

A case is useful when it **can fail** (a scored grader fails without the skill), **tells the
plugin from no plugin** (the two-arm delta is above zero), **gives a stable signal** (explicit
PASS and FAIL conditions, repeated runs agree), **covers the trigger boundary** (prompts that
should and should not fire the skill) and **is proportionate** (free graders first). The lint
checks what a script can; the rest needs a paid run.

## Components

| Component | Role |
|---|---|
| [`scripts/ts/lint/`](scripts/ts/lint/cli.ts) | The single source of the rules (`--list-rules` prints every rule; [what each means](docs/lint-rules.md#rules)). Free, no model calls. Everything else calls it. |
| [`hooks/`](hooks/hooks.json) | PostToolUse hook on `Write\|Edit`: lints after Claude edits a file under a plugin's eval directory and reports findings back as context. Report only, always exits 0, no-ops elsewhere and under `tests/`. |
| [`hooks/` PreToolUse](scripts/ts/hook/blind-guard-hook.ts) | Keeps `blind-case-writer` blind: on `Read\|Glob\|Grep` it exits 2 when that agent (matched by `agent_type` suffix) targets `evals/`, `case.yaml`, `grants.yaml` or a `results/` directory; also refuses a Glob or Grep glob that can match them (`**`, `**/*.yaml`); allows everything else and fails open on bad input. Not covered: a Grep with no `glob`, and a broad non-recursive Glob. This makes the agent's "never read evals/" prose untestable by an eval by design, and whether the hook fires inside `claude plugin eval` is unverified. |
| [`hooks/` Stop](hooks/scripts/eval-gap-on-stop.sh) | Blocks a stop once when a plugin's `skills/` or `agents/` changed (committed on the branch since its merge-base with `main`, or uncommitted) with no change under its eval directory, or when every case it did change is one the free check shows cannot fail (`discrimination.ts`; smoke, probe and trigger-boundary cases are exempt, and the reason names each weak case). The reason asks for updated cases and a before/after score comparison (baseline = newest `evals/results/` directory), or a one-line why-not. It nags at most once per session, keyed on the session id, so it never loops. |
| [`skills/author-cases`](skills/author-cases/SKILL.md) | Writing cases: graders (free first), mocks, fixtures, should-fire and should-not-fire prompts. |
| [`skills/run-evals`](skills/run-evals/SKILL.md) | Paid. Lints, shows the planned commands, then runs the wrapper. Runs when you ask for it in chat; otherwise asks for a go-ahead (tier and cost ceiling) and, if you decline, hands you the command. |
| [`scripts/ts/run-evals/`](scripts/ts/run-evals/run-evals.ts) | The wrapper: cost tiers `quick` / `standard` / `thorough`, one CLI invocation per case (each under its own grants), a cumulative cost ceiling, preflight checks, `--scaffold` only when you pass it (any plugin path). Also: `--changed` (only cases touched since a ref), `--neighbours` (trigger set against sibling plugins), `--trigger-boundary` (should-not-fire suite) and a local baseline cache that reuses a stored no-plugin arm (`--no-cache` ignores it, `--no-baseline` skips the arm; [#855](https://github.com/dfadler/agent-config/issues/855)). `--help` lists every flag. |
| [`skills/diagnose-scores`](skills/diagnose-scores/SKILL.md) | Finds the result file, runs the script and interprets each verdict (cause, evidence, next step). |
| [`skills/mine-cases`](skills/mine-cases/SKILL.md) | Drafts cases from real failures (session transcripts, merged PR history), redacted first: [`redact.ts`](scripts/ts/mine-cases/redact.ts) reads a transcript and checks drafts for emails, paths and tokens ([#862](https://github.com/dfadler/agent-config/issues/862)). |
| [`skills/validate-judge`](skills/validate-judge/SKILL.md) | Paid but tiny. Measures how well an `llm` grader agrees with human pass/fail labels (agreement, kappa, TPR, TNR) through a throwaway probe plugin; [`validate-judge.ts`](scripts/ts/validate-judge.ts) builds it, [`judge-agreement.ts`](scripts/ts/judge-agreement.ts) reports. |
| [`scripts/ts/judge-agreement.ts`](scripts/ts/judge-agreement.ts) | Free, offline. For every `llm` grader in saved results, the judge's vote split and how often votes were unanimous; with `--labels`, agreement, kappa, TPR and TNR against a person. Cannot re-run a judge ([#864](https://github.com/dfadler/agent-config/issues/864)). |
| [`scripts/ts/run-evals/power.ts`](scripts/ts/run-evals/power.ts) | Free. Prints the 95% per-case noise cutoff for a planned run count, given `--sd` or `--from-result`: the same cutoff `diagnose.ts` applies. A true delta at the cutoff clears it only about half the time, so it is not a power calculation ([#863](https://github.com/dfadler/agent-config/issues/863)). |
| [`scripts/ts/run-evals/actors.ts`](scripts/ts/run-evals/actors.ts) | Free, offline. Splits a kept `trace.jsonl` (`run-evals.ts` keeps one per run) into parent and subagent tool calls: counts, subagent calls touching an `evals/` path, denied calls with the error kind, whether a `check-replies.ts --probe` call ran, and each subagent's final report. Observational only; a zero `evals/` count means nothing when reads were denied. `node actors.ts [--json] trace.jsonl...` |
| [`scripts/ts/check-replies.ts`](scripts/ts/check-replies.ts) | Free, offline. Runs each case's `regex` graders on the `# good-reply:` and `# bad-reply:` replies in its `case.yaml` header: every regex must pass the good reply and at least one must fail the bad one (`--require` makes a missing pair an error). `--probe CASE --reply -` tries one reply from stdin, which is what `grader-red-team` uses ([#763](https://github.com/dfadler/agent-config/issues/763), [#859](https://github.com/dfadler/agent-config/issues/859)). |
| [`scripts/ts/save-baseline.ts`](scripts/ts/save-baseline.ts) | Free, run by hand after a finished run. Writes a compact score of record (mean with and without, delta, all-runs-pass share, per-case scores) to `docs/eval-baselines/<plugin>.json` for you to commit; refuses a partial, errored or implausible run and will not overwrite without `--force` ([#738](https://github.com/dfadler/agent-config/issues/738)). |
| [`scripts/ts/lint-repo.ts`](scripts/ts/lint-repo.ts) | Free. Runs the lint over every plugin in a repo that has an `evals/` directory and exits 1 on any error; the CI entrypoint behind `pnpm run lint-plugin-evals` ([#488](https://github.com/dfadler/agent-config/issues/488)). |
| [`scripts/ts/diagnose/`](scripts/ts/diagnose/diagnose.ts) | Free per-case verdict from an `aggregate-result.json` (delta, variance, run errors, split judge votes). |
| [`agents/`](agents/) | `case-reviewer` (runs the lint, then judges wording and boundary coverage), `blind-case-writer` (drafts cases, or just should-fire and near-miss prompts, from the committed skill text alone, returned as text so the human can diff them against the author's cases; [#861](https://github.com/dfadler/agent-config/issues/861)) and `grader-red-team` (writes plausible wrong replies and shows which free graders would wrongly pass them; [#859](https://github.com/dfadler/agent-config/issues/859)). None edits a case or runs evals. `blind-case-writer` has no `Bash` and is strictly read-only; `case-reviewer` uses `Bash` only for the lint and read-only inspection, and `grader-red-team` only for the `scripts/ts/check-replies.ts --probe` command. The score diagnoser was demoted to the `diagnose-scores` skill: the script's output is short, so isolation saved no context ([#465](https://github.com/dfadler/agent-config/issues/465)). |
| [`docs/`](docs/) | [Grants file format](docs/grants-format.md), [adding a lint rule](docs/lint-rules.md), [run settings](docs/run-settings.md). |
| `evals/`, `tests/lint-fixtures/` | The plugin's own model-behavior cases and the lint's free fixtures. |

## Workflow and quick start

`author-cases` (or `claude plugin eval init --bare <name>`), then the lint (the hook does this
on every edit), then `case-reviewer`, then `run-evals`, then `diagnose-scores`.

```bash
node plugins/eval-authoring/scripts/ts/lint/cli.ts plugins/<name>          # free
node plugins/eval-authoring/scripts/ts/run-evals/run-evals.ts --tier quick --dry-run plugins/<name>
node plugins/eval-authoring/scripts/ts/diagnose/diagnose.ts <results-dir>/aggregate-result.json
```

Every script takes `--help` (flags, output, exit codes) except `check-replies.ts`, whose usage is
in its header comment. CI runs the free lint on every
PR (`pnpm run lint-plugin-evals`). Paid runs are a separate, non-gating workflow
(`.github/workflows/plugin-evals.yml`: manual only, never on `pull_request`; the weekly run is a
local scheduled task);
design in [plugin-eval-ci.md](../../docs/plugin-eval-ci.md).

Stable-signal checklist: explicit PASS and FAIL conditions in `llm` criteria, free graders
first, repeated runs agree; split judge votes in `report.html` mean an unstable rubric.

A case cannot grant itself `Bash`, `Write`, `Edit`, `WebFetch` or `WebSearch`; the operator
passes `--allow-tools`, which applies to the whole run. Record each case's grant in
`evals/grants.yaml` (see the [format](docs/grants-format.md)); the wrapper then makes one CLI
invocation per case, each under only its own grants, so a narrow case never inherits a
broader grant.

Cost: a run is cases x runs x arms agent runs plus three judge calls per `llm` or `baseline`
grader per run. `quick` runs only cases tagged `quick` (free graders), once, plugin arm only;
`standard` is 3 runs and `thorough` 5, both with the CLI's default arms (they skip
`trigger-boundary` cases). `--trigger-boundary` runs the should-not-fire suite instead: each
negative once with its `pair:` twin, plugin arm only, reported as a fire count with a Wilson
bound rather than a delta.
`quick`, `standard` and `thorough` pass `--threshold 1` (every grader must pass, so one miss fails a case; `--trigger-boundary` passes 0) and a
tier-specific cost ceiling (`quick` scales with the number of cases); see [run-evals](skills/run-evals/SKILL.md#what-the-tier-values-mean).

## Requirements

- Claude Code, git and sandbox requirements: see the
  [plugin-evals docs](https://code.claude.com/docs/en/plugin-evals).
- A current Node (see `.nvmrc`): the TypeScript scripts run directly with `node`.

## What it cannot do

- `claude plugin eval` needs a login its child processes can use. An agent session runs
  evals when you ask it to; with no request it asks you in chat for a go-ahead and waits,
  so an unattended session stalls on that question. When the children print `Not logged in`
  (a host or gateway can hide your login from them), the `run-evals` skill retries with
  the variables in `EVAL_CHILD_ENV_UNSET` unset, then through the Terminal panel, before it
  hands you the command.
- Neither the lint nor `case-reviewer` can prove a case is useful: whether it can fail and
  shows a delta needs a paid run.
- A plugin cannot ship rules, so guidance lives in the lint's messages and the skills.
- Declared plugin `dependencies` are not resolved inside an eval run (EVAL018,
  [#450](https://github.com/dfadler/agent-config/issues/450)).

## Verified and unverified

Verified without the model: the lint rules and their fixtures, the hook's scope and
report-only behavior, the wrapper's command building (tested with a fake spawner), the
diagnosis verdicts (tested on fixtures shaped from [#450](https://github.com/dfadler/agent-config/issues/450)).

Not confirmed against a logged-in run:

- That `--output-dir X` writes `aggregate-result.json` into `X` rather than a subdirectory
  (the wrapper reads both), that a result's `costUsd` is present when a run is partial or
  errored, and what `--json` does (it made the CLI exit 1 in
  [#536](https://github.com/dfadler/agent-config/issues/536); the wrapper no longer passes it).
- Whether the CLI's "cannot pass with the granted tools" warning changes anything at run
  time. `--max-cost-usd 0` probes on 2.1.300 saw it at preflight, before any run, for every
  `min >= 1` `tool_used` grader on an ungranted tool (#811), so EVAL005 now covers only
  `max: 0`; the lint keeps EVAL004 in full.
- The `aggregate-result.json` shape the diagnosis reads. The `judge votes:` line and the
  structured `judgeVotes` array were confirmed on a real result, but only with unanimous
  votes; a real split vote has not been seen.
