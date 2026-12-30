## Vite Plugin Authoring

When writing, editing, or reviewing any Vite plugin — a file in `src/vite/plugins/`,
`vite.config.ts`, or any TypeScript/JavaScript file that returns an object with a
`name` field and Vite hooks — apply these rules without being asked:

**Hot-update hook:** Use `handleHotUpdate` for custom HMR handling. Vite
[plans to deprecate it in a future major](https://vite.dev/changes/hotupdate-hook)
and advises plugins to stay on it until then. Use `hotUpdate` (Vite 6+) only when
the plugin needs per-environment handling or `create`/`delete` events: it receives
`HotUpdateOptions` (with `type: 'create' | 'update' | 'delete'`), is called once per
environment, and exposes `this.environment`.

**Transform helper:** On Vite 8+ or rolldown-vite, use `transformWithOxc`: Vite 8
[deprecates `transformWithEsbuild`](https://vite.dev/guide/migration). On standard
Vite 7 (not rolldown-vite), `transformWithEsbuild` is the supported call.

**Plugin structure:** A factory function returning a plain object literal with a
`name` field. Never a class. Return type: `Plugin`, `PluginOption`, or the
project's `VitePlugin` alias, all imported from `vite`.

**`transform` hook:** Return explicit `null` (not `undefined`) for files the plugin
does not handle. Return `{ code, map }` (not bare `code`) to preserve sourcemaps.

For full authoring guidance, load `vite:scaffold`. To review a plugin, load
`vite:review`. To generate tests, load `vite:test`.
