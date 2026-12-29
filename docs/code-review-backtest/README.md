# Code review backtest cases

32 review points from this owner's public repos, for comparing code reviewers
against past CodeRabbit findings. Data: `cases.json`. Results: `trials.md`,
with every judged finding in `judged.json`.

| `kind` | Count | What it measures |
|---|---|---|
| `finding` | 20 | Recall of findings that were later fixed |
| `declined` | 6 | Whether a reviewer repeats a finding that was left as is |
| `clean` | 6 | False alarms on PRs CodeRabbit passed |

## Running a case

Give the reviewer the diff `base...sha` of `dfadler/<repo>` and the tree at `sha`,
with nothing later: no newer commits, no GitHub access. `head` shows where the PR
ended up and is for checking labels only.

## Scoring

- A finding counts toward recall only when `verdict` is `fixed`. Match on file and
  defect, not on wording or exact line.
- `not-fixed` with `validity: invalid` is a false alarm if a reviewer raises it.
  Other `not-fixed` findings are neither a hit nor a miss.
- A reviewer's extra findings, including any on a `clean` case, need a hand check:
  CodeRabbit is not complete ground truth.

## Limits

- `verdict` and `validity` were judged by a model from the later diff of each file,
  and not reviewed by hand.
- `clean` cases use the PR head, which may not be the only commit CodeRabbit saw.
- The sample is weighted toward Major findings, so its rates do not describe all
  reviews.
- PR 1380 was still open when sampled; its `head` may have moved.
