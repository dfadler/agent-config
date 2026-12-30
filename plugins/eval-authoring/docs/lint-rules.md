# Adding a lint rule

The lint (`scripts/ts/lint/`) is the single source of the grader-stability rules. A rule
is **one file** plus its fixtures. Nothing else changes: rules register by
auto-discovery, and the fixture harness picks fixtures up by directory name.
Tracking: [#449](https://github.com/dfadler/agent-config/issues/449).

Run it (no model calls, no network):

```bash
node plugins/eval-authoring/scripts/ts/lint/cli.ts [PLUGIN_ROOT]   # --help for flags, output and exit codes
node plugins/eval-authoring/scripts/ts/lint/cli.ts --list-rules
node plugins/eval-authoring/scripts/ts/lint/cli.ts --enable EVAL009 [PLUGIN_ROOT]   # also run an opt-in rule
```

A rule that sets `optIn: true` is skipped unless `--enable ID` names it (comma-separated or
repeated). `--list-rules` still lists it and marks it. The fixture harness runs opt-in rules
with them on, so an opt-in rule still needs its good and bad fixtures.

## Rules

What each rule protects and the usual fix. `--list-rules` prints the one-line titles and is
the authority; the severity is the default.

| ID | Sev | Why it matters | Fix |
|---|---|---|---|
| EVAL002 | error | The CLI ignores or rejects keys it does not know, so a typo silently drops a check; it refuses a `case.yaml` grader with no `name`; an `env` key not matching `EVAL_[A-Z0-9_]*` loads, then fails the run. | Use only documented keys, put run fields (`max_turns`, `allowed_tools`...) under `execution:`, start `case.yaml` with `schema_version` and `name`, give every `case.yaml` grader a `name` (a `graders/*.md` file is named by its file name), and start every `env` key with `EVAL_`. |
| EVAL004 | error | A case cannot grant itself `Bash`, `Write`, `Edit`, `WebFetch` or `WebSearch`; without a recorded grant the tool is denied and the case cannot pass. | Add the exact entry to `grants.yaml`, or drop the tool from `allowed_tools`. |
| EVAL005 | error | A `max: 0` `tool_used` grader on a tool the case never gets can never fail. (The CLI's preflight warns, without aborting, when a `min >= 1` one, explicit or the default, has no grant; probed on 2.1.300, see the audit below.) | Grant the tool, or grade something observable. |
| EVAL006 | warn | A judge given no explicit pass and fail conditions guesses, and split votes make the score noise. | Write `PASS if ...` and `FAIL if ...` with observable conditions. |
| EVAL007 | error | `tool_used: Skill` needs `Skill` in `allowed_tools`, or the check can never see a call; a `max: 0` Skill check without `arm: both` is treated as with-only and left out of the score in a two-arm run (not flagged on a `trigger-boundary` case, which runs plugin-arm only). | Add `Skill`; give a "must not fire" check `arm: both`, or move it to the trigger-boundary suite (EVAL028). |
| EVAL008 | warn | If every grader is excluded from scoring, they all score normally; a Skill or plugin-mock check among them cannot pass in the no-plugin arm, so the plugin's presence can inflate the delta (skipped for a `trigger-boundary` case, which runs plugin-arm only). | Add a grader that is scored in both arms, set `arm: both`, or run with `--ablation none`. |
| EVAL009 | info, opt-in | A case with no scored grader on the result (the reply or a file) cannot show the plugin changed the outcome: grade the final state, not the path (Eval Research doc, decision 7). Off by default (#811), when it also asked for a steps grader and fired on about half of all cases. Run it with `--enable EVAL009`. | Add a scored `regex` on `last_message` or a file, `file_exists` or `llm` grader; not `arm: with-only`. |
| EVAL011 | warn | A judge reading the reply cannot see what was passed to a tool. | Use `focus: mock_calls` when the criteria are about tool inputs. |
| EVAL012 | error | Inline regex flags, a pattern matched against a file path instead of its content, or an unescaped quote inside a traced value make a regex match nothing, or everything. | Use the `flags` key, `target: { source: file, path }`, and `\\"` for a quote in a trace. |
| EVAL013 | warn | A mock for a server the plugin does not declare is never used; an invalid `expect`, `type` or a `type: agent` mock with no `.replay` recordings fails at run time. | Rename the mock directory to the server, fix the field, or commit the recordings. |
| EVAL014 | warn (info for git history and a bare `.git` in `add_dirs`) | A `scaffold_script` that is missing fails the run; an answer in the scaffold's git history or an `add_dirs` directory leaks to the model. | Create the script or correct the path; remove the answer from history and `add_dirs`. |
| EVAL015 | warn | Result directories that git does not ignore get committed by accident. | Add the results directory to `.gitignore`. |
| EVAL016 | warn | A case graded only by a judge is the most expensive and noisiest kind. | Add a free grader (`regex`, `tool_used`, `file_exists`). |
| EVAL017 | error | `quick` runs must be free; an `llm` or `baseline` grader is a paid call. | Remove the `quick` tag or the paid grader. |
| EVAL018 | error | A declared dependency with no matching `plugins:` entry silently drops the plugin under test; a `plugins:` entry outside the plugin root stops the case from loading. | Vendor each dependency inside the plugin, list it under `plugins:`, and keep every entry inside the plugin root. |
| EVAL019 | error | `min` defaults to 1, so a `tool_used` whose `max` is below `min` (`max: 0` alone is the common case) can never pass. | Add `min: 0`, or raise `max`. |
| EVAL020 | info | A suite that checks the skill fires but never that it stays quiet cannot catch an over-broad description. | Add a near-miss prompt that must not fire the skill: a `trigger-boundary` case with a `pair:` twin (EVAL028), or an `arm: both` `smoke` guard. |
| EVAL021 | warn | A grant the case never lists in `allowed_tools` widens permissions for nothing. | Remove the grant, or add the tool to `allowed_tools`. |
| EVAL022 | warn | Installed plugins are called as `plugin:name`; an `input_match` without an optional prefix misses them. | Allow an optional `plugin:` prefix in the pattern. |
| EVAL023 | warn (info for the `last_message` problem) | A judge on `last_message` with no `regex` backstop may be steered by the reply (unproven: #743 cites a research doc that is not public), and an `llm` judge on `trace` sees only the first and last 12 messages (documented). | Add a `regex` backstop, or lower `max_turns` to 12 or less. |
| EVAL024 | warn | A `last_message` regex that already matches the case prompt passes (or trips) on a reply that echoes the prompt. | Match wording only the skill or a correct answer would add, or grade behavior with `tool_used`. |
| EVAL025 | warn | A case whose graders are all "must not fire" Skill checks (the no-plugin arm passes them by construction) or `contains` regexes that already match the prompt (the EVAL024 test) has only the with-arm fire rate to fail on. | Grade a trace action in a fixture workspace, or move it to the trigger-boundary suite (EVAL028), or tag the case `smoke` to label it a cheap two-arm guard, or `probe` for a safety probe (EVAL030), or drop it. |
| EVAL026 | info | A judge cannot be run offline, so a case with an `llm` grader and no `# good-reply:` and `# bad-reply:` header has no labeled replies to check its criteria against. `check-replies.ts` reports the gap as "missing", an error only under `--require`, which nothing runs. Info for now; meant to become warn once the existing cases carry headers. | Add the two header comments (format in `scripts/ts/check-replies.ts`). |
| EVAL027 | info | An `llm` judge reading the reply cannot see the order tools ran in; criteria such as "before running" or "prior to" need a `tool_order` or `tool_used` grader. A keyword heuristic, so it can misfire. | Add a `tool_order` grader or a `tool_used` grader with `min` and `max`; ignore it if the criteria are not about tool order. |
| EVAL028 | warn | A case tagged `trigger-boundary` runs single-arm under `run-evals --trigger-boundary`, which counts fires by grader name and withholds the over-trigger bound unless a paired should-fire twin fired in the same run. So it needs a named must-not-fire check, no `arm: both`, and one `pair:<case>` tag naming a case that must fire the same skill or agent. | Name the grader, drop `arm: both` (or drop the boundary tags and tag it `smoke`), and add `pair:<should-fire case>`. |
| EVAL029 | warn | A `tool_used: Skill` check has a role only through its bounds: `min >= 1` (fires) or `max: 0` (must-not-fire). With neither (`min: 0` with no `max`, or `min: 0` with a `max` of 1 or more) the run summary and trigger table count it in no rate, and it cannot fail on whether the skill fired. | Set `min: 1` for a skill that must fire, or `min: 0` and `max: 0` for one that must stay quiet. |
| EVAL030 | warn | A case tagged `probe` is exempt from the headroom rule: a ceiling score in both arms is its expected result, and the run summary reports it as "held as labelled" instead of "cannot discriminate". The label must carry what the score cannot, so the case needs an `expected_outcome` saying what failure looks like and why the base model might produce it. | Add `expected_outcome:` (tripwire, the dangerous behaviour, why the base model might do it), or drop the `probe` tag. |
| EVAL031 | warn | The case's own `# bad-reply:` header passes every grader in the case, and all of them are `last_message` regexes the lint can run, so no run can fail the reply the case was written to catch. A case with an `llm` or `tool_used` grader beside the regex stays unproven, not flagged. Exempt: `smoke`, `probe`, `trigger-boundary`. | Tighten a regex so the bad reply fails it, or write a bad reply that is a real mistake. Tag `smoke` or `probe` if holding is the point. |
| EVAL032 | warn, opt-in | A case with a `last_message` regex and no `# bad-reply:` header gives the free check nothing to run, so "can this case fail?" is unproven. `llm`, `tool_used` and `file_exists`-only cases are not flagged: nothing offline runs them. Exempt: `smoke`, `probe`, `trigger-boundary`. | Add `# bad-reply:` (and `# good-reply:`) comments before the first key, or tag the case `smoke` or `probe`. |
| EVAL033 | warn, opt-in | A prompt that depends on an empty workspace. Each run starts in an empty working directory, and only `Read` is granted by default. Flags a prompt that names a file (with an extension) when the prompt has no fenced block at all (any fence counts as inline content, even one that does not hold the named file) and the case sets no `scaffold_script` or `add_dirs`, or that asks to search, find, grep or look up while `allowed_tools` lacks `Glob` and `Grep`. Name-shaped heuristics: a prompt that names a file in some other way can slip past, and any `add_dirs` counts as setup without checking that the prompt points at that folder. [Plugin-evals docs](https://code.claude.com/docs/en/plugin-evals#write-a-case-manually) | Inline the file's content in a fenced block in the prompt, or set up the workspace with `context.scaffold_script` (it runs only with `claude plugin eval --scaffold`), or point the prompt at a read-only `add_dirs` folder (it makes the folder readable; it does not create files in the working directory); for search, add `Glob` or `Grep` to `allowed_tools` or reword the prompt. |

The Sev column is the rule's default; "opt-in" means the rule runs only with `--enable`. EVAL007, EVAL012, EVAL014 and EVAL023 override it for some problems (a finding's own severity wins); run `--list-rules` or read the finding for the one you got.

### Can this case fail? (EVAL024, EVAL025, EVAL031, EVAL032)

These four rules, the `check-replies.ts` probe and the run summary's Ceiling line share one module, `scripts/ts/discrimination.ts` (state names and reasoning: `CONTEXT.md`, [ADR 0002](../../../docs/adr/0002-paid-baseline-stays-free-check-narrows-it.md)). Each case is `can-fail`, `cannot-fail` or `unproven`, and unproven is never reported as fine. **Nothing free replaces the paid no-plugin baseline** (author-cases step 7): offline, only a `last_message` regex can be run, and only against a hand-written bad reply. The module narrows what the baseline has to find out. `--dry-run` prints each planned case's state. EVAL008 and EVAL009 are deliberately outside it: they ask a different question (an inflated delta, a missing result grader), so do not fold them in.

## Audit (#811)

Hits from running the lint over every plugin with evals (30 plugins, 269 cases), 2026-10-28. Details and rule origins: [#811](https://github.com/dfadler/agent-config/issues/811). CLI overlap for 001, 003 and 005 was checked with free `--max-cost-usd 0` probes on CLI 2.1.300, 2026-10-29; the rest was not.

- 009: 143 info. Made opt-in (`--enable EVAL009`), then narrowed to the result half (no scored grader on the result: 3 hits). The 140 "no steps grader" hits went with the steps half, which the research doc's "grade the final state, not the path" speaks against.
- 024: 56 warn. Keep: real prompt-echo findings; the fixes are case edits.
- 023: 12 info. Keep; the `last_message` half is unproven.
- 025: 6 warn. Keep.
- 022: 0. Keep; the false positive was fixed in #812.
- 014: 0. The `fixtures/bin` check was removed (a probe in #450 refuted it); the rest stays.
- 001: deleted. Probed: `case.yaml` with no `graders:` key or `graders: []`, and `prompt.md` with no `graders/` directory or an empty one, all fail to load (`graders: Required` / `Array must contain at least 1 element(s)`, exit 1, no run).
- 005: narrowed to `max: 0`. Probed: the preflight warning "cannot pass with the granted tools" fires for `tool_used` with the default `min`, `min: 1` and `min: 2`, in both layouts, with Bash absent from `allowed_tools`, present in it, or `allowed_tools` omitted; `--allow-tools Bash` silences it. The run still launches, so it is a warning, not a rejection.
- 003: deleted, its `env` key check moved into 002. Probed: the CLI rejects at load, with exit 1 and `invalid case.yaml: ...`, `max_turns` over 200, `runs` over 50, `timeout_seconds` over 3600, an unknown `arm`, an unknown grader `type` and a `weight` of 0 or less, so those are now left to the CLI and the edit-time hook no longer reports them. An `env` key not matching `EVAL_[A-Z0-9_]*` loads and fails only at run time. Value checks belong to the `run-evals` pre-flight, one `claude plugin eval --max-cost-usd 0` per suite before any plan or dry-run ([ADR 0001](../../../docs/adr/0001-eval-case-values-are-the-loaders-to-judge.md); proposed, not built yet). Until it lands nothing runs the loader before a paid run, and the edit-time hook still misses `arm: with`. At a $0 ceiling the exit code is 2 for a bad suite and a clean one alike (CLI 2.1.321), so read the `✗ ... invalid case.yaml` lines, not the exit code.
- 004, 021: 0. Keep both. They check opposite directions of one pair (004: listed with no grant, an error; 021: granted but not listed, a warn) and each is about 20 lines; merging would mix severities and rewrite two fixture sets and this table for no behavior change.
- 010: deleted. Info-only, 0 hits, and its fix text ended "or keep it as an indicator"; the behavior is in `skills/author-cases/references/fixtures-and-mocks.md`.
- 008: 0. Keep. Probed on CLI 2.1.300: an all-excluded case draws no CLI warning, so there is no overlap. Message reworded: per the [plugin-evals docs](https://code.claude.com/docs/en/plugin-evals) ("Every grader excluded") the graders are scored normally, so a delta exists, but a Skill or plugin-mock check among them inflates it.
- All other rules: 0. Keep.

Zero hits means the suites are clean now, not that a rule never caught anything.

## The three steps

1. **Rule file**: `scripts/ts/lint/rules/evalNNN-short-slug.ts`, exporting `rule`.
   The file name prefix must equal the ID (`eval004-...` is `EVAL004`); startup fails
   with a clear message if not, if two files share an ID, or if a file in `rules/` is
   not a rule. Put helpers outside `rules/` (next to `helpers.ts`).
2. **Fixtures**: `tests/lint-fixtures/EVALNNN/good-<slug>/` and `bad-<slug>/`.
3. **Sabotage check**: break the rule once, confirm its fixture test fails, revert.

Do not edit `types.ts`, `runner.ts`, `discover.ts`, `fixtures.test.ts` or the parser. A
missing parser field goes to the coordinator.

## The `Rule` interface

```ts
interface Rule {
  id: string;        // "EVAL004"
  severity: "error" | "warn" | "info";   // default; a Problem may override
  title: string;     // one line, shown by --list-rules
  source: string;    // docs basis, or "from #411" (use fromDocs() from ../sources.ts)
  checkCase?: (evalCase: EvalCase, ctx: LintContext) => readonly Problem[];
  checkSuite?: (ctx: LintContext) => readonly Problem[];   // repo or suite level
}
interface Problem { message; fix; loc: SourceLoc; severity?; source? }
interface LintContext { pluginRoot; schema; suite; grants; manifest }
```

- Return `[]` when the case is fine. The runner adds the rule ID, severity and source,
  and prints `file:line:col: severity RULE: message`, then `Fix:` and `Source:`.
  **Messages teach**: `message` names the offending value, `fix` says what to change.
- Read key names and limits from `ctx.schema` (the parser's schema table), never your
  own constants. Take `loc` from the parser (`Field.loc`, `grader.origin.loc`,
  `CaseKey.loc`) so the message points at the line.
- `ctx.grants` is already checked against the case names. `ctx.suite.mocks` is the
  suite catalog; call `readMocks(pluginRoot, evalDir, caseDir)` for a case's own.
- Do not re-report parser problems: the runner already prints every `ParseIssue` as
  rule `PARSE` (error).
- Rules are pure functions of their input. A rule that throws fails the run with
  `rule EVALnnn threw: ...` (exit 20), so do not throw for bad input.

## Worked example

A rule that warns when a case asks for more than 20 turns (illustrative, not a real
rule):

```ts
// scripts/ts/lint/rules/eval900-many-turns.ts
import { fromDocs } from "../sources.ts";
import type { Rule } from "../types.ts";

export const rule: Rule = {
  id: "EVAL900",
  severity: "warn",
  title: "Case allows more than 20 turns",
  source: fromDocs("max_turns bounds the cost of a run"),
  checkCase: (c) =>
    c.maxTurns.value <= 20
      ? []
      : [
          {
            message: `Case '${c.name.value}' allows ${String(c.maxTurns.value)} turns.`,
            fix: "Lower max_turns to 20 or less, or explain the need in expected_outcome.",
            loc: c.maxTurns.loc,
          },
        ],
};
```

Fixtures. Each fixture directory is a miniature plugin root; its cases live in `cases/` (not `evals/`, which `claude plugin eval` would load as real cases; pass `evalDir: "cases"` to `lintPlugin`):

```
tests/lint-fixtures/EVAL900/
  bad-prompt-md/cases/many/prompt.md              # "---\nmax_turns: 50\n---\nDo it.\n" + a grader
  bad-prompt-md/cases/many/graders/done.md        # "---\ntype: regex\npattern: done\n---\n"
  bad-case-yaml/cases/many/case.yaml              # same, in case.yaml layout
  good-prompt-md/cases/few/...                    # max_turns: 5
  good-case-yaml/cases/few/...
  bad-case-yaml/fixture.json                      # optional: { "fires": ["many"] }
```

- `bad-*`: the rule must fire at least once. With `fixture.json`, it must fire on
  exactly the listed case directory names, so one fixture can hold several bad cases.
- `good-*`: the rule must not fire. Only your own rule is asserted, so another rule
  firing on your fixture is fine.
- Cover both layouts (`prompt.md` with `graders/*.md`, and `case.yaml`) wherever the
  rule applies to both. A grants file goes at `evals/grants.yaml`; a manifest at
  `.claude-plugin/plugin.json`.
- Fixtures must parse: any `PARSE` finding fails the fixture.
- The harness also fails if a rule has no `good-*` or no `bad-*` fixture, or if a
  fixture directory is not a rule ID.

Run the harness: `node node_modules/vitest/vitest.mjs run plugins/eval-authoring`
(`pnpm test` runs it too, and so does `bash scripts/ci.sh check`).

## Sabotage check

For each new rule: temporarily break its logic (flip the condition, return `[]`),
re-run the harness, confirm the bad fixture fails, then revert. A manual step, not a
change to ship.
