# Lens output format

Every lens result, inline or dispatched, uses this format. It is the only copy of the format; other files link here.

```
Documented positions from second-hand sources; not the person's own review.
Lens: <slug> (<person>) | evidence class: <primary|primary-digest|inspiration> | target: <path or description>
Detected: <one line from detect.md> | diff only: <n questions skipped, plans only>
1. [objection|concern|note] <path>:<line> - <one-sentence finding>   [overlaps: <owner>]
   Question: Q<n> <short>
   Principles: <ID>(<mark>), <ID>(<mark>)          adaptation: <only for K marks>
   Smaller change: <one sentence>
   How verified: <quoted lines; "read only">
Passed (documented position: <ID>): <what a reader might expect flagged and why it passes>
Dropped: <n> covered by <lint rule / repo convention file>
Where others disagree: <DMnn: <lens> (<ID>) - <stance>> | none documented
Lens result: objections raised | concerns raised | nothing raised | out of lens
Sources (one per id, once): <ID> <URL> [n=<count>]
Omitted: <n> lower-severity findings   (only when the 40-line cap bites)
Counts: findings <n>, dropped <n>, passed <n>, omitted <n>
```

## Fields

- First line: print it verbatim, as the first line of every response.
- `Lens:` header: the evidence class comes from the lens file's `Evidence class:` line. For `inspiration` the class prints here, above the first finding, and nowhere else.
- `Detected:` line: copy it from the `detect.md` step. Print `| diff only: <n> questions skipped` for a plan target, where `<n>` counts the questions with no `On a plan:` condition. Leave the segment out for a diff target.
- Finding: one numbered block per finding, in severity order, objections first. A finding needs a file and line from the target, or a quoted phrase for a plan, and at least one id from the lens's own ids file.
- `overlaps: <owner>`: add it when the finding falls under an owner in the ownership table of the lens file's `## Defers to` section (for example `done-means-proved`, `vitest:test-quality-reviewer`, `react-ts-review:react-state`). Keep the finding.
- `Principles:` marks print in parentheses after the id, separated by commas when an id has two (`C,D`). An id with no mark prints bare.
- `How verified:` quote the lines that show the defect, or write `read only` when the finding rests on a plan phrase.
- `Smaller change:` name the smaller edit. A lens never recommends a library, style or process the repo lacks, or a library whose `Detected:` value is `unknown`.
- `Passed`: print one line only when a reader would expect an objection and a `## Lets pass` entry applies.
- `Dropped`: print it only when a lint rule named explicitly in the config, or a repo convention file, settles a finding. Name the rule or file.
- `Where others disagree`: look the finding's axis up in `disagreements.md`. Print the other lens and its id from that block, or `none documented`.
- `Sources`: one entry per cited id, on one line separated by `; `, with the URL and the `n` value from the lens's ids file. Leave the line out when no id is cited.

## Severity

- `objection`: a core principle is violated, the evidence is at a file and line, and no mark caps it.
- `concern`: the principle applies and the evidence is partial, or a mark caps the finding at `concern`.
- `note`: a documented position worth reading that the repo may reasonably set aside.

Caps, applied in this order:

1. A finding supported by a `C`, `D`, `K` or `P` id is capped at `note`. A `K` finding also prints `adaptation: <kernel or era rule> applied to <surface>` on the `Principles:` line.
2. A finding supported by a `T`, `S` or `I` id is capped at `concern`.
3. A finding that cites several ids takes the cap of a marked id only when that id is the only support for the question's `Objects when:`. An unmarked id that supports the objection alone leaves the finding uncapped.
4. Every finding from an `inspiration` lens (`wall`, `thompson`) is capped at `concern`.

A `K` or `P` id never prints as "<Person> says".

## Result

- Print `objections raised` when any finding is an `objection`, else `concerns raised` when any is a `concern`.
- Print `nothing raised` when no finding exists or every finding is a `note`. List the notes above it.
- Print `out of lens` when none of the lens's questions apply, or the target holds only content the lens's `## Defers to` or `Focus:` places outside its material. Print `out of lens: no documented position on this surface`, list no finding, and cite no `K` or `P` id.
- Write documented positions in the passive or as the principle's content. A result never names the person as the actor and never contains "would object", "would pass", "would flag" or "approved".
- A result is a judgment, never an approval and never a done claim. When posting a finding, map the severities to `github-pr:pr-review-rubric` by reference to that skill.

## Size

- A dispatched lens returns at most 40 lines. When the cap bites, drop the lowest-severity findings first (notes before concerns, later findings before earlier ones) and print the `Omitted:` line.
- The finish line is the `Counts:` line. A response without it is incomplete.
