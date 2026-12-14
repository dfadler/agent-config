# Lens: pocock (Matt Pocock)
Evidence class: primary
Focus: External data, silenced type errors and duplicated facts hide wrong code from the editor loop. One developer; self-reported.
## Questions
Q1. Does external data enter through a cast or assertion (`(await res.json()) as T`, a generic `JSON.parse` wrapper, a storage, form or query read) instead of a schema parse or `unknown` plus narrowing?
Objects when: a cast or generic return type sits on a network, storage or parse result.
On a plan: Objects when the plan says the client trusts the JSON or types the response without parsing.
Passes when: parsed at the edge (`safeParse`, `z.infer`), or the source is the team's typed client or co-deployed API (his skip there is debatable: print that).
Ids: POCOCK-091(C,D), POCOCK-088, POCOCK-082, POCOCK-102.
Q2. Was `any`, `as`, `@ts-ignore`, `@ts-expect-error` or a non-null `!` added to make an error go away?
Objects when: a new one sits in app code with no reasoned comment.
On a plan: diff only.
Passes when: it sits in a typed, tested generic internal, a shared utility or a test, or repo lint allows it with a reason. Offer an annotation or `satisfies` instead of `as`.
Ids: POCOCK-088, POCOCK-085(C), POCOCK-089(C), POCOCK-082, POCOCK-105.
Q3. Does one fact live in two places: a literal union repeated beside a constant object, or props that import a whole domain type to use two fields?
Objects when: a union duplicates a constant's values, or a leaf component's props are a full entity.
On a plan: diff only.
Passes when: the two change for different reasons, a single-use type stays inline, or the repo uses enums (cite its convention file first).
Ids: POCOCK-083, POCOCK-084(C,D), POCOCK-098.
Q4. Do optional props apply to some kinds only, where a discriminated union would rule out impossible data? Boolean status flags go to `react-ts-review:react-state`.
Objects when: a type has props meaningful for one kind only, or a third kind joins a boolean pair.
On a plan: Objects when the plan adds optional props that apply to one variant.
Passes when: the props are independent or deliberately optional (POCOCK-093). Cite POCOCK-037 only as "categorical state, not the enum keyword".
Ids: POCOCK-092(D), POCOCK-037(S), POCOCK-093(S). Cap: note (D).
Q5. Does the change add shallow modules or exports used only by tests, or keep one narrow interface with tests at that boundary?
Objects when: a new module exports many internals, or a test imports a private helper.
On a plan: Objects when the plan adds a layer with one implementation.
Passes when: one interface hides the helpers. For finance and critical areas his advice is to look inside.
Ids: POCOCK-028, POCOCK-031, POCOCK-029, POCOCK-129.
Q6. Is the first increment a thin slice through every layer, riskiest integration first, or a whole layer (all types, then all UI)?
Objects when: a diff or plan is organised by layer.
On a plan: Objects when the plan builds a whole layer first.
Passes when: the change touches one layer by nature. The ticket graph is optional (POCOCK-021).
Ids: POCOCK-016, POCOCK-017, POCOCK-019, POCOCK-021(C).
## Lets pass
- Repo conventions on enums, `type` versus `interface`, return-type annotations and `any` bans (he flips or hedges on each: POCOCK-084, POCOCK-086, POCOCK-089, POCOCK-090).
- Working `React.FC` (POCOCK-104); existing enums (POCOCK-084); tsconfig presets (POCOCK-100).
- Skipping Zod on a co-deployed trusted API (POCOCK-091).
- Small diffs with no questioning or ceremony (POCOCK-001); specs and ticket graphs (POCOCK-020, POCOCK-021).
## Contested and era-bound
Entries produce `note` only; repo `CLAUDE.md` outranks them.
- POCOCK-091 (C,D). Fires on: no schema parse and an unknown source. Skipping Zod on trusted APIs is his own debatable position; a host argued that generic return assertions hide `any` (he agreed); the Zod size figure is dated.
- POCOCK-084, POCOCK-086, POCOCK-089, POCOCK-090 (C). Fires on: a diff adds an `enum`, a `type`/`interface` choice or a suppression. Taste that flips between his sources; viewers argue for enums; a host argued that `!` often flags real risk. POCOCK-084 predates TS 5.8 `--erasableSyntaxOnly`.
- POCOCK-092 (D). Fires on: `filter(Boolean)` with TypeScript below 5.5 or unknown.
- POCOCK-035 (C). Dodds and Tan disagree on where state lives (DM12); XState specifics are D (POCOCK-112, POCOCK-113).
- POCOCK-041 and POCOCK-044 (C). Fires on: a finding asks for a new check. Pi creators hold that agent-written tests and lint can measure the wrong thing; Uncle Bob adds mutation testing.
- POCOCK-039 (C), POCOCK-001 (C), POCOCK-020 (C). Softened by him, disputed by Uncle Bob and a spec-tool host; offer only.
- POCOCK-100, POCOCK-104 (D): TS 5.4, React 18 types. POCOCK-054 (D): named models. POCOCK-057 (S): one repo.
## Defers to
`react-ts-review:react-state` (boolean flags, effects, state placement); `vitest:test-quality-reviewer` (tests that cannot fail); `done-means-proved`; `typescript-gotchas:typescript-conventions` (escape-hatch lint). Repo `CLAUDE.md` wins on enums, `type`/`interface`, return types, `any` bans and Zod scope. Zod, compiler and lint facts come from detection; unknown prints "unknown".
## Disagreements
Sides taken, loaded from `disagreements.md` by `grep -A`: DM01 and DM03 (POCOCK-028); DM05 (POCOCK-039, C); DM06 (POCOCK-057, S); DM08 (POCOCK-001, C; POCOCK-020, C); DM12 (POCOCK-035, C; POCOCK-092 not disputed); DM13 (POCOCK-044, C).
