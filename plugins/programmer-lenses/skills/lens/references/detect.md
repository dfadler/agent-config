# Detect context

Run this before the first question. The lens agent has `Read`, `Grep` and `Glob` only, so every command in these steps is one of those tools. The inline runner uses the same steps. Detection is read-only.

## Steps

1. Ensure the convention files are read. The caller passes their paths: the repo root `CLAUDE.md` or `AGENTS.md`, the nearest package's, and the user-level `~/.claude/CLAUDE.md`. Read each before the first finding. A finding that a convention file settles is dropped and counted: `Dropped: <n> covered by <file>`.
2. Ensure the target's package root is known. For each changed path, `Read` `package.json` in its directory, then each parent directory up to the repo root. The first `package.json` found is the nearest package. Then `Read` the root `package.json` and `pnpm-workspace.yaml` (catalog entries count as declared dependencies).
3. For each fact in the table, `Grep` for the quoted name in the dependency fields (`dependencies`, `devDependencies`, `peerDependencies`) of the nearest package, then the root, then the workspace catalog. The value is `present` on a hit, `absent` when the files were read and hold no hit, `unknown` when no `package.json` could be read.

   | Key | Search for |
   |---|---|
   | `msw` | `"msw"` |
   | `rtl` | `"@testing-library/react"` |
   | `zod` | `"zod"` |
   | `vitest` | `"vitest"` |

4. `eslint`: `Glob` for `eslint.config.*` and `.eslintrc*` from the nearest package up to the repo root, then `Grep` the first hit for `typescript-eslint`. The value is `typescript-eslint`, `eslint` (config found, no `typescript-eslint`), `absent` (the search ran, no config) or `unknown` (the directories could not be read).
5. `strict`: `Grep` the nearest `tsconfig.json` for `"strict"`. When it is missing, `Read` the file named by `extends` once and `Grep` that file. The value is `on` for `"strict": true`, `off` for `"strict": false` or no `strict` key in either file, and `unknown` when no `tsconfig.json` could be read.
6. `compiler`: find `references/detect-and-review.md` with `Glob **/react-ts-review/**/references/detect-and-review.md`, then follow its truth table for the edited package. The value is `on`, `off` or `unknown`. When the file is not found, the value is `unknown`. This file holds no copy of the table.
7. Print one line, with every key and no others:

   `Detected: compiler=<on|off|unknown> msw=<present|absent|unknown> rtl=<present|absent|unknown> zod=<present|absent|unknown> vitest=<present|absent|unknown> eslint=<typescript-eslint|eslint|absent|unknown> strict=<on|off|unknown>`

## Using the values

- A question that needs a fact whose value is `unknown` asks the question and prescribes no library, removal or version.
- A practice that needs a package whose value is `absent` is not recommended. The finding states what the current code hides and leaves out the install step (for `msw=absent`: name what the hand mock hides, and do not suggest adding `msw`).
- `compiler=on` means a lens adds no hand-memoization advice and says why in one clause. `compiler=off` or `unknown` means a lens asks for a measurement first and prints `compiler unknown; measure before memoizing` when the value is `unknown`.
- Lint coverage: a finding is dropped as lint-covered only when the lint config names the rule explicitly (`Grep` for the rule name in the config file). When the config only extends a preset, print `lint config seen: <file>; rule coverage unknown` on the finding's `How verified:` line and keep the finding.
- Repo conventions, the user's `CLAUDE.md` and shared-layer rules outrank a lens. When a convention file bans a construct a lens would suggest (for example an `enum` keyword), the finding cites the convention file line and recommends the allowed form.
- A plan target has no changed paths. Run the steps from the repo root the caller passed; when no repo root was passed, print every value as `unknown`.
