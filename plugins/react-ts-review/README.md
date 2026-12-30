# react-ts-review plugin for Claude Code

A skill for the state decisions in React components and hooks. It detects at run
time whether the React Compiler and its lint rules are on, then writes or reviews
code to match.

## Skills

| Skill | Trigger |
|-------|---------|
| `react-ts-review:react-state` | Writing or editing a `.tsx` component or a React hook (`.ts` or `.tsx`); reviewing a component diff for mirrored state, boolean status flags, hand-written memoization or state placed too high |

`react-state` does not cover stale closures, effect cleanup or raw button and
dialog markup (use `accessibility-skills`), or Storybook story shape (use
`storybook-usage`).

## What it decides

| Question | Rule |
|----------|------|
| Can the value be computed from props or other state? | Derive it; do not copy it into state with an effect |
| Several booleans for one async operation? | One status union or reducer |
| Where does the state live? | At the lowest common owner of its readers |
| Add `useMemo`, `useCallback` or `React.memo`? | Only after detection: not when the compiler is on; when it is off or unknown, only with a measured cost or a need for stable identity |

## Detection

The first line of every response reports what the skill found, for example
`Detected: react 19.1; compiler: off (no signal in vite.config.ts); compiler lint rules: unknown`.
The signals and the truth table live in
`skills/react-state/references/detect-and-review.md`.

## Evidence and disagreements

The rules rest on documented positions of several React and TypeScript authors,
cited by principle id in the skill. Two disputes are printed rather than settled:
hand memoization versus trusting the compiler, and local state versus central
reducers. Detection decides the first; the number of components that read the
state decides the second. Positions that are contested, dated or thinly sourced
carry a mark and are reported as notes or concerns, not objections.

## Used by

The `programmer-lenses` plugin reads the same reference file to decide whether
the compiler is on, so there is one copy of the truth table.
