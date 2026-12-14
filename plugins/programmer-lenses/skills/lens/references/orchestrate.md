# Orchestrate lenses

The main thread reads this file; a dispatched `lens-reviewer` agent does not. The sections run in order: Resolve, Prepare, Dispatch, Orchestrate.

## Resolve

1. Ensure each lens name in the request maps to one slug from this list, matched case-insensitively on the surname or the full name.

   | Slug | Person |
   |---|---|
   | torvalds | Linus Torvalds |
   | thompson | Ken Thompson |
   | martin | Robert C. Martin |
   | crockford | Douglas Crockford |
   | zakas | Nicholas C. Zakas |
   | pocock | Matt Pocock |
   | fowler | Martin Fowler |
   | beck | Kent Beck |
   | tan | Lauren Tan |
   | lonsdorf | Brian Lonsdorf |
   | wall | Larry Wall |
   | osmani | Addy Osmani |
   | dodds | Kent C. Dodds |

2. A name that is not in the list: print the 13 slugs with their people, run nothing, and ask which to use.
3. Ensure the plugin root is known. The harness prints the skill's base directory when `lens` loads. When it is absent, `Glob **/programmer-lenses/skills/lens/SKILL.md`. Every reference path is `<plugin root>/skills/lens/references/<file>`, written as an absolute path when passed on.
4. Skip a lens the plugin `README.md` marks `not shipped`, and print `lens <slug>: not shipped (<reason>)`.
5. Ensure the lenses are chosen. The user named them, or `selection.md` chooses them after Prepare classifies the target.

## Prepare

The caller runs every git command because the lens agent has no `Bash`. Write all outputs under the scratchpad directory the environment names. When the environment names none, run `mktemp -d /tmp/scratch.XXXXXX` once and use that directory as `<scratchpad>`.

1. Record `git status --short` for the Finish check, then find the base branch: `git symbolic-ref --short refs/remotes/origin/HEAD`. When it fails, use `main`.
2. Patch, by target:
   - Committed work: `git diff <base>...HEAD`.
   - Working tree: `git diff HEAD`, plus new files from `git ls-files -o --exclude-standard`.
   - A PR number: `gh pr diff <n>`.
   - A plan or design question: save the text to `<scratchpad>/lens-input.md` and run no git command.
3. Write the patch to `<scratchpad>/lens-diff.patch`, `git diff --stat` to `<scratchpad>/lens-stat.txt`, and `git log --since=90.days --name-only --pretty=format: -- <changed paths> | sort | uniq -c` to `<scratchpad>/lens-log.txt`.
4. Count patch lines with `wc -l <scratchpad>/lens-diff.patch`.
5. When the user named no lens and asked for a panel, classify the target and choose lenses with `selection.md`. Print the selection line before any lens output.
6. Choose the run mode from numbers:
   - Inline: the target is a plan or design question, or the patch has at most 400 lines, and at most 2 lenses were chosen. The main thread reads `lens-<slug>.md` and `output-format.md` and runs `## Run one lens` from `SKILL.md` itself, so the conversation context stays available.
   - Dispatch: 3 or more lenses, or a patch over 400 lines.

## Dispatch

Send one `lens-reviewer` agent per lens in a single message, at most 4 in parallel. Pass each agent, verbatim:

- the lens slug;
- the absolute path of `lens-<slug>.md` and of `output-format.md`;
- the absolute path of `lens-<slug>.ids.md` and the instruction to search it for `<ID>` with the `Grep` tool and never read it whole;
- the absolute path of `detect.md` and of `disagreements.md`;
- the target path (`lens-diff.patch`, a file list, or `lens-input.md`) and the paths of `lens-stat.txt` and `lens-log.txt`;
- the repo root and the scratchpad path;
- the paths of the convention files: the repo root `CLAUDE.md` or `AGENTS.md`, the nearest package's, and the user-level `~/.claude/CLAUDE.md`;
- the user's stated constraints and earlier decisions from the conversation, copied word for word.

Each agent returns at most 40 lines in the `output-format.md` format and finishes on its `Counts:` line. A failed agent prints `lens <slug>: no result (<reason>)`, and the report continues with the other lenses. A reference the agent cannot find returns `no result: reference not found`.

## Orchestrate

1. Print each lens result in the order the lenses were chosen, unchanged.
2. When every lens result is `nothing raised` or `out of lens`, print the `Lens results:` line of the report block and nothing else.
3. Otherwise print the disagreement report after the per-lens results. The orchestrator lists each side's position and leaves the choice to the user; it averages no findings, ranks no lenses and names no winning side.

```
Agreed by 2 or more lenses:   <finding> - <lenses> - <ids>
Where the lenses disagree:
| DM id | axis | position A (lens, id, mark, max severity) | position B (lens, id, mark, max severity) | what this diff or repo shows | what would settle it here |
Not disputed but single-lens: <count> findings (listed above)
Lens results: <slug: result> ...
```

Rules for the table:

- Print a row only when two lenses produced opposing findings, or one finding carries a `Where others disagree` line. Never print the whole map.
- Take both positions, their marks and max severities from the position lines of the DM block in `disagreements.md`, limited to the lenses that ran.
- `what this diff or repo shows` cites a file and line from a lens result, or reads `no evidence in the target`.
- `what would settle it here` is the block's `Settle here:` line made concrete, using `lens-log.txt`, `lens-stat.txt` or a `grep` count the main thread runs. The lens agents supply no git evidence.
- A table row names both lenses and holds none of the words `recommend`, `winner` or `should therefore`.

## Finish

1. Delete `lens-diff.patch`, `lens-stat.txt`, `lens-log.txt` and `lens-input.md` from the scratchpad. Check with `ls <scratchpad>/lens-*`: it lists nothing.
2. The lens agents change no file. Check with `git status --short`: its output equals the output recorded in Prepare.
