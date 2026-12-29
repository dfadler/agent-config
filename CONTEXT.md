# Glossary

## Vite Plugin

A factory function that returns a plain object literal with a `name` field and
one or more lifecycle hook functions. The object extends Rolldown's plugin
interface, so a single plugin works for both the dev server and the production
build without modification. Vite adds its own exclusive hooks on top of
Rolldown's.

## Vite-Exclusive Hook

A hook that Vite calls but Rolldown ignores: `config`, `configResolved`,
`configureServer`, `configurePreviewServer`, `transformIndexHtml`, `hotUpdate`,
`closeServer`. These hooks interact with the dev server or HTML pipeline and have
no Rolldown equivalent.

## Rolldown Hook

A hook called by both Vite and Rolldown during the build pipeline: `resolveId`,
`load`, `transform`, `buildStart`, `buildEnd`, `generateBundle`, `closeBundle`.
These form the shared plugin interface that makes a Vite plugin reusable as a
plain Rolldown plugin.

## enforce

An optional property on a plugin object (`"pre"` | `"post"`) that controls the
plugin's position in the execution order relative to Vite's built-in plugins.
`"pre"` runs before Vite's core plugins; `"post"` runs after Vite's build
plugins. Omitting `enforce` places the plugin after Vite's core plugins.

## apply

An optional property on a plugin object (`"serve"` | `"build"`) that restricts
the plugin to the dev server or the production build only. Omitting `apply`
makes the plugin active in both modes.

## Environment (Vite 6+)

A build target (for example, `client` or `ssr`) that has its own module graph and
plugin hook invocations. Per-environment hooks run once per environment and expose
`this.environment`; global hooks run once for the entire server.

## HMR (Hot Module Replacement)

The mechanism by which Vite updates modules in the browser during development
without a full page reload. The server-side entry point for plugin authors is the
`hotUpdate` hook; the client-side API is `import.meta.hot`.

## peerDependency

A package listed in `peerDependencies` in a plugin's `package.json` that the
consuming project must provide. For Vite plugins, `"vite"` is declared as a peer
dependency with an explicit minimum version range (e.g., `">=7.0.0"`). A
lower-bounded range such as `>=7.0.0` already satisfies later Vite majors, so a
new major does not automatically require a range update — only update when the
new major is excluded by the existing range, or when the plugin adopts APIs
introduced in that major.

## Plugin Layer

A scoping concept for this plugin system. The general `vite` plugin (this repo,
`agent-config`) holds patterns valid for any Vite project. An organization-specific
layer (a separate, private repo) can extend it with conventions specific to that
organization's own monorepo.

## Discrimination State

What is known about whether an eval case can tell a run with the plugin from a
run without it. One of three: can-fail demonstrated (a free grader fails a
stored bad reply), cannot-fail demonstrated (every free grader passes the bad
reply, or the graders can pass on the prompt alone), or unproven (no bad reply,
or only graders that cannot run offline). Can-fail shows only that the case
rejects that one stored reply; whether the plugin arm beats the no-plugin arm
still takes the paid baseline (ADR 0002). A clean lint does not mean
"discriminates".

## Ceiling

A case scoring at or above one shared threshold in both arms, so the plugin
shows no delta. A ceiling case is either labelled (`smoke`, `probe`) and held
as such, or unlabelled and a defect in the case.

## Scout

An opt-in, report-only background companion that, during a working session,
looks for improvement opportunities in what the session touched and reports
them. It proposes and records; it never edits, publishes or approves, and a
scout note is never user consent.

## Target (scout)

One of the four areas the scout looks at: `skills`, `evals`, `docs`, `tests`.
Each target has its own gate, its own backoff count and at most one finding in a
note.

## Finding (scout)

One proposed change to one file under one target, identified by
`target:kind:subject`. It carries pointers to evidence, never quoted file text,
and moves through held, surfaced, then acted on or ignored; a held finding can
also expire. Findings are recorded in the scout ledger.

## Sub-agent

A child agent that a parent agent starts to do one bounded piece of work. It
returns a compact result to the parent, either inside the turn that started it
or, when it runs in the background, after that turn. The user does not see it as
a session of its own.

## Sub-session

A child that a parent starts as a session of its own, so the user can open,
steer or stop it. Its tool output stays out of the parent's context, and it
reports back after the parent's turn, when its own turn ends. Ending a turn is
not itself a report: a sub-session that goes idle without the requested reply
is incomplete, and a reply is its report, not proof. A host that cannot start
sessions falls back to a sub-agent.

## Fork

A child or copy that starts with the parent's conversation instead of a brief
alone. The word does not say where it runs: a fork can be a sub-agent or a
sub-session. A command-line transcript copy (`--fork-session`, `/branch`,
`/fork`) is also called a fork, but nothing in it reports back on its own.
