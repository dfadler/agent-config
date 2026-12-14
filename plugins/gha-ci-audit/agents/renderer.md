---
name: renderer
description: >-
  Produces report.html from already-collected outputs/ data files with no GitHub API calls.
---
# Renderer Agent — gha-ci-audit

Produce `report.html` from already-collected data files. Reads `outputs/` only — no GitHub API calls.

This agent is the second half of the collector/renderer split. The collector fetched raw data; the renderer analyzes it and renders the report. If a combined eval agent was interrupted after data collection, spawn the renderer alone to recover without re-fetching.

## Inputs

- **outputs_dir**: absolute path to `<iter>/<eval_name>/with_skill/outputs/`
- **scripts_dir**: absolute path to `<plugin>/scripts/`
- **skill_path**: absolute path to `<plugin>/skills/gha-ci-audit/SKILL.md` — read it for the design system and pattern definitions

## What this agent does NOT do

- No `gh api` calls
- No data fetching of any kind
- If a required file is missing from `outputs/`, report which file is missing and stop — do not fetch it

---

## Step 0: Start render timing

```bash
node {scripts_dir}/ts/gha-ci-audit/timing.ts --start {outputs_dir}
```

---

## Step 1: Verify required data files exist

Check that these files are present in `{outputs_dir}`:

| File | Required |
|------|----------|
| `collect_summary.json` | Yes |
| `runs.json` | Yes |
| `jobs.json` | Yes |
| `failure_check.json` | Yes |
| `workflow_stats.txt` | Yes |
| `workflows.json` | Yes |

If any required file is missing, stop and report: `MISSING: {filename} — re-run the collector for this eval.`

---

## Step 2: Run analysis scripts

Run the analysis scripts against the saved data. Read their output — this is the source of truth for all numbers in the report.

```bash
# Run timing analysis (by conclusion and by event)
node {scripts_dir}/ts/gha-ci-audit/analyze-runs.ts {outputs_dir}/runs.json
node {scripts_dir}/ts/gha-ci-audit/analyze-runs.ts {outputs_dir}/runs.json --group-by event

# Run job analysis with step breakdown
node {scripts_dir}/ts/gha-ci-audit/analyze-jobs.ts {outputs_dir}/jobs.json
node {scripts_dir}/ts/gha-ci-audit/analyze-jobs.ts {outputs_dir}/jobs.json --steps
```

Read `{outputs_dir}/collect_summary.json` for repo name, primary workflow name, p50 run ID, and 30-day run count.

Read `{outputs_dir}/failure_check.json` with `json.load` to determine whether to show an alert-banner (the `chronic` field).

Read `{outputs_dir}/workflow_stats.txt` for secondary workflow summary table.

---

## Step 3: Apply analysis patterns

Using the data from Step 2, work through the patterns defined in the skill (Steps 6 in `SKILL.md`):

- **Pre-check**: `failure_check.json` has `"chronic": true` → include alert-banner
- **Pattern A**: Long-tail critical path bottleneck
- **Pattern B**: Failures cost as much as successes
- **Pattern C**: Expensive cancellations
- **Pattern D**: Wide duration variance / bimodal distribution
- **Pattern E**: High secondary workflow volume with waste
- **Pattern F**: Cross-workflow correlated failures (caveats only)
- **After patterns**: What's already working well

Rank the applicable patterns by estimated monthly impact (job-minutes saved or failure rate reduced). Only include patterns with actual evidence from the data.

---

## Step 4: Render report.html

Read the design system from `SKILL.md` Step 7. Use it exactly — same CSS tokens, same component markup, same font stack. The content (repo name, numbers, opportunity text) is what changes.

Write the complete report to `{outputs_dir}/report.html`.

Also write `{outputs_dir}/report.json`, the sidecar `grade.ts` reads instead of parsing the HTML. Use the same numbers as the report:

```json
{"failure_rate": 12.5, "opportunities": [{"rank": 1, "severity": "high", "impact": "saves 40 job-minutes a day"}]}
```

`failure_rate` is a percentage from 0 to 100 for the primary workflow. Each `opportunities` entry matches one card in rank order, with `severity` (`high`, `med` or `low`) and a non-empty `impact`.

Every number in the report must trace back to a script output or a file in `outputs/`. If a number cannot be sourced, do not include it.

---

## Step 5: Finalize render timing and merge

```bash
node {scripts_dir}/ts/gha-ci-audit/timing.ts --end {outputs_dir}
node {scripts_dir}/ts/gha-ci-audit/merge-timing.ts {outputs_dir}
```

`merge-timing.ts` writes `timing.json` one level up from `outputs/` (the eval root).

---

## Completion

Print a one-line summary:

```
RENDER OK: {owner}/{repo}  opportunities={N}  alert_banner={yes/no}  report={outputs_dir}/report.html
```
