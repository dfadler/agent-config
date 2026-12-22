# Claude Code dynamic workflows

Summary of the research for
[agent-config#1322](https://github.com/dfadler/agent-config/issues/1322). The full
findings, with sources, are in
[the issue comment](https://github.com/dfadler/agent-config/issues/1322#issuecomment-7874194865).
Read from [the official workflows page](https://code.claude.com/docs/en/workflows) and a
bundled `/deep-research` run on 2026-12-18. Nothing was run in a live session.

## What they are

A JavaScript script that Claude writes and a background runtime executes. The script holds
the loop, branching and intermediate results, so Claude's context sees only the final
answer. Subagents, skills and agent teams leave that plan with Claude, turn by turn.
Scale is dozens to hundreds of agents per run (up to 16 concurrent by default, fewer when
Claude Code has fewer CPUs available, and 1,000 `agent()` calls per run; see
[the official page](https://code.claude.com/docs/en/workflows#behavior-and-limits)).

## Recommendation

**Cautious, opt-in adoption. Keep `subagent-orchestration` for small tasks and single
questions, and `fan-out` for medium multi-subtask work.**

- Cost is the main risk. One vendor test (n=1) put ultracode at about 4x the list-price
  cost of `xhigh`, and no source shows a quality gain over subagent fan-out.
- Plugins can bundle workflows in a `workflows/` directory, namespaced
  `/<plugin>:<name>`.
- Write any workflow as a `.js` file with a literal `meta` block and normalize `args`.
  Three bugs were reported on 2.1.179 to 2.1.299 (`.js`-only name discovery, no
  mid-session name resolution, `args` as a string). None was re-tested here.

## Follow-ups

- [#1347](https://github.com/dfadler/agent-config/issues/1347): re-test the three bugs on a
  current release.
- [#1348](https://github.com/dfadler/agent-config/issues/1348): pilot one plugin-shipped
  workflow.
- [#1349](https://github.com/dfadler/agent-config/issues/1349): decide on a convention for
  workflow vs `fan-out` vs one subagent.
- [#1351](https://github.com/dfadler/agent-config/issues/1351): decide on scripts, a skill,
  conventions or rules for authoring workflows.
- [#1369](https://github.com/dfadler/agent-config/issues/1369): verify the release history
  against the official changelog.
- [#1370](https://github.com/dfadler/agent-config/issues/1370): research community
  patterns (libraries, testing, cost control).
- [#1371](https://github.com/dfadler/agent-config/issues/1371): benchmark a workflow
  against subagent fan-out on quality and cost.
