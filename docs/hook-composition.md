# Hook composition protocol

This document describes how `worktree-core`'s hooks are designed to
compose with hooks from other plugins without
producing collisions or conflicting behavior, and how `setup.sh`/`teardown.sh`
edit the shared config files those hooks are registered in without clobbering
configuration other tools own. Hooks are TypeScript run by `node`; `setup.sh`/`teardown.sh` are
bootstrap bash by design (they run before Node is guaranteed).

## The contract: hooks are additive

Every hook in this plugin is **additive, not exclusive**. A hook does its
specific job and exits; it never assumes it is the only hook registered for
that event, and it never tries to suppress or shortcut hooks from other
plugins. Claude Code runs all matching hooks for an event **in parallel** and merges
their results after they finish. Each hook is responsible only for its own
domain.

## Off by default: opt-in protocol

Every hook is **off by default** — it does nothing at all until a project
explicitly turns it on. This matters because the plugin can be enabled in any
repo, including ones the user doesn't fully control the conventions for (e.g.
a work repo at a new job); the plugin's own worktree workflow should never be
silently forced on a project that hasn't asked for it.

Each hook honors two independent enable signals, checked at two different
scopes:

| Scope | Mechanism |
|---|---|
| Session-level | Env var set before launching `claude` |
| Project-level | Key in the project's `.claude/settings.json` |

Each hook checks its signal near the top of the script, before doing any real
work, and exits 0 immediately (no output, no side effect) unless a signal
explicitly turns it on. Exit 0 with nothing configured means "no opinion" —
the hook did not run at all.

The three `worktree-core` hooks below share one mechanism for this: each
calls `resolveEnableMode(ctx, { envVar, fromSettings, fallback, valid })`
in `plugins/worktree-core/scripts/ts/worktree-hook-lib.ts`, which resolves env var override → settings.json
value → default, validating against the hook's own `valid` list. See that
function's own doc comment for the exact
precedence and validation rules — this table documents only the values each
hook passes in, not the mechanism itself.

### Enable/disable signals by hook

| Hook | Event | Env var | settings.json key | Default |
|---|---|---|---|---|
| `require-worktree-hook.ts` | `PreToolUse` (Edit/Write) | `WORKTREE_ENFORCE=block\|warn\|off` | `worktree.enforce: "block"\|"warn"\|"off"` | off (no block, no warn) |
| `commit-branch-guard-hook.ts` | `PreToolUse` (Bash) | `WORKTREE_COMMIT_GUARD=ask\|off` | `worktree.commitGuard: "ask"\|"off"` | ask. Prompts (never blocks) before `git commit` when the branch is the default, or when the main checkout's branch is already ahead of the default; silent in a linked worktree on its own branch and on a detached HEAD. Fails open |
| `prune-merged-worktrees-hook.ts` | `SessionStart` | `WORKTREE_AUTO_PRUNE=on\|off` | `worktree.autoPrune: true\|false` | on for `setup.sh` installs: seeded to `true` only when the key is absent, so a user's value wins; with `--skip=worktree-core` it is not written and the hook itself is not installed (`plan_hooks` deregisters it). The hook reads the project `.claude/settings.json`, then `~/.claude/settings.json` |
| `check-worktree-symlinks-hook.ts` | `SessionStart` | `WORKTREE_SYMLINK_CHECK=on\|off` | `worktree.symlinkCheck: "on"\|"off"` | off (skipped entirely) |
| `memory-hygiene-stop-hook.ts` | `Stop` | `MEMORY_HYGIENE_REMINDER=on\|off` | `env.MEMORY_HYGIENE_REMINDER: "on"` (settings.json's built-in `env` key — no bespoke key; see below) | off (skipped entirely) |
| `incident-nudge-hook.ts` | `UserPromptSubmit` + `Stop` | `COLLAB_RETRO_NUDGE=on\|off` | `env.COLLAB_RETRO_NUDGE: "on"` | off (skipped entirely). Log-only: a frustration phrase appends one line to a per-session pending file; `Stop` offers a retro at most once per session |
| `scratch-guard-hook.ts` | `PreToolUse` (Edit/Write) | `SCRATCH_GUARD=warn\|block\|off` | `env.SCRATCH_GUARD: "block"` (settings.json's built-in `env` key; recommended, applies however `claude` was launched) | warn (advisory context, no block). Unlike the others it is on by default: it only warns, and only for writes into a system temp directory outside the session scratchpad |
| `read-guard-hook.ts` | `PreToolUse` (Read/Grep/Glob/Bash) | `READ_GUARD=ask\|deny\|off` | `env.READ_GUARD: "deny"`; directories live in `~/.claude/read-guard.json` (`{"directories": ["~/secrets"]}`, override with `READ_GUARD_CONFIG`) | ask, but the plugin is opt-in: `./setup.sh --include=read-guard` installs it (see `docs/setup.md`). Silent when the config file is absent; an invalid config asks. Paths are resolved through `..` and symlinks. Hook schema per the [hooks docs](https://code.claude.com/docs/en/hooks) (`permissionDecision` ask/deny; deny > ask > allow across hooks, and deny/ask rules still apply). **Cannot catch** in `Bash`: `$(...)`, backticks, shell variables other than `$HOME`, globs that start above the protected directory, or reads done by a program the command runs. For a hard guarantee add `permissions.deny` `Read(...)` rules and the sandbox filesystem deny list. Whether subagent tool calls also run this hook is unverified |

`protected-remote-hook.ts` (`gh-publish-guide`, `PreToolUse` Bash) is registered by `setup.sh` too. It asks, never denies, before `gh pr create`/`gh issue create`/`gh issue comment`/`git push` aimed at an owner other than `origin`'s; env vars `GH_PROTECTED_REMOTE_OVERRIDE=1` (skip) and `GH_PROTECTED_REMOTE_ALLOW=owner,...` (extra owners), best set under settings.json's `env` key (user scope for `ALLOW`; see [env vars in settings files](https://code.claude.com/docs/en/env-vars.md)). Input fields (`tool_input.command`, `cwd`) per the [hooks docs](https://code.claude.com/docs/en/hooks).

`decision-gate-hook.ts` (`decision-gate`, `PreToolUse` `ExitPlanMode|Bash`) asks, never denies, before a plan is presented or a `gh issue create`/`gh pr create` command runs, when the plan or body states a capability, limit or default ("the limit is N", "the default is Z", two or more "X supports Y") with no source cue (URL, "docs", `file:line`, "verified", ...) and no "unverified" marker. Heuristic regexes, so it is deliberately narrow: the false-positive budget is at most about 1 ask in 20 ordinary plans or bodies (0 of 120 recent PR and issue bodies of this repo matched when measured; `node plugins/decision-gate/scripts/ts/decision-gate-hook.ts --scan <file>...` reruns that check). On by default because it only asks. Turn it off with `DECISION_GATE=off` (best under settings.json's `env` key); the per-hook gating helper of #1151 will add `hook/decision-gate/decision-gate-hook` once it lands. Input fields (`tool_input.plan`, `tool_input.command`) per the [hooks docs](https://code.claude.com/docs/en/hooks).

`concern-check-hook.ts` (`decision-gate`, `UserPromptSubmit`) adds a reminder as `additionalContext`, never a block, when the prompt doubts a claim or names a worry ("are we sure", "how do you know", "is that true", "I'm worried", "doesn't that break"): answer from evidence gathered this turn, not from memory. Plain questions do not match: about 10% of real prompts are question-shaped, and a hook cannot tell a lookup from a request. Prompts over 600 characters are skipped. False-positive budget: at most about 1 reminder in 100 prompts (17 of 8,672 real prompts matched when measured; `node plugins/decision-gate/scripts/ts/concern-check-hook.ts --scan <prompts.json>` reruns that on a JSON array of strings). On by default because it only adds context. Turn it off with `CONCERN_CHECK=off` (best under settings.json's `env` key). Event fields per the [hooks docs](https://code.claude.com/docs/en/hooks).

`memory-hygiene-stop-hook.ts` belongs to a different plugin (`memory-hygiene`,
not `worktree-core`) and does not use the worktree hook lib — it hand-rolls its
own on/off check. `Stop` fires once per turn, not once per session
([hooks docs](https://code.claude.com/docs/en/hooks#stop)), so the hook
throttles itself to at most one reminder per session (a marker file keyed on
`session_id`) and only fires when `git status` shows uncommitted changes —
see the script's own header for the full reasoning and known gaps. It has no
project-settings key of its own because the CLI's own settings validation
rejects unrecognized top-level keys (confirmed while building this hook — a
`memoryHygiene.reminder` key was refused as "Unrecognized field");
project-level opt-in instead sets the env var through settings.json's own
`env` field.

The `worktree-core` hooks run as `node <script>.ts` in exec form (`"command":
"node", "args": [...]`; [hooks docs](https://code.claude.com/docs/en/hooks)).
`require-worktree-hook` is a guard: an internal failure exits 2 (blocks) so a
crashed guard cannot silently stop enforcing. The two `SessionStart` hooks are
informational and fail open (exit 0).

For `require-worktree-hook.ts`, `warn` is a middle ground: it prints an
advisory instead of blocking (see the hook script's own header for the full
mode table). It only guards `tool_input.file_path` values inside the checkout
(symlinks and `..` resolved); a path outside it, such as memory files or the
scratchpad, passes, and a missing or relative path is still guarded. For the other two, `off` isn't a distinct third state from the
default — an explicit `off`/`false` still means "don't run", same as leaving
it unconfigured; `prune-merged-worktrees-hook.ts`'s lighter "nudge, don't
act" mode (its `--hook` flag) is reached via the env var's or settings'
`0`/`false`/`no`/`off` values specifically, distinct from leaving the signal
unset entirely (which skips the prune script altogether — see that hook's
own header for why "unconfigured" and "off" are different outcomes there).

`prune-merged-worktrees-hook.ts` also reads one settings.json key that isn't
an on/off signal at all and so isn't in the table above:
`worktree.autoPruneCruftMarkers`, an array of `{"path", "beginMarker",
"endMarker"}` entries naming tracked files some tool regenerates a
marker-delimited block into (see the prune script's own header and
`SKILL.md` for the full mechanism). `endMarker` is required — an entry
missing it is silently ignored rather than falling back to "everything from
`beginMarker` to EOF." It's read via `read_cruft_markers` directly, not
`resolve_enable_mode` — there's no on/off state to resolve, only "which
files, if any." Empty/absent by default, and inert unless `autoPrune` is
also on.

### Turning a hook on per project via settings.json

```json
{
  "worktree": {
    "enforce": "block",
    "autoPrune": true,
    "autoPruneCruftMarkers": [
      {
        "path": "CLAUDE.md",
        "beginMarker": "<!-- BEGIN:some-marker -->",
        "endMarker": "<!-- END:some-marker -->"
      }
    ],
    "symlinkCheck": "on"
  }
}
```

The settings.json key takes precedence over the default; the env var takes
precedence over settings.json when both are set (env var wins for
session-level overrides).

### Turning a hook on per session via env var

```bash
WORKTREE_ENFORCE=block claude   # enforce worktree usage for this session only
```

## `setup.sh`/`teardown.sh`: never clobber configuration they don't own

The hooks above get registered into `~/.claude/settings.json`, a file other
tools also write to directly — for example `rtk init -g` (the `rtk-ai` CLI)
adds its own `PreToolUse`/`Bash` hook there. `setup.sh` and `teardown.sh`
never rewrite that file, `~/.claude/CLAUDE.md`, or the symlink directories
wholesale; each editor only touches the slice of a shared file it can prove
it owns, identified by an explicit marker:

| Shared location | Ownership marker | Where |
|---|---|---|
| `~/.claude/settings.json` (`hooks.<EVENT>`) | Exact `command` + `args` match (exec form `node` + path; the earlier shell-form `node "path"` and the retired `.sh` are matched too, for migration) against this repo's own hook table (`scripts/plugin-hooks.tsv`, shared by bash and TypeScript) | `ensure_hook_registered`/`ensure_hook_deregistered`/`migrate_hook_to_exec_form` in `scripts/settings-lib.sh`; `deregisterHook` in `scripts/ts/hook-settings.ts` (`teardown`) |
| `~/.claude/CLAUDE.md` | `MANAGED_BEGIN`/`MANAGED_END` marker pair | `ensure_claude_md_includes()` (`setup.sh`), `restoreClaudeMd()` (`scripts/ts/teardown.ts`) |
| `~/.claude/CLAUDE.personal.md` (empty placeholder) | `.setup-managed` sidecar file | `migrate_personal_claude_md()` (`setup.sh`), checked in `restoreClaudeMd()` (`scripts/ts/teardown.ts`) |
| `~/.claude/{commands,skills,agents}/*` | Resolved symlink target falls under this repo's root | `link()`/`prune_stale_plugin_links()` (`setup.sh`), `unlinkIfOwned`/`unlinkDirContents` (`scripts/ts/teardown.ts`) |

Concretely for `settings.json`: `ensure_hook_registered` only appends a new
entry under `hooks.<EVENT>`, and `ensure_hook_deregistered` only removes
entries whose `command` exactly matches one of this repo's own hook commands.
Neither function ever inspects or touches an entry it doesn't recognize —
so a hook added by `rtk`, another skills-dir plugin, or hand-edited settings
survives `./setup.sh`/`./teardown.sh` runs untouched. The same rule applies
to `CLAUDE.md`: content outside the managed markers (a user's own notes, or
another tool's own append) is preserved verbatim on every re-run, and to the
symlink directories: a real file or a symlink pointing outside this repo is
left alone with a warning rather than replaced.

## `worktree-core` is standalone

`plugins/worktree-core/` ships the worktree-usage skill plus these three hooks and
nothing else. It declares no `"dependencies"` on other plugins and no other plugin
calls into it, so enabling or skipping it (`./setup.sh --skip=worktree-core`) never
affects anything else. It is the only plugin registering these hooks, so there is no
double-firing to guard against.

## Guidance for authors of other plugins

If your plugin ships hooks for `PreToolUse` (Edit/Write) or `SessionStart`,
follow the same pattern:

1. **Default to off.** A hook should do nothing — no side effect, no output —
   until the project or session explicitly turns it on. Pick a distinctive
   env var name for your plugin (e.g. `MY_PLUGIN_HOOK=on`) and a
   project-level key in `.claude/settings.json`; check both near the top of
   the script and exit 0 immediately when neither opts in.

2. **Exit 0 to pass, exit 2 with stderr to block.** Exit 0 means "proceed".
   To block, a `PreToolUse` hook must exit **2** and write its message to
   **stderr** — that is the only exit code the official docs describe as
   reliably blocking without printing JSON. Exit 1 (or any other non-zero
   code) with plain-text stdout is a *non-blocking* error: Claude Code shows
   a `<hook name> hook error` notice, but the tool call still proceeds. See
   the "Exit code 2" and "Other exit codes" sections of
   https://code.claude.com/docs/en/hooks. Never exit non-zero just because
   another hook's work is already done.

3. **Don't try to detect or suppress other plugins' hooks.** Assume they
   are running concurrently. If two hooks both check the same condition
   independently, they will produce at most duplicated advisory output — that
   is preferable to a brittle detection mechanism.

4. **Document your enable signal** so projects can configure it in
   `.claude/settings.json`.
