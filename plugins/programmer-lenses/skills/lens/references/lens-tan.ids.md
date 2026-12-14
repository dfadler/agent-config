# ids: tan (Lauren Tan). Look up one row with grep -n "TAN-nnn"; never read whole.
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| TAN-087 | After two or more failed fixes, write down the shared assumption and test it before another fix. | - | 3 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/08-principles.md |
| TAN-086 | Reproduce on the matching surface, split the hypotheses, commit the failing repro before the fix. | - | 6 | https://github.com/cursor/plugins/tree/main/pstack/skills/poteto-mode/playbooks |
| TAN-017 | adapted: leave out the how and withhold a causal theory of your own at first. | - | 3 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/02-poteto-mode.md |
| TAN-035 | A new check must be shown failing on the old version, then passing on the fix. | - | 3 | https://torchtree.com/en/post/poteto-ai-coding-verification/ |
| TAN-095 | Write the smallest failing test, then the fix; with brittle mocks use the closest executable check. | - | 5 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/05-build-and-clean.md |
| TAN-092 | Pin behavior first, then reshape; remove the old API in one wave (the one-wave rule is contested). | C | 4 | https://github.com/cursor/plugins/tree/main/pstack/skills/poteto-mode/playbooks |
| TAN-063 | adapted: migrate incrementally, strangler style; serve migrated parts natively and forward the rest. | D | 2 | https://no.lol/2016-08-12-rise-from-the-ashes-incremental-apis-with-phoenix/ |
| TAN-091 | Delete obsolete code first; aim for the smallest complete change. | S | 8 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/08-principles.md |
| TAN-062 | Abstract only when repetition shows the shape; duplication costs less than the wrong abstraction. | - | 3 | https://www.softwaresessions.com/episodes/senior-engineers-and-baby-managers/ |
| TAN-040 | Agents copy what they see; delete workarounds, dead code and legacy APIs, leaving one paved road. | - | 9 | https://ai.engineer/api/code/reading-download/transcripts/lauren-tan.md |
| TAN-042 | Make the shortest path the correct path; one conventional way per task. | - | 10 | https://www.youtube.com/watch?v=NjoZoUm85x0 |
| TAN-041 | On spotting debt, write the lint rule first, then clean up old instances. | - | 5 | https://www.youtube.com/watch?v=NjoZoUm85x0 |
| TAN-047 | Start small; add a skill or check only when the same failure appears twice. | - | 6 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/09-make-it-yours.md |
| TAN-037 | When a correction repeats: make it impossible, then types or lint, then a test, prose last. | S | 15 | https://cho.sh/7D77B5 |
| TAN-039 | Put most effort into design and static analysis, then verification; prose and human review stay narrowest. | - | 9 | https://ai.engineer/code/2026/talks/lauren-tan |
| TAN-088 | Capture a baseline, fix the measured cause, show before and after. | - | 5 | https://github.com/cursor/plugins/tree/main/pstack/skills/poteto-mode/playbooks |
| TAN-089 | Vet each number: tuned sides, errors, alternating runs with median and range, end-to-end relevance. | - | 4 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md |
| TAN-090 | Change one hypothesis per iteration against an unchanging harness; keep wins, revert the rest. | - | 3 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/05-build-and-clean.md |
| TAN-008 | Judge velocity by quality, not PR count; report regressions beside gains. Figures are self-reported. | C | 6 | https://latent.space/p/deep_dive_on_grok_bot_1_0_lauren_tan_matt_palmer_spacexsi/ |
| TAN-094 | Strip comments; a comment explaining a surprise flags a refactor. A local bet for an agent-first codebase. | C | 9 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/05-build-and-clean.md |
| TAN-103 | Write new code naturally; the compiler memoizes at finer granularity than hand-written hooks. | D,S | 8 | https://react.dev/blog/2025/10/07/react-compiler-1 |
| TAN-106 | Adopt the compiler incrementally and confirm it ran; use annotation mode and per-function opt-out. | D | 9 | https://www.youtube.com/watch?v=lvhPq5chokM |
| TAN-072 | adapted: only the owner mutates state; children send actions up. | D | 7 | https://no.lol/2015-12-03-ember-js-goodbye-mvc/ |
| TAN-006 | Auto-merge only after independent verification and green CI. Reference only, never a rule. | C | 5 | https://developer.tenten.co/pstack-verification-agent-merge |
| TAN-044 | Encode architecture in directory layout and import-graph lint. Specific to one stack. | C | 8 | https://hexis.ltd/en/articles/all-code-is-slop |
| TAN-060 | Answer open questions by running a prototype; write the plan after the design settles. | C | 6 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/04-design.md |
| TAN-073 | adapted: avoid observers; derive values or send actions up. | D | 5 | https://no.lol/2015-11-16-ember-js-functional-programming-and-the-observer-effect/ |
| TAN-075 | adapted: use a service only for a true singleton; otherwise pass data down. | D | 6 | https://dockyard.com/blog/2015/12/07/best-practices-service-backed-components |
| TAN-033 | Use formal and property-based checks where tests rarely reach, and show the check failing first. | C | 6 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md |
| TAN-025 | Let the agent run and drive the real app, or you are the verifier. | S | 15 | https://sozai.app/transcript/lauren-tan-30-ai-agents-ship-prs/ |
| TAN-026 | "It compiles", self-reports and cached output are not evidence; suspect the measurement first. | S | 4 | https://github.com/cursor/plugins/blob/main/pstack/skills/principle-prove-it-works/SKILL.md |
| TAN-027 | Ask for exact commands and outputs; "inconclusive" is an allowed answer. | S | 3 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md |
| TAN-028 | Give each app a verification skill that proves itself once and is maintained. | - | 9 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md |
| TAN-029 | Pair control skills with a feature map in the user's vocabulary. | - | 8 | https://www.youtube.com/watch?v=ODK7Zl03UiM |
| TAN-030 | Ship a small agent-friendly CLI instead of throwaway scripts. | - | 7 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md |
| TAN-031 | Push determinism into code (CLIs, codemods); leave only judgment to the agent. | - | 3 | https://www.youtube.com/watch?v=MN9dGgmLyso |
| TAN-032 | Review evidence (video, screenshots, proofs), not just diffs. | - | 8 | https://hexis.ltd/en/articles/all-code-is-slop |
| TAN-036 | Prefer stacks whose compiler enforces things and that agents can debug. | - | 5 | https://www.youtube.com/watch?v=PaPpyQocMww |
| TAN-043 | Remove the wrong choice instead of documenting it; lint errors name the fix. A local bet. | C | 9 | https://ai.engineer/api/code/reading-download/transcripts/lauren-tan.md |
| TAN-045 | Prune agent-facing prose: encode what can be enforced, ablate the rest. | - | 5 | https://github.com/cursor/plugins/blob/main/pstack/docs/guide/09-make-it-yours.md |
