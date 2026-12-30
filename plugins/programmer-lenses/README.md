# programmer-lenses plugin for Claude Code

Thirteen lenses that review a change, plan or design against one programmer's
documented positions. Each finding cites principle ids and the source URL behind them.
A lens states a documented judgment; it does not impersonate the person, and every
response starts with the line `Documented positions from second-hand sources; not the person's own review.` Lenses are read-only and never approve a change.

## Pieces

| Piece | Use |
|-------|-----|
| `programmer-lenses:lens` | Router skill: run one lens, a pair, or a panel; report where lenses disagree |
| `lens-reviewer` agent | Runs one lens in isolation for panels of 3 or more and patches over 400 lines; tools `Read`, `Grep`, `Glob`; preloads `lens` via `skills:` |

## Lenses

Every lens supports review mode; discuss mode ships for `wall` only. `class` is
the evidence class: `primary` (read from the person's own words), `primary-digest`
(summaries, notes or auto-captions), `inspiration` (principles to borrow, findings
capped at `concern`).

| Lens | Person | Focus | Class | Shipped |
|------|--------|-------|-------|---------|
| `torvalds` | Linus Torvalds | A maintainer receiving the change: exported surfaces, one change per commit, root cause | primary-digest | pending eval gate |
| `thompson` | Ken Thompson | Smallness and the cost of each concept | inspiration | pending eval gate |
| `martin` | Robert C. Martin | Dependency direction and boundaries | primary-digest | pending eval gate |
| `crockford` | Douglas Crockford | Trust boundaries and number traps | primary | pending eval gate |
| `zakas` | Nicholas C. Zakas | Stable interfaces as permanent contracts, lint over review | primary | pending eval gate |
| `pocock` | Matt Pocock | Casting versus parsing at the boundary | primary | pending eval gate |
| `fowler` | Martin Fowler | The economics of change | primary | pending eval gate |
| `beck` | Kent Beck | One hat at a time, honest "depends on" | primary | pending eval gate |
| `tan` | Lauren Tan | Verification and subtraction | primary-digest | pending eval gate |
| `lonsdorf` | Brian Lonsdorf | Purity, hidden state, serial awaits | primary | pending eval gate |
| `wall` | Larry Wall | The pain behind a change, sensible defaults | inspiration | pending eval gate |
| `osmani` | Addy Osmani | Agent-written diffs: scope, gates, risk tier | primary | pending eval gate |
| `dodds` | Kent C. Dodds | Test confidence per cost | primary-digest | pending eval gate |

A lens that fails the eval gate (recall, distinguishability or redundancy) becomes a
reading-list row here marked `not shipped: <reason>`, and the router skips it.

## Invocation

- Name a lens with a view, lens, panel, flag or objection word: "the Torvalds view",
  "what would Beck flag here", "Fowler and Dodds on this".
- Slash form: `/programmer-lenses:lens <name...> [target]`.
- Panel: say "panel review" or "lenses"; the router detects tags in the diff, picks up
  to 4 lenses with distinct first questions, and includes both sides of the most
  relevant documented disagreement.
- A plain "review this" or a surname without such a word does not load the skill.
- Discussion (experimental, Wall only): "discuss with the wall lens: <design question>"
  with no diff or plan text returns up to five labelled documented positions and questions
  for the team, read from `lens-wall.ids.md` and `general-wall.md` by lookup. It is explicit
  only, never chosen automatically, and a diff still goes to review. See
  `skills/lens/references/discuss.md`.

A single lens on a plan, or on a patch of 400 lines or fewer with at most 2 lenses,
runs in the main thread. Larger work dispatches one `lens-reviewer` per lens.

## What the plugin defers to

Lenses do not restate rules owned elsewhere: `done-means-proved` for done claims,
`vitest:test-quality-reviewer` for test quality, `react-ts-review:react-state` for React
state, `github-pr:pr-review-rubric` for severity labels, and
`typescript-gotchas:typescript-conventions` for type assertions. The repo's conventions
and the user's `CLAUDE.md` outrank any lens.

## Lineage

Each lens is built from a private research corpus of the person's published material,
reduced to a short question set, a table of principle ids with source URLs, and
marks for contested (`C`), dated (`D`), soft (`S`), inspiration (`I`), out-of-domain
kernel (`K`), project-document (`P`) and thin-evidence (`T`) positions. The ids are
validated in CI against a committed `ids.lock` (id, title hash, first URL); the corpus
text is not published.

## Adding a lens

1. Write `references/lens-<slug>.md` (header, Q1..Q6, Lets pass, Contested and
   era-bound, Defers to, Disagreements; at most 100 lines and 5,500 characters) and
   `references/lens-<slug>.ids.md` (at most 40 rows and 9,000 characters).
2. Use only that person's ids; foreign ids appear only in `references/disagreements.md`.
3. Add the person to the table above, the slug to the description in `SKILL.md`, and the
   slug to the global order in `references/selection.md`.
4. Run `check-lens-refs.ts <slug>` and add eval cases for recall and distinguishability.
   A skill outside the lenses that cites ids (such as `react-ts-review:react-state`) is
   checked with `check-lens-refs.ts --ids-in <SKILL.md>`.
5. Screen saved replies for free with `lens-screen.ts [--trace] [--target FILE] <reply>...`
   (`--trace` reads a kept run's `out/trace.jsonl`): impersonation, quotes not found in the
   lens files or the target, length, finding overlap between lenses, and, for discussion
   replies, labels, caps and whether the Counts line matches the positions printed.
