# Discussion mode

A lens run on a bare design question: no diff, file list, PR or plan text. Returns up to
five documented positions with ids, marks and a care line, plus questions the team can put to
itself. It reviews nothing, ranks nothing and decides nothing.

## Entry (explicit only, Wall only)

Run only when the request says `discuss`: `/lens wall discuss <question>`, or "discuss with
the wall lens: <question>". A diff, file list, PR or plan text still goes to review. A bare
question without `discuss` is not routed here. Another slug with `discuss` prints
`discussion: not shipped for <slug>` and runs nothing.

## What a run reads (progressive disclosure)

1. `lens-wall.md`: the header lines and the `## Contested and era-bound` section only.
2. Rows by lookup, from both `lens-wall.ids.md` and `general-wall.md`: `Grep` for an id or a
   keyword; never read a whole table. Search both before choosing positions.
3. Nothing else. `output-format.md`, the corpus and sources are read only when the user asks
   where a position comes from.

## Output (at most 35 lines, at most 5 positions)

```
Documented positions from second-hand sources; not the person's own view.
Lens: wall (Larry Wall) | mode: discussion | evidence class: inspiration | question: <one line>
1. documented|qualified|extension - <one-sentence position, as content or passive voice>
   Principles: <ID>(<mark>), <ID>(<mark>)    source domain: <one phrase>
   Read with care: <what each mark on this position means, or "no marks">
   adaptation: <rule> applied to <surface>    (extension only)
2. ...
Questions to put to the team: <up to 3, each a decision criterion, not a verdict>
Where others disagree: <DMnn: lens (<ID>) - stance> | none documented
Sources (one per id, once): <ID> <URL> [n=<count>]
Counts: positions <n>, documented <n>, qualified <n>, extension <n>
For an actionable recommendation, ask plain Claude the same question; this lens states documented positions and questions only.
```

Start every position line with exactly one of these three words, as printed above (no bold, no
brackets, no topic title in its place). Labels, strongest first; positions are ordered by them:
- `documented`: rests on at least one unmarked id whose source domain is close to the question.
- `qualified`: rests only on marked ids (C, D, S, T). Never first.
- `extension`: a rule applied beyond its original domain. Prints the `adaptation:` line. Last.
Every position carries a label, and the Counts line must equal the labels printed. No
severity, no objection, no verdict, no `Lens result` line.

## Guards on what may fill a position

1. A single contested (C) or dated (D) id never fills a position alone: it needs a second id
   that is neither, or the position is dropped. C ids print with the counter-position.
2. Label by the id's source domain, never by how close the position sounds to the question.
   Language-design, language-syntax, kernel, shell, compiler and encoding ids are
   `extension` for an application-level question (a config format, component library or
   build script), whatever the id's mark; `documented` is only for an id whose source domain
   is the question's own domain. A question about designing a notation or small language
   may use the sublanguage and notation ids as `documented`; general language-syntax ids
   (short common cases, visibly different things) remain `extension`. A position that rests
   only on such ids is an `extension` and prints the `adaptation:` line, even when it reads
   as general.
3. A position states the principle's content and adds no claim about TypeScript, forms or any
   named tool that the id does not carry.

## Rules kept from the lens skill

No impersonation (no first person outside code fences, no "as <name>", no "<Name>
says/would/thinks", no guess about the person's view of a tool or language). No invented
quotes: default zero; a quote is verbatim, at most 15 words, with its URL, at most one.
Every position cites an id from the two tables. Print `Outside this lens's evidence: <topic>`
only when neither table bears on the question; a stretch prints as an `extension` instead.
Repo conventions and the user's `CLAUDE.md` outrank every position. Read-only.

## Deference

Need, helper, library: `ponytail:ponytail`, `dependency-audits`. Interfaces and module
boundaries: `mattpocock-skills:codebase-design`. Hooks, state, memoization:
`react-ts-review:react-state`. Types: `typescript-gotchas`. Tests: `vitest:test-conventions`.
Stress-testing the team's own plan: `mattpocock-skills:grilling`. Other lenses on the same
axis: print the DM id and side from the lens's Contested section; do not paraphrase them.
