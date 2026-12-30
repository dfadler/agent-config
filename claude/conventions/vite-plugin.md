## Vite Plugin Authoring

When writing, editing or reviewing a Vite plugin (a file in `src/vite/plugins/`, `vite.config.ts`, or
any file returning an object with a `name` field and Vite hooks), apply without being asked:

- Use `handleHotUpdate` for custom HMR; use `hotUpdate` (Vite 6+) only for per-environment
  handling or `create`/`delete` events
  ([Vite's deprecation plan](https://vite.dev/changes/hotupdate-hook)).
- On Vite 8+ or rolldown-vite use `transformWithOxc`; on standard Vite 7 use
  `transformWithEsbuild`, and declare `esbuild` as a `peerDependency` if the plugin's
  `vite` peer range also admits Vite 8 ([Vite 8 migration guide](https://vite.dev/guide/migration)).
- Write a factory function returning an object literal with a `name`, never a class.
- `transform` returns explicit `null` for files it skips and `{ code, map }`, not bare `code`.

Load `vite:scaffold` to write a plugin, `vite:review` to review one, `vite:test` for tests.
