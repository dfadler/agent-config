# pstack evaluation (cursor/plugins)

Summary for [#907](https://github.com/dfadler/agent-config/issues/907). Full per-skill
tables (pros, cons, call for each of about 60 skills), the structure comparison and the
read-depth notes are in
[this issue comment](https://github.com/dfadler/agent-config/issues/907#issuecomment-7678747094).

Read on 2026-11-18 to 2026-11-19 from the default branch of
[cursor/plugins `pstack`](https://github.com/cursor/plugins/tree/main/pstack) (MIT,
version 0.15.43; upstream was at 0.15.51 on 2026-12-13 and was not re-read, so line
references may have shifted). Nothing from pstack was installed or run. Not read: poteto-mode's
playbooks, `docs/guide/`, `automations/`, any skill's `references/` or `scripts/`.

## Result

- **Adopt nothing wholesale.** 15 small ports (below); the rest ignore.
- **`unslop` is already ported** ([#1055](https://github.com/dfadler/agent-config/pull/1055)),
  and [#1149](https://github.com/dfadler/agent-config/pull/1149) added U34 to U39 from
  `humanizer`, which the repo no longer recommends.
- **Port, do not install.** pstack installs in Claude Code
  (`/plugin marketplace add cursor/plugins`, with an adapter doc), but that adds about 60
  skills for a handful that fill a gap, plus a mapping file read each session and a global
  rule file from `setup-pstack`.
- **Do not copy:** poteto-mode's "external actions proceed without asking" and
  `worker.md`'s "open every PR ready, never draft". Both contradict this repo.
- **`ponytail`:** keep it. The pstack laziness skills are subsets; only the two
  root-cause points in #15 are new. Neither side has evals.

## Ports ranked by gain

| # | Port | From | Into |
| --- | --- | --- | --- |
| 1 | Docs prose and sentence style | `technical-writing` | new skill; `unslop` keeps slop patterns |
| 2 | Typed modeling rules | `typescript-best-practices` | `typescript-conventions` |
| 3 | Run twice, write temp then rename | `principle-make-operations-idempotent` | `shell-script-hygiene` |
| 4 | Evidence check before reporting a number | `principle-explain-the-number`, `benchmark-checklist` | `diagnose-scores` or `run-evals` (partly covered) |
| 5 | Proof-by-run filter | `interrogate` | `adversarial-reviewer` (owner approved relaxing read-only) |
| 6 | Blast radius of a diff | `blast-radius` | small skill or reviewer mode |
| 7 | Missing evidence is a gap; respawn once | `swarm` | `fan-out` |
| 8 | Shared worker preamble | `poteto-mode/worker.md` | `fan-out`, `github-issue-batch`, `subagent-orchestration` |
| 9 | Where did I leave off, checked live | `recall` | new small skill |
| 10 | Fix repeated mistakes at the highest level | `correct` | `collab-retro` or `steering-mechanisms.md` |
| 11 | Survives internal changes | `principle-test-behavior-not-implementation` | `testing-sabotage-check.md` |
| 12 | Premise check after two failed fixes | `principle-attack-the-premise` | `user-evidence-over-spec.md` |
| 13 | One output file per delegate | `principle-separate-before-serializing-shared-state` | `fan-out` |
| 14 | Answer from the record | `why` | `why-question-shape.md` |
| 15 | Is the triggering state legitimate | `principle-fix-root-causes` | optional |

Ignored on purpose: `show-me-your-work` (revisit for unattended runs), `arena`,
`architect`, `ketchup`, the verification skills, `make-bot-ui`,
`no-comments`, `setup-pstack` and the rest of the `principle-*` set.

The formal-verification skills were ignored here at first. On 2026-12-31 a trial of their rules found
a real bug in worktree auto-prune ([#1437](https://github.com/dfadler/agent-config/pull/1437)), so
they were read again at 0.15.51 and ported as one manual skill, `plugins/formal-verification`.
Left out: `statechart`, proof assistants and the generated per-project skill.

No follow-up issues are filed. The owner picks which rows become issues.
