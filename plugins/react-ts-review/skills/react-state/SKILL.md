---
name: react-state
description: |
  Load when writing or editing a React component (.tsx) or React hook (.ts or .tsx), and when reviewing a
  component diff for state the component derives or places in the wrong scope, such as
  mirrored state in effects, boolean status flags, hand-written memoization or state
  placed too high. Returns edits (write mode) or findings (review mode). Not for stale closures, effect cleanup or raw button/dialog markup
  (accessibility-skills) or Storybook story shape (storybook-usage).
metadata:
  version: "0.1.0"
---

# React state

## Contract

- **Input:** a `.tsx` or `.ts` file, or a component diff.
- **Output:** edited code (write mode) or one line per finding (review mode), after the `Detected:` line.
- **Does not:** restyle, add libraries, or touch tests.

Ids in parentheses are documented positions from second-hand sources, not the
authors' own review. Marks: `C` contested, `D` dated, `S` soft default, `T` thin
evidence. A finding whose only support is a `C` or `D` id is a `note`; `S` or `T`
caps at `concern`.

## Procedure

1. Ensure detection ran. Open `references/detect-and-review.md` and follow its
   detection commands and truth table. Print as the first line:
   `Detected: react <version|unknown>; compiler: on|off|unknown (<signal, file or reason>); compiler lint rules: on|off|unknown`.
2. Write mode, for a component or hook:
   - Derive a value from props or other state instead of mirroring it with an effect (DODDS-052).
   - Reset state by changing `key` instead of an effect that syncs props to state (DODDS-061). That id is dated (D), and the position holds for hooks.
   - Model async state as one status union or a reducer, with convenience booleans derived (DODDS-051; POCOCK-092 for the union form). A repo rule that bans `enum` means a union of string literals; cite POCOCK-037 (S) only as "categorical state, not the `enum` keyword", never to a repo that bans enums.
   - Keep state at the lowest common owner of its readers before reaching for memoization (DODDS-054).
   - Move computation out of an effect into a pure, typed function that takes its inputs as arguments (LONSDORF-012, LONSDORF-014).
   - Before adding a spinner, name the slow call or render in one clause. If a spinner stays, delay it and set a minimum display time, using the repo's existing values. Reserve space for late content (DODDS-068, DODDS-069).
3. Memoization follows the detected `compiler` value:
   - `compiler: on` (only when the configuration applies to the edited file, per the truth table): write new code without `useMemo`, `useCallback` or `React.memo`, and say why in one clause.
   - `compiler: off` or `unknown`: add none without a stated measured cost or a dependency that needs stable identity (DODDS-059). With `unknown`, print `compiler unknown; measure before memoizing`.
   - Two disputes exist. DODDS-059 and TAN-103 (S) disagree on memoization defaults, and the detected `compiler` value settles that one. POCOCK-035 (C) and DODDS-054 disagree on where state lives, and `grep -rn <stateName>` settles that one: one reader keeps the state local, two or more readers lift it to their lowest common owner. Print the disagreement only when a finding rests on it.
4. When compiler lint rules are `on`, drop findings that duplicate a lint diagnostic. React documents that ["React Compiler diagnostics are automatically surfaced by this ESLint plugin"](https://react.dev/reference/eslint-plugin-react-hooks).
5. Review mode: print one line per finding in the format in `references/detect-and-review.md`. Zero findings is a valid result; a clean component produces none.
6. Finish with the diff or the finding list, the `Detected:` line, and a `Not run: typecheck` line when typecheck was not run.
