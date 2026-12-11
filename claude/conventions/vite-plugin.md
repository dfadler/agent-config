## Vite Plugin Authoring

When writing or editing a Vite plugin (a file in `src/vite/plugins/`, `vite.config.ts`, or
any file returning an object with a `name` field and Vite hooks), apply without being asked:

- Never use `handleHotUpdate` (deprecated in Vite 5; use `hotUpdate`) or
  `transformWithEsbuild` (deprecated in Vite 7; use `transformWithOxc`).
- Write a factory function returning an object literal with a `name`, never a class.
- `transform` returns explicit `null` for files it skips and `{ code, map }`, not bare `code`.

Load `vite:scaffold` to write a plugin, `vite:review` to review one, `vite:test` for tests.
