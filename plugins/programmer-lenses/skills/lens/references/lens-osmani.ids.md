# Ids: osmani (Addy Osmani). Load by `grep` on one cited id; never read whole. Marks: C contested, D dated, T thin (one source).
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| OSMANI-046 | Read test changes more closely than code; keep CI strict; flag threshold and skip changes; never edit a test to pass without saying why. | - | 3 | https://addyosmani.com/blog/agentic-code-review/ |
| OSMANI-052 | The session that writes the tests should not also make them pass; review in a fresh context (point relayed from Cherny). | - | 2 | https://addyosmani.com/blog/brownfield-agentic-engineering/ |
| OSMANI-031 | Enforce quality with varied constraints around the agent (types, tests, complexity, security, architecture lint); run and report gates, never silence them. | - | 2 | https://addyosmani.com/blog/agentic-code-quality/ |
| OSMANI-051 | Test relentlessly, open tasks with a failing test, and add a test or lint rule when the same mistake recurs. | - | 6 | https://addyosmani.com/blog/factory-model/ |
| OSMANI-019 | Scope discipline: surface assumptions, ask on conflicts, prefer the boring solution, touch only what was asked (four-mode list relayed from Karpathy). | - | 2 | https://addyosmani.com/blog/agent-skills/ |
| OSMANI-060 | Triple debt (Storey's model): technical, cognitive and intent; agents help repay the first two, not intent. | T | 1 | https://addyosmani.com/blog/intent-debt/ |
| OSMANI-059 | Comprehension debt: the gap between how much code exists and how much anyone understands; green tests give false confidence. | - | 4 | https://addyosmani.com/blog/comprehension-debt/ |
| OSMANI-009 | Spec review alone is not enough; record intent selectively: goals, constraints, definition of done, rationale for load-bearing choices. | - | 2 | https://addyosmani.com/blog/comprehension-debt/ |
| OSMANI-010 | Keep decision logs with what, why and rejected alternatives for significant AI-assisted changes; a human confirms drafted rationale. | - | 5 | https://addyosmani.com/blog/automated-decision-logs/ |
| OSMANI-061 | Offloading is fine, surrender is not: form your own expectation before reading AI output. | - | 3 | https://addyosmani.com/blog/cognitive-surrender/ |
| OSMANI-056 | Check beyond the happy path (the demo-quality trap): test error and empty states, stale UI and accessibility after a UI feature. | - | 2 | https://addyo.substack.com/p/the-70-problem-hard-truths-about |
| OSMANI-055 | Encode security, performance and accessibility gates that block violating merges; offer a simplification pass once tests pass. | - | 4 | https://beyond.addy.ie |
| OSMANI-045 | Calibrate review to blast radius, code lifespan and readers needed; tier by risk, not author; no enterprise pipeline for a prototype. | - | 3 | https://addyosmani.com/blog/agentic-code-review/ |
| OSMANI-073 | adapted: Humans map the repo into green, yellow and red zones before agents start; auth, billing and permissions are red. | T | 1 | https://addyosmani.com/blog/brownfield-agentic-engineering/ |
| OSMANI-030 | Scale autonomy by risk and by how cheap, fast and hard to fake the check is; apply back pressure throughout. | - | 4 | https://addyosmani.com/blog/own-the-outer-loop/ |
| OSMANI-077 | Migrate in complete units and delete the legacy path at once; half-migrations give agents contradictory precedent. | - | 3 | https://addyosmani.com/blog/brownfield-agentic-engineering/ |
| OSMANI-075 | Order brownfield work: explanation, tests pinning current behaviour, mechanical transforms, hairy parts last. | T | 1 | https://addyosmani.com/blog/brownfield-agentic-engineering/ |
| OSMANI-001 | Start from a short brief, let the agent expand it to a spec, and review the spec before any code. | - | 6 | https://addyosmani.com/blog/good-spec/ |
| OSMANI-022 | Ratchet, do not brainstorm: add a constraint only after a real failure and trace each rule to one; drop rules a stronger model makes redundant. | - | 2 | https://addyosmani.com/blog/agent-harness-engineering/ |
| OSMANI-053 | Explain it or do not ship it: treat AI output as an untrusted draft; relaxed at scale and for throwaway code. | C | 11 | https://addyosmani.com/blog/ai-coding-workflow/ |
| OSMANI-014 | Audit agent files and skills on a cadence by testing removal on a real task; the ratchet can bloat. | C | 1 | https://addyosmani.com/blog/audit-your-agent-files/ |
| OSMANI-047 | Use AI review as a sensor, not a verdict: two differently built reviewers for high stakes, advisory, a human owns the merge. | C | 5 | https://addyosmani.com/blog/agentic-code-review/ |
| OSMANI-049 | Keep PRs small (about 100 lines), commit incrementally, separate style from function; a guideline, not a limit. | C | 7 | https://addyosmani.com/blog/agentic-code-review/ |
| OSMANI-064 | The 70 percent problem (later 80): AI does most of a feature fast and the last stretch stays slow; figures are illustrative. | C | 9 | https://addyo.substack.com/p/the-70-problem-hard-truths-about |
| OSMANI-063 | Keep skills alive: do some tasks without AI and learn fundamentals first; the 20-30 percent figure is approximate. | C | 5 | https://addyosmani.com/blog/ai-coding-workflow/ |
| OSMANI-016 | Process over prose: write skills as ordered workflows with checkpoints and exit criteria; unmeasured, from his own repo. | C | 4 | https://addyosmani.com/blog/agent-skills/ |
| OSMANI-028 | Loop engineering: design the system that finds, assigns, checks and records work; he is skeptical and early. | C | 3 | https://addyosmani.com/blog/loop-engineering/ |
| OSMANI-084 | Do it, then do it right, then do it better; tension between speed and rigor. | C | 5 | https://addyo.substack.com/p/10-lessons-from-12-years-at-google |
| OSMANI-087 | Start boring: mature technology by default, one innovation point per project, vet new tools with three questions. | C | 4 | https://addyosmani.com/blog/boring-architecture/ |
| OSMANI-093 | Memory leaks: repeat an action, force collection, compare; the 2013-14 tool specifics are dated. | D,T | 1 | https://www.youtube.com/watch?v=LaxbdIyBkL0 |
| OSMANI-044 | Prove it works: no PR without tests or a shown change, plus a contract of what and why, proof, risk tier and review focus. | - | 3 | https://addyosmani.com/blog/code-review-in-the-age-of-ai/ |
| OSMANI-058 | Verification is the bottleneck: keep reviewers when AI speeds writing, and make verification cheaper and harder to skip. | - | 6 | https://addyosmani.com/blog/agentic-code-review/ |
| OSMANI-035 | Give the agent a run-observe-fix loop with browser eyes; diagnose from console and network data before proposing a fix. | - | 6 | https://addyosmani.com/blog/devtools-mcp/ |
| OSMANI-013 | Treat the instruction file as a diagnostic of unfixed code problems; fix the code first and point the agent at real code. | - | 3 | https://addyosmani.com/blog/agents-md/ |
| OSMANI-015 | Move hard constraints from prose into tests, hooks, permissions, types or lint; a repeated review correction is a missing harness piece. | - | 3 | https://addyosmani.com/blog/audit-your-agent-files/ |
| OSMANI-023 | Use hooks for deterministic enforcement; success stays silent and failures are verbose. | - | 2 | https://addyosmani.com/blog/agent-harness-engineering/ |
| OSMANI-008 | Put success criteria in the spec as tests, sample inputs and outputs, or a done definition. | - | 3 | https://addyosmani.com/blog/good-spec/ |
| OSMANI-007 | Write a brief, not a vibe, when delegating; spec leverage grows with the number of agents. | - | 3 | https://addyosmani.com/blog/coding-agents-manager/ |
| OSMANI-005 | Give one focused task with only the context it needs; scale spec detail to difficulty; work in small tested chunks. | - | 6 | https://addyosmani.com/blog/good-spec/ |
| OSMANI-002 | Use read-only plan mode and have the agent ask clarifying questions until confident (tool-specific). | - | 3 | https://addyosmani.com/blog/good-spec/ |
