# Detection and review format for react-state

Open this file for detection and for review mode. The `programmer-lenses`
runner also reads it for the compiler value. Detection is read-only.

## Detection commands

Check the package nearest the edited file, then the repo root, then
`pnpm-workspace.yaml` catalog entries.

1. React version: `grep -E '"react"' <package.json>`; the value is `unknown` when absent.
2. Dependency: `grep -n "babel-plugin-react-compiler" <package.json> pnpm-workspace.yaml`.
3. Config signals: `grep -nE "babel-plugin-react-compiler|reactCompilerPreset|reactCompiler|compilationMode" <vite|babel|next|rspack|rsbuild config files>` and check whether `@rolldown/plugin-babel` or `vite-plugin-babel` lists the plugin.
4. Opt-outs: `grep -n "use no memo" <edited file>` and `grep -n "compilationMode" <config>`.
5. Built output: `grep -rl "react/compiler-runtime" <build output directory, when present>`.
6. Lint rules: `grep -nE "eslint-plugin-react-hooks|recommended-latest" <ESLint config>`.

## Truth table for `compiler`

| Dependency `babel-plugin-react-compiler` | Config references it (`babel-plugin-react-compiler`, `reactCompilerPreset`, a truthy `reactCompiler` key, or `@rolldown/plugin-babel` or `vite-plugin-babel` listing it) | Other | compiler |
|---|---|---|---|
| yes | yes | `compilationMode: 'annotation'` or `"use no memo"` in the edited file | `unknown` (print the reason) |
| yes | yes | the configuration applies to the edited file (no Babel `include`, `exclude`, `test` or override scope, or the edited file matches it) | `on` |
| yes | yes | an override scopes the plugin to other paths and the edited file is outside it, or applicability cannot be established | `unknown` (print the reason) |
| no | yes (Next.js `reactCompiler` key) | | `on` |
| yes | no | | `unknown` (installed, config not found) |
| no | no | built output imports `react/compiler-runtime` | `on` |
| no | no | a bundler config (vite, babel, next, rspack, rsbuild, metro) was read and holds none of the signals | `off` |
| no | no | no bundler config readable | `unknown` |

The `on` rows need the configuration to reach the edited file; a scope that excludes it or cannot be resolved gives `unknown`. A Next.js `reactCompiler: false` is not a signal. The annotation and `"use no memo"` opt-outs make `compiler` `unknown` in every row that would otherwise give `on`.

`compiler lint rules` is separate: `on` when `eslint-plugin-react-hooks` is present with the `recommended-latest` preset in the ESLint config; `off` when an ESLint config was read and has neither; `unknown` when no ESLint config was readable. Lint rules `on` does not mean the compiler is `on`. A preset name that `Read` cannot expand gives `unknown`.

## Review line format

```
<path>:<line> <smell> -> <smaller fix> (<ID> [mark])
```

Example: `<path>/<Component>.tsx:42 useEffect copies props.items into filtered state -> compute filtered during render (DODDS-052)`

- Print the mark after the id when the id carries one (`DODDS-061 D`) and apply the cap from the SKILL.md marks paragraph.
- When the compiler is `unknown`, a memoization finding prints `compiler unknown; measure before memoizing` and asks for a measurement instead of removing the hook.
- End with a count line: `findings: n`.

## Sources for the detection signals

- React Compiler installation (package, Vite preset, `recommended-latest`, `"use no memo"`, `react/compiler-runtime`): https://react.dev/learn/react-compiler/installation
- Next.js `reactCompiler` key and `compilationMode: 'annotation'`: https://nextjs.org/docs/app/api-reference/config/next-config-js/reactCompiler
- Expo, Rspack and Rsbuild: read each tool's own compiler documentation; Webpack has no official instructions on the React page.
