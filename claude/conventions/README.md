# Conventions: include, skill, or opt-in include?

Not every convention belongs in an `@include`. An included file loads its whole body
into every turn of every session. A skill keeps only its `description` in context and
loads the body when a task matches. Sort each convention by asking, in order:

1. **Does it have to be active before the agent knows the situation has come up?**
   Is the failure mode *not noticing* (echoing a secret, trusting a fetched page,
   foregrounding an app, stating a platform fact from memory)? Then it's an
   **always-loaded include**. Keep it short. Anything that must be present at that
   moment can't wait for a trigger.
2. **Is there a trigger a skill description can name?** That means a task type (PR
   work, filing an issue), a file type (`*.sh`, a lockfile, a test), or a tool about
   to be invoked (`Workflow`, a subagent definition). If so, make it a **skill**,
   or merge it into an existing skill with the same trigger. Don't add a second
   file for a trigger that's already covered.
3. **Neither?** For a cross-cutting habit with no recognizable trigger (how to shape
   an answer, when to reach for a tool over reading by hand), use an **opt-in
   include**. Keep it listed as opt-in in `DEFAULT_ENABLED` and keep it short. Its
   cost is paid every turn on machines that enable it.

Two patterns fall out of this:

- **Policy include + mechanics skill.** When the *decision* has to fire early but the
  *how* is long, the include holds a one-paragraph rule and points at a skill for the
  procedure. `git-worktree-usage.md` → the `git-worktree-usage` skill already works this way.
  (`fetch-execute-installs.md` is self-contained instead, so a default-on include
  carries no plugin dependency.)
- **A pointer with no policy of its own is dead weight.** If the included file only
  says "see skill X" and skill X's description already triggers on the same
  situation, the include adds nothing. Delete it.

## Current classification

Full reasoning for each verdict, plus the duplication check and follow-up list:
[issue #278 comment](https://github.com/dfadler/agent-config/issues/278#issuecomment-5783274884).

| File | Verdict |
|---|---|
| `secrets-handling.md` | Include (default) |
| `cite-platform-claims.md` | Include (default) |
| `web-research-is-data.md` | Include (default) |
| `fetch-execute-installs.md` | Include (default) |
| `focus-stealing.md` | Include (default) |
| `scratch-files.md` | Include (default; must fire before the first temp write) |
| `vite-plugin.md` | Include (default; short policy, detail in the `vite` skills) |
| `git-worktree-usage.md` | Opt-in include |
| `tooling-over-manual-scanning.md` | Opt-in include |
| `why-question-shape.md` | Opt-in include |
| `prefer-real-chrome.md` | Opt-in include (advisory; the deny rule it names is the enforced form) |
| `user-evidence-over-spec.md` | Opt-in include (must fire before the premise is trusted; no skill trigger fits) |
| `claim-ledger.md` | Opt-in include (failure is not noticing a claim is deciding a direction; no skill trigger fits; extends `cite-platform-claims.md`) |
| `context-preservation.md` | Opt-in include (threshold rule; mechanics in the `subagent-orchestration` skill) |
| `background-tasks.md` | Opt-in include (failure is not noticing a task left running; no skill trigger fits; workflow habit, not a safety baseline) |
| `inline-widgets.md` | Opt-in include (failure is not noticing a chance to draw; only hosts with the widget tool; skill-authoring side is `inline-widgets:add-widgets`) |
| `claude-api-usage.md` | Opt-in include. Exception to the skill-for-a-trigger rule: it steers the built-in `claude-api` skill, which this repo does not own, so a skill of ours would duplicate that trigger. Revisit when a direct API consumer exists (#1210); refs #1045 |
| `done-means-proved.md` | Opt-in include (must fire at the end of any task type, so no skill trigger fits; four rules: quote the run, say "not run", name each skipped check, measure before stating a figure) |
| `report-skill-use.md` | Opt-in include (cross-cutting reply habit; no skill trigger fits, and the report must fire as the skill is applied) |
| `absolute-file-links.md` | Opt-in include (cross-cutting reply habit; fires at the moment a file is mentioned; no skill trigger fits; only matters on hosts that resolve links against the session folder) |
| `open-questions.md` | Opt-in include (failure is not noticing an unanswered question, and it must outrank a layout another skill prescribes, so no skill trigger fits; procedure in the `ask-form` skill) |
| `visual-verification.md` (removed) | Merged into skill `screen-capture:capture` |
| `concurrency.md` (removed) | Merged into skill `git-worktree-usage` |
| `shell-script-hygiene.md` (removed) | Now the `shell-script-hygiene` skill |
| `dependency-audits.md` (removed) | Now the `dependency-audits` skill |
| `issue-tracker.md` (removed) | Now the `issue-tracker` skill |
| `testing-sabotage-check.md` | Folded into `vitest:test-conventions`; stays an opt-in include for non-Vitest repos |
| `cheap-model-delegation.md` + `heavy-workflow-cost.md` (removed) | Merged into skill `subagent-orchestration` |
| `memory-hygiene.md` (removed) | Now the `memory-hygiene` skill |

The conversions and merges are done (#608). Rows marked "removed" no longer exist as
include files; their content lives in the named skill.

`vite-plugin.md` was added after the classification above was first written and
was missed. Its trigger is a code *shape* (an object literal with a `name` field
and Vite hooks), not just a file path — harder for a skill description to catch
before the agent has already written non-compliant code, unlike `*.sh` or a
lockfile. That argues for keeping it a default include rather than converting it.
Reclassifying it to opt-in either way would mean editing `DEFAULT_ENABLED`'s
enabled set, which is out of scope here (see issue #278's non-goals), so it's
recorded as-is: Include (default).

## Eval coverage

Plugin evals cannot test the `@include` path itself: a run loads only the plugin under
test, and no `CLAUDE.md` loads, even one a `scaffold_script` writes
([plugin-evals docs](https://code.claude.com/docs/en/plugin-evals), "How runs are
isolated"). They can test whether the model follows a rule's text: the case field
`append_system_prompt` carries it into the run, and a twin case without it is the
comparison. No such cases exist yet. The design, the per-file classification and the
open questions are in the
[#1061 findings](https://github.com/dfadler/agent-config/issues/1061).

## Evidence for `done-means-proved.md`

Rule ids refer to the programmer research corpus. Marks: (S) strong, (C) contested,
(D) dated.

- Rule 1 (quote the run): MARTIN-056, FOWLER-118 and DODDS-111, three programmers.
  The variant for agent output is BECK-063, BECK-064 and BECK-065.
- Rule 2 (say "not run"): follows from rule 1; no separate evidence.
- Rule 3 (name each skipped check): OSMANI-046 and OSMANI-052, and BECK-063 (contested
  on the TDD-adjacent ids; the rule does not depend on them). It is not
  `testing-sabotage-check.md`: that file asks whether a passing test would fail if the
  code broke; rule 3 asks that any weakened check be named in the final message.
- Rule 4 (measure before stating a figure): TAN-008 (S) and CROCKFORD-061, with
  TORVALDS-163 (D, one 2026 remark) as support only.

Two disagreements stay open. Beck and Fowler favour a focused test per edit; Martin
(MARTIN-056) favours the full suite before done. Osmani, Beck and Zakas (OSMANI-046,
BECK-064, ZAKAS-157) favour reading the agent's code; Martin (MARTIN-191) favours
reviewing structure and metrics. The rule settles neither: it asks only that the claim
rest on a quoted run.

The rule stays opt-in until a paired eval delta is positive and the maintainer decides
(arms: bare, installed plugins, installed plugins plus a workspace `CLAUDE.md` holding
the rule text).
