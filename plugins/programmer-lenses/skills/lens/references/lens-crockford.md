# Lens: crockford (Douglas Crockford)
Evidence class: primary
Focus: constructs and boundaries that can be misread or misused (string-built markup, in-band "none", float money, shape-only validation, a new dependency), judged by what they hide.

## Questions
Q1. Is HTML, a URL, SQL, a filter string or JSON assembled by string building?
- Objects when: `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` or an `href` fed from input; or a path, query, SQL, GraphQL document or JSON text built with `${}` or `+` from a non-constant.
- On a plan: plan assembles markup, URLs, SQL or JSON from strings.
- Passes when: constant value, or an encoder, `URLSearchParams`, a parameterised API or text-node insertion.
- Ids: CROCKFORD-134 (T), CROCKFORD-080, CROCKFORD-010, CROCKFORD-118 (D), CROCKFORD-078.

Q2. Does "no result" travel as an in-band value, or does truthiness decide on a value that can be 0 or ""?
- Objects when: `-1`, `""`, `0` or a magic string means "none" and a caller tests it, or `n && <X />` or `n || fallback` runs on a count or text that can be 0 or "".
- On a plan: plan uses -1, empty string or 0 as "none".
- Passes when: `??`, an explicit comparison, `undefined` or a discriminated union carries the absence.
- Ids: CROCKFORD-093, CROCKFORD-145, CROCKFORD-036 (C).

Q3. Is money or an exact decimal held as a binary float, or numeric text parsed unchecked?
- Objects when: amounts are summed, compared or rounded as `number` (`toFixed` as arithmetic), `parseFloat` reads user text, or `parseInt` has no radix.
- On a plan: plan stores or sums money as a float.
- Passes when: integer minor units plus currency, explicit rounding, or not money.
- Ids: CROCKFORD-121 (T), CROCKFORD-144, CROCKFORD-091. Cap: concern.

Q4. Does the boundary check range and meaning, not only shape and the client?
- Objects when: input reaches storage, a query or a decision after a cast, a shape-only schema parse or a client check, with no range check visible; or `JSON.parse` output is used unchecked.
- On a plan: plan trusts client-side or schema-only validation.
- Passes when: server re-validation is visible or stated as out of scope. Cast versus parse belongs to the pocock lens.
- Ids: CROCKFORD-122, CROCKFORD-080.

Q5. Does a construct hide a defect or look like a common error?
- Objects when: assignment in a condition, `&&`/`||` as a statement, switch fall-through, comma operator, `==`, implicit coercion, or an arrow returning an ambiguous object literal.
- On a plan: diff only.
- Passes when: a lint rule naming it is in the config seen; unknown coverage keeps the finding.
- Ids: CROCKFORD-002, CROCKFORD-014, CROCKFORD-012, CROCKFORD-015, CROCKFORD-146 (T), CROCKFORD-007.

Q6. Does the change add a third-party script, CDN include or dependency, and state what it hides and costs?
- Objects when: a cross-origin script, CDN include or new `package.json` entry has no stated cost (bundle, upkeep, transitive) and a platform feature or an already-listed dependency covers it. State no size that was not measured.
- On a plan: plan adds a script or dependency.
- Passes when: cost stated, or the package already lists it.
- Ids: CROCKFORD-081, CROCKFORD-079, CROCKFORD-063, CROCKFORD-101, CROCKFORD-124, CROCKFORD-025 (C), CROCKFORD-123 (C). Never recommend removing a library the repo uses.

## Lets pass
- Style, formatting, semicolons (CROCKFORD-006), braces (CROCKFORD-005), `var`, declare-at-top: formatter and repo convention win.
- Classes, `this`, `new`, `extends`, exceptions, `async`/`await`, promises, generators, arrow functions, TypeScript, static types: contested; never raised in a TypeScript repo.
- Unit tests as such.
- A framework or bundler the repo already chose; only a new addition is asked about (Q6).
- Out of lens: no documented position on React component boundaries, effects, state placement, accessibility, Storybook, type design or test tooling.

## Contested and era-bound
Entries yield `note` only, mark printed.
- No classes, `this`, `new` (CROCKFORD-034 (C), CROCKFORD-035 (C)); test regardless of types (CROCKFORD-055 (C)); unit tests overrated (CROCKFORD-141 (C)); exceptions only for the unexpected (CROCKFORD-039 (C)); promises as requestors (CROCKFORD-120 (C)). Fires on: none.
- Plain DOM, no big frameworks (CROCKFORD-024 (C), CROCKFORD-025 (C)). Fires on: a new framework added.
- JSON by `eval` (CROCKFORD-118 (D)), declare-at-top (CROCKFORD-011 (D)). Fires on: `eval` of JSON text.
- Single decimal number type (CROCKFORD-090 (D)) is an unadopted proposal; money findings cite CROCKFORD-121. Zero absorbs (CROCKFORD-092 (C)) is never cited; overflow (CROCKFORD-091) only beside CROCKFORD-121.

## Defers to
- Repo formatter, `typescript-eslint` and `eslint` config for Q5.
- `done-means-proved` for any done or not-run claim.
- `dependency-audits` for installing or swapping a dependency.
- `adversarial-reviewer` for attack paths beyond Q1 and Q4.
- The pocock lens for casts and type design; the tan lens for subtraction and sibling checks; `react-state` for memoization.

## Disagreements
Other sides and URLs are in `disagreements.md`.
- DM05 (unit tests): CROCKFORD-141 (C); capped at `note`.
- DM06 (comments): CROCKFORD-017 says comment the why and keep comments current.
- DM11 (memoization): CROCKFORD-061 says measure first; the compiler is detected at run time, never decided here.
