# Ids: pocock (Matt Pocock). Look up one id with grep; do not read whole.
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| POCOCK-091 | Validate untrusted input at the edge with a schema and derive the type; do not assert a type around `res.json()`. Skipping co-deployed APIs is debatable. | C,D | 6 | https://www.totaltypescript.com/when-should-you-use-zod |
| POCOCK-088 | Annotate so the error lands where it is useful; a cast silences the compiler, so prefer annotation or `satisfies` to `as`. | - | 6 | https://www.totaltypescript.com/books/total-typescript-essentials |
| POCOCK-082 | Types serve the editor and a short time to error; TypeScript is advisory, not literally type safe. | - | 12 | https://www.totaltypescript.com/is-typescript-just-a-linter |
| POCOCK-102 | When front end and back end disagree, write the contract as TypeScript types so the compiler flags every affected site. | - | 5 | https://www.youtube.com/watch?v=8bOBE655gRQ |
| POCOCK-085 | Ban explicit `any` in app code by lint with a reasoned ignore comment; allow it in typed generic internals, libraries and tests. | C | 11 | https://www.totaltypescript.com/any-considered-harmful |
| POCOCK-089 | Understand an error before silencing it; prefer `@ts-expect-error` to `@ts-ignore`; avoid `@ts-nocheck`. Advice on `as any` differs between sources. | C | 3 | https://www.totaltypescript.com/books/total-typescript-essentials |
| POCOCK-105 | Read TypeScript errors bottom-up; the specific failed comparison sits at the end of the message. | - | 3 | https://www.youtube.com/watch?v=8bOBE655gRQ |
| POCOCK-083 | Derive a type from one source when a change should propagate; decouple when the two change for different reasons; decide by future workload. | - | 9 | https://www.totaltypescript.com/deriving-vs-decoupling |
| POCOCK-084 | Keep existing enums; in new code use an `as const` object with a derived union. Written before TS 5.8 `--erasableSyntaxOnly`. | C,D | 6 | https://www.totaltypescript.com/why-i-dont-like-typescript-enums |
| POCOCK-098 | Keep a single-use type in its file; hoist a shared type only to the smallest scope that covers its users. | - | 3 | https://www.totaltypescript.com/where-to-put-your-types-in-application-code |
| POCOCK-092 | Prefer discriminated unions to piles of optional props; narrow on the discriminant. The `filter(Boolean)` example predates TS 5.5 inferred predicates. | D | 6 | https://reactiflux.com/transcripts/matt-pocock_mapleleaf |
| POCOCK-037 | One enum or union beats several booleans for categorical state; the point is categorical state, not the `enum` keyword. One source. | S | 1 | https://www.youtube.com/watch?v=251hsWgoTPM |
| POCOCK-093 | Choose optionality deliberately: a value that must be threaded through is typed as a union with `undefined`, not `?`. One source. | S | 1 | https://www.youtube.com/watch?v=lraHlXpuhKs |
| POCOCK-035 | Collapse scattered React state into reducers or state machines; skip machines for simple pending, loaded, error screens. | C | 8 | https://www.youtube.com/watch?v=n_5EDfJ6-uA |
| POCOCK-028 | Prefer a few deep modules with small interfaces and tests at the boundary; look inside for finance and other critical areas. | - | 15 | https://www.aihero.dev/how-to-make-codebases-ai-agents-love |
| POCOCK-031 | Run a periodic pass that finds shallow clusters and pure functions extracted only for tests, one deepening candidate at a time. | - | 10 | https://www.aihero.dev/5-agent-skills-i-use-every-day |
| POCOCK-029 | A healthy codebase constrains an agent more than prompts do; bad code breeds bad agent output. Self-reported, one repo. | - | 12 | https://www.aihero.dev/tips-for-ai-coding-with-ralph-wiggum |
| POCOCK-129 | Review at phase boundaries; check interfaces and module shapes more closely than internals. | - | 4 | https://www.youtube.com/watch?v=kZ-zzHVUrO4 |
| POCOCK-016 | Build one thin slice through every layer first, test it, get feedback, then widen. | - | 9 | https://www.aihero.dev/tracer-bullets |
| POCOCK-017 | Order work so unknown unknowns surface early: spikes, architecture and new integrations come first. | - | 3 | https://www.aihero.dev/tracer-bullets |
| POCOCK-019 | Build throwaway variants before settling a UI or architecture, pick by judgment, then implement properly. Placement moved from a route to a branch. | - | 9 | https://www.aihero.dev/ways-ai-coding-has-rewired-my-brain |
| POCOCK-021 | Cut tickets as vertical slices with explicit blocking edges, each sized to one context window. The ticket graph is contested. | C | 9 | https://www.aihero.dev/5-agent-skills-i-use-every-day |
| POCOCK-040 | Test behaviour through public interfaces; avoid mocking internal collaborators, testing private methods and checking call counts. | - | 6 | https://www.aihero.dev/skill-test-driven-development-claude-code |
| POCOCK-039 | One failing test, one minimal implementation, repeat. His stance has softened and others dispute it: offer, do not impose. | C | 8 | https://www.aihero.dev/skill-test-driven-development-claude-code |
| POCOCK-057 | Large explanatory comments add surface for agents to update; a comment beside a workaround signals redesign. Numbers from one repo. | S | 2 | https://www.youtube.com/watch?v=jVBlkOF8sHk |
| POCOCK-001 | Have the agent question the human about a plan before code, for ambiguous non-trivial work; skip it for tiny changes. | C | 15 | https://www.aihero.dev/my-grill-me-skill-has-gone-viral |
| POCOCK-020 | Treat the spec as a disposable destination and discard it after delivery. Contested. | C | 6 | https://www.youtube.com/watch?v=F3lL98Pj90o |
| POCOCK-044 | Stack cheap deterministic checks and add custom lint rules freely; friction helps agents. Guests dispute that agent-written checks measure the right thing. | C | 6 | https://www.youtube.com/watch?v=n_5EDfJ6-uA |
| POCOCK-112 | Enumerate the states first and put side effects at the transition. XState v4 era; skip for simple screens. | D | 4 | https://www.youtube.com/watch?v=1kJcnFBrk2I |
| POCOCK-113 | Expose a narrow handler such as `handleLogin` instead of passing a raw `send` through props. XState v4 era, one source. | D | 1 | https://www.youtube.com/watch?v=1kJcnFBrk2I |
| POCOCK-041 | Green CI can lie; look for tautological, structure-sensitive and unfalsifiable agent-written tests. Guests dispute checks as the safeguard. | C | 6 | https://www.youtube.com/watch?v=n_5EDfJ6-uA |
| POCOCK-086 | Default to `type`; use `interface extends` to combine object shapes. The stance flipped between sources. | C | 9 | https://www.totaltypescript.com/type-vs-interface-which-should-you-use |
| POCOCK-090 | Annotate return types by consumer count; do not force them by lint. Emphasis differs between sources and the Cursor-rule snippet is early 2025. | C,D | 9 | https://www.totaltypescript.com/should-you-declare-return-types |
| POCOCK-100 | Use `strict` plus `noUncheckedIndexedAccess`; reject the strictest preset. Advice dates from TS 5.4, 2024. | D | 3 | https://www.totaltypescript.com/tsconfig-cheat-sheet |
| POCOCK-104 | Use `ReactNode` and `ComponentProps`; leave working `React.FC` alone. React 18-era types. | D | 4 | https://www.youtube.com/watch?v=aJFmSzvHnR0 |
| POCOCK-054 | A PR body gives a visual summary, evidence and merge danger. Claims about which model loads the skill are dated. | D | 5 | https://www.aihero.dev/skills-changelog-v13-implement-spec-pr-retro-and-glossary-md |
| POCOCK-087 | Declare function members as properties, not method shorthand, enforced by `method-signature-style`; bivariance hides crashes. | S | 2 | https://www.totaltypescript.com/method-shorthand-syntax-considered-harmful |
| POCOCK-094 | Validate once, brand the result, pass it on; use branded types in security-critical code. Thin evidence. | S | 2 | https://www.totaltypescript.com/four-essential-typescript-patterns |
| POCOCK-097 | Type what a wrong value would break; skip type-safe class names or routes; sketch signatures first. | - | 5 | https://www.youtube.com/watch?v=rBzlUjfqWko |
| POCOCK-106 | Treat `null` like `undefined` and avoid adding it; said in passing, one source. | S | 1 | https://www.youtube.com/watch?v=x18rpm3zGEE |
