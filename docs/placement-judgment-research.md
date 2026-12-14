# Placement and architecture judgment in coding agents: research summary

Second research pass for [#998](https://github.com/dfadler/agent-config/issues/998).
**Full findings, per-paper figures, candidate comparison and source gaps:**
[issue comment](https://github.com/dfadler/agent-config/issues/998#issuecomment-7387161165).
Every paper is an unreplicated preprint, read as an abstract page only. Nothing is decided: the owner
picks what to build.

- **Executable architecture checks:** plausible, weak direct evidence. One single-author preprint
  ([arXiv 2603.00822](https://arxiv.org/abs/2603.00822)) reports higher constraint compliance with
  in-loop checks than with prompt-only guidance. No study isolates a linter in the loop versus none.
- **ADRs as agent-readable records:** no isolated evidence. They only help if something points at
  `docs/adr/`.
- **Under-triggering skills:** the [skills docs](https://code.claude.com/docs/en/skills) fix it with
  keyword-first descriptions, the listing budget, and hooks for rules that must hold. None is a
  CLAUDE.md pointer.
- **Repo today:** `docs/adr/` has two eval-authoring ADRs. `check-plugin-structure` has no
  import-boundary rule, and no plugin imports `scripts/ts/lib/`, so such a rule would pass now.
- **Unanswered:** whether a pre-edit reminder changes a "where should this live" reply, and whether
  Claude models repeat the #988 miss. Only the #998 eval case can say; no paid evals were run.
