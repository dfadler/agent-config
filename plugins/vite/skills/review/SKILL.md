---
name: review
description: |
  Review a Vite plugin against conventions: checks for deprecated hooks,
  missing required fields, incorrect enforce/apply usage, peerDependency ranges,
  and SSR awareness gaps. Use when asked to review an existing Vite plugin file
  or a diff that touches a plugin.
metadata:
  version: "1.0.0"
---

# Review a Vite Plugin

## Contract

- **Input:** a Vite plugin file, or a diff that touches one.
- **Output:** findings against the checklist below, each with a file path and line
  number; checklist items that don't apply are skipped.
- **Does not:** edit the plugin.

Work through each checklist item. Report every finding with the file path and
line number. Skip items that don't apply to the plugin under review.

## 1. Migration opportunities

- [ ] `handleHotUpdate` present — report no finding for the hook itself. Vite
  [plans to deprecate it in a future major](https://vite.dev/changes/hotupdate-hook)
  and advises plugins to stay on it until then. Recommend `hotUpdate` (Vite 6+) only
  when the plugin needs per-environment handling or `create`/`delete` events: it
  receives `HotUpdateOptions` (with `type: 'create' | 'update' | 'delete'`) and
  exposes `this.environment`.
- [ ] `transformWithEsbuild` imported or called in a project using rolldown-vite or
  Vite 8+ — flag for migration to `transformWithOxc`: Vite 8
  [deprecates `transformWithEsbuild`](https://vite.dev/guide/migration). On standard
  Vite 7 (not rolldown-vite) report no finding, unless the plugin's `vite` peer range also
  admits Vite 8 and `esbuild` is not declared: Vite 8 makes `esbuild` an optional dependency,
  so the plugin must bring it; `transformWithOxc` requires Rolldown-powered Vite (rolldown-vite
  package or Vite 8+).

## 2. Required fields

- [ ] Plugin object has a `name` field in `kebab-case`.
- [ ] Plugin is exported from a factory function (not a class, not a plain object
  at module scope).

## 3. Return type

- [ ] Return type is `Plugin`, `PluginOption`, or the project's local `VitePlugin`
  alias — all imported from `vite`. Raw `object` or `any` return types are wrong.

## 4. `enforce` usage

- [ ] `enforce` is present only when ordering relative to Vite core plugins is
  genuinely needed. Challenge any `enforce` that lacks a comment explaining why.
- [ ] `enforce: 'pre'` is only used for transforms that must see raw source before
  Vite's own transforms run (custom JSX, alias injection, etc.).
- [ ] `enforce: 'post'` is only used when the plugin must run after all other
  plugins and Vite's own build plugins.

## 5. `apply` usage

- [ ] `apply` is only present when the plugin must be entirely excluded from one
  mode. If the plugin uses `if (env.mode === 'development')` guards internally,
  `apply` is probably unnecessary.

## 6. `transform` hook correctness

- [ ] Returns `null` (not `undefined`, not the original `code`) for files the
  plugin doesn't handle. Returning the original code causes a no-op transform
  but still goes through sourcemap chain processing.
- [ ] Returns `{ code, map }` (not bare `code`) when a sourcemap should be
  preserved. Returning a bare string drops the original sourcemap.
- [ ] Guards on file extension or path before processing: avoids accidentally
  transforming node_modules or asset files.

## 7. `configureServer` / `configurePreviewServer` hooks

- [ ] If the plugin needs to run middleware **after** Vite's internal middleware,
  it returns a function from `configureServer` rather than registering middleware
  directly.
- [ ] Servers are not stored in module-level state without cleanup — store on the
  plugin closure scope or clean up in `closeServer`.

## 8. SSR awareness

- [ ] `transform`, `load`, and `resolveId` hooks that should not run during SSR
  check `options?.ssr` and return `null`/skip accordingly.
- [ ] Plugins that inject client-side-only code (event listeners, DOM APIs) guard
  against SSR execution.

## 9. `generateBundle` hook

- [ ] The hook mutates `bundle` in place. Flag a hook that **only** returns a value
  without mutating `bundle` — the return value is ignored and the intended change
  never lands. A return expression alongside in-place mutations is fine.
- [ ] Uses `this.emitFile` to add new files rather than directly assigning invalid
  output shapes to `bundle` keys.

## 10. `peerDependencies` (for publishable plugins)

- [ ] `peerDependencies` declares `"vite"` with an explicit minimum version range
  (e.g., `">=7.0.0"`) rather than `"*"`.
- [ ] The declared range matches what the plugin actually requires. If the plugin
  uses Environment API hooks (`configEnvironment`, `hotUpdate`, `this.environment`),
  the minimum is Vite 6. If it uses `transformWithOxc`, the minimum is Vite 8
  (rolldown-vite or Vite 8+).
- [ ] When a new Vite major ships, check whether the existing range already includes
  it (e.g., `>=7.0.0` already satisfies Vite 8). Run `vite:peer-deps` only when the
  range excludes the new major or the plugin adopts APIs from that major.

## 11. HMR hook

- [ ] If the hook uses `hotUpdate`: when filtering modules, returns the filtered
  array (or empty array to suppress HMR), not `undefined`.
- [ ] If the hook uses `hotUpdate`: accesses `this.environment` rather than a
  global server reference.
