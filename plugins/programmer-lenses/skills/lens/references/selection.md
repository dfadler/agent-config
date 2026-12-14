# Choose lenses

The main thread follows this file when the user names no lens but asks for a "panel" or "lenses". Lens names the user gave win, and nothing is added to them (see Choose). The caller runs every command; the lens agent runs none.

## Classify the target

Run each line detector on added lines only: `grep '^+' <scratchpad>/lens-diff.patch | grep -v '^+++'`. Path detectors use `lens-stat.txt`. A target with no diff gets the tag `plan`, plus `perf-claim` when its text matches, and no diff-based tag. Every threshold here is a number.

| Tag | Detected by |
|---|---|
| `exported-surface` | An added or removed line in an `index.ts` that contains `export` (`grep -nE '^(\+\+\+ \|[+-].*export)' lens-diff.patch`, keeping the lines that follow a `+++ b/<path>/index.ts` header); a `package.json` `exports`, `main` or `types` line; or an `export` line whose symbol is a component props type or a hook signature. |
| `tests` | Any changed path matching `*.test.*`, `*.spec.*` or `__tests__/`. |
| `react-state` | Added lines (not whole files) contain `useState`, `useReducer`, `useEffect`, `useMemo`, `useCallback` or `React.memo`. |
| `types-boundary` | Added lines match `:\s*any\b`, `\bas\s+(any\|unknown\|[A-Z]\w+)` (excluding lines that start with `import` or `export`, and lines inside `//` comments), `@ts-ignore`, `@ts-expect-error`, `JSON.parse`, `\.json\(\)` or `dangerouslySetInnerHTML`. |
| `structure-only` | Moved or renamed lines are at least 80 percent of changed lines: rename entries from `git diff -M --numstat` with 0 added and 0 deleted, or similarity of at least 90 percent, summed against the total of changed lines. For a PR number, read the `similarity index` lines of `lens-diff.patch` instead. |
| `large` | More than 15 changed files, or more than 400 added plus deleted lines (`git diff --shortstat`). |
| `new-dependency` | `package.json` gains a dependency line, or `pnpm-lock.yaml` adds a package. |
| `error-handling` | Added lines contain `catch`, `throw` or `new Error`. |
| `plan` | No diff exists; the target is a plan or design question. |
| `perf-claim` | The PR or plan text matches `[0-9]+(\.[0-9]+)?\s*(%\|x\|ms\|kb\|KB)` or `faster\|slower\|smaller`. |

A target can carry several tags. In the table, `\|` stands for a literal `|` in the pattern.

## Tags to candidate lenses

Each list holds lenses whose Q1 has distinct owners. Never pick two lenses whose Q1 has the same owner in the ownership table of the lens files' `## Defers to` sections.

| Tag | Candidate lenses |
|---|---|
| `exported-surface` | torvalds, fowler, zakas |
| `tests` | dodds, beck, osmani |
| `react-state` | dodds, tan, pocock, lonsdorf |
| `types-boundary` | pocock, crockford, zakas |
| `structure-only` | fowler, beck, martin |
| `large` | osmani, torvalds, beck |
| `new-dependency` | thompson, osmani, crockford, zakas |
| `error-handling` | zakas, wall, crockford |
| `plan` | thompson, osmani, fowler, wall, pocock |
| `perf-claim` | tan, crockford, torvalds |

## Tags to disagreement entries

| Tag | Entries |
|---|---|
| `structure-only` | DM01, DM09 |
| `exported-surface` | DM04 |
| `tests` | DM02, DM05 |
| `react-state` | DM11, DM12 |
| `plan` | DM03, DM08 |
| `large` | DM10 |
| `error-handling` | DM06 |
| `perf-claim` | DM11, DM13 |
| `types-boundary` | DM13 |

## Choose

Global order, used for every tie: torvalds, thompson, martin, crockford, zakas, pocock, fowler, beck, tan, lonsdorf, wall, osmani, dodds.

1. Ensure lenses the user named are the panel. Print at most one suggestion line for a lens not named. Skip a lens the plugin README marks `not shipped` and print `lens <slug>: not shipped (<reason>)`. A request names at most 4 lenses; run the first 4 in the order given and print `not run: <slugs> (cap 4)` for the rest.
2. With no lens named, score each candidate lens: the score is the number of detected tags whose candidate list contains it.
3. Sort by score, highest first, ties by the global order. Take the top 3. Skip lenses marked `not shipped`.
4. Pick the disagreement entry: count, for each entry, the detected tags that list it in the tag table above. Take the entry with the highest count. Among tied entries, take the one whose `sides:` line holds the most of the 3 picks as they stand before step 5 (a lens named on both sides counts once); ties still tied go to the lowest DM number. Read its block header (`grep -n -A 5 "^## DM<nn>" disagreements.md`).
5. Skip the entry when its `max-severity:` line reads `note | note`. Otherwise, when the 3 picks include no lens from one side of the entry's `sides:` line, replace the third pick with the highest-scoring shipped lens of that side (ties by the global order). When the picks include no lens from either side, replace the third pick with the best lens of side A and add the best lens of side B, which makes 4 and is the cap. A lens named on both sides counts for both.
6. No tag matches: ask the user which lens to run and run nothing.
7. When no lens was named, print the selection before any lens output, in this form: `tags: <tags>; <DM entry> sides: <lens> vs <lens>; picks: <slugs>`. Print `no disagreement entry` when none applies.

The panel never exceeds 4 lenses. Three or more lenses always dispatch (see `orchestrate.md`, section Prepare).

## Not selected

- A request with no lens name and no "panel" or "lenses" wording does not load the `lens` skill.
- A surname with no view, lens, panel, flag or objection word beside it does not load the skill.
- An unknown lens name lists the 13 lenses by slug and runs nothing.
