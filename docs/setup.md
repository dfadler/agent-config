# Setup, subset installs, and removal

How `setup.sh`/`teardown.sh` link this repo into `~/.claude`, how to install
only part of it, and the two optional runtime pieces (`pyte`, the Aikido Safe
Chain permission rule) setup can wire up for you.

## Setup on a new machine

```bash
git clone git@github.com:dfadler/agent-config.git ~/Development/agent-config
~/Development/agent-config/setup.sh
```

`setup.sh` generates `~/.claude/CLAUDE.md`'s managed section (`@include`-ing
`claude/CLAUDE.md` plus the default set from `claude/conventions/DEFAULT_ENABLED`),
symlinks the contents of `claude/commands/`, and links each directory under `plugins/`
that contains a `.claude-plugin/plugin.json` file into `~/.claude/skills/<name>` in
one pass. It's idempotent — re-run it any time after pulling to pick up new entries.
It only takes over a target this repo already owns, or a symlink that's already broken;
a real file, or a live symlink pointing anywhere else, is reported and left alone. That
matters most for `~/.claude/skills/`, since that directory is shared with every other
skills-dir plugin.

It also removes links this repo made that are no longer canonical: the per-entry skill
and agent symlinks older versions created (which would load the same skills twice
alongside the plugin), and the link under the plugin's old `generic-tools` name, which
the rename would otherwise leave dangling. Anything under `~/.claude/{skills,agents}`
pointing into this repo's `plugins/` that isn't the current plugin link is stale by
definition; links pointing anywhere else are left alone.

### Upgrading and repairing

```bash
~/Development/agent-config/upgrade.sh          # git pull --ff-only, ./setup.sh, ./doctor.sh --fix
~/Development/agent-config/upgrade.sh --plan   # setup --plan + report-only doctor; no pull
```

`upgrade.sh` refuses unless the checkout is on `main`, clean, and can fast-forward, and
stops at the first failing step. Setup only links and registers; `./doctor.sh --fix` is
where repairs live (`setup.sh --fix` still forwards to it). Besides the companion checks,
doctor finds dangling leftovers of this install: hook commands in
`~/.claude/settings.json` whose script no longer exists (only paths under
`~/.claude/skills`, `~/.claude/commands` or this repo; other tools' hooks are never
touched) and dangling symlinks in `~/.claude/skills` and `~/.claude/commands` pointing
into this repo. Without `--fix` it only reports; with `--fix` it backs up
`settings.json` to `settings.json.bak-<timestamp>`, then removes each one and prints it.
It also flags dangling `@<path>` includes in `~/.claude/CLAUDE.md` and `CLAUDE.personal.md`
(e.g. conventions since converted to skills): `--fix` backs the file up to
`<file>.bak-<timestamp>` and removes only lines pointing into this repo's `claude/` tree;
other missing includes are only warned about.
Hooks are registered in exec form (`"command": "node", "args": [path]`, no shell quoting;
[hooks docs](https://code.claude.com/docs/en/hooks#exec-form-and-shell-form)). Setup
rewrites an earlier shell-form `node "path"` entry in place on its next run; doctor reports
any that remain and `--fix` migrates them. `teardown.sh` removes every form.
Setup also runs `git config core.hooksPath scripts/hooks` for this checkout (the
`pii-cleanup` pre-commit hook), only when the value is unset and not with
`--skip=pii-cleanup`. Doctor reports it, `--fix` sets it when unset, and neither ever
overwrites a different value. It is written to the shared `.git/config`, so it covers
every worktree of the checkout.

Doctor also reports (never deletes) a leftover `humanizer` skill (`~/.claude/skills/humanizer`,
`~/.agents/skills/humanizer`), which the `unslop` plugin replaces, and prints the removal
commands. `--fix` does not remove it: it is a global install that other projects may use.

Run from inside a project, doctor also reports (never edits) that project's
`.claude/settings.local.json` allow rules that are too broad (`git push|stash|checkout *`,
`gh pr merge *`), name a package manager the lockfile says is unused, point at a vanished
path or are one-off literals, and the worktree count, disk use and `worktree.autoPrune`
state under `.claude/worktrees`, listing any worktree that is locked, named `keep` or holds
gitignored content (the prune hook's rules). Only the current project is checked.

Two more report-only checks cover the TypeScript tooling. The Node check compares the `node`
on PATH with `package.json` `engines.node` (the repo's one Node floor) and warns when it is older:
the scripts under `plugins/*/scripts/ts/` may then silently do nothing (seen on 22.17: the
lint CLI and `run-evals.ts --help` printed nothing and exited 0; the cause is unverified).
It also notes that `.nvmrc` pins only the major version, so `nvm use` does not enforce the
floor. The eval-run check reports whether an allow rule matches `mcp__terminal__run_in_terminal` (the exact entry, `mcp__terminal` or `mcp__terminal__*`) in
`permissions.allow` in `~/.claude/settings.json`; without it agents may be unable to launch
eval runs through the terminal tool, and auto mode may deny the call. It prints the line to
add and never writes it: `--fix` does not touch permission rules, and allowing the tool lets
an agent run commands in your terminal, so the choice is yours. Neither check changes a bare
run's exit status.

See [`docs/plugin-loading.md`](./plugin-loading.md) for how the linked plugin
directory actually gets picked up by Claude Code and why its contents load
under the `<plugin>:<name>` namespace.

### Installing a subset of features

By default `setup.sh` installs everything — every slash command under `claude/commands/`
and every plugin under `plugins/` — the same all-or-nothing behavior it has always had.
Two flags narrow that, over the same flat namespace of feature names: a slash command's
basename (`adversarial-review`, from `claude/commands/adversarial-review.md`) or a
plugin's directory name (`worktree-core`, `accessibility-skills`, from
`plugins/`). `./setup.sh --list-features` prints the exact names available on this
checkout without linking anything. `./setup.sh --plan` (alias `--dry-run`) prints what
a run would do, one tab-separated action per line, without changing anything; the line
format is documented at the top of `scripts/setup-plan-lib.sh` (a `git-hooks-path` line
is the core.hooksPath step above).

To leave specific features out and keep everything else, pass `--skip` with a
comma-separated list:

```bash
./setup.sh --skip=adversarial-review,accessibility-skills
```

To install *only* specific features and leave everything else out, pass `--include`
instead:

```bash
./setup.sh --include=adversarial-review,worktree-core
```

After a run that used either flag, setup.sh prints the exact `./setup.sh --skip=...` or
`--include=...` command to reproduce it.

The two are opposite selections over the same names, so passing both in one run is
rejected with an error rather than guessing which one wins. Naming a plugin opts out (or
in) its skills, agents, and hooks together — a plugin is linked into `~/.claude/skills/`
as a single unit (see [`docs/plugin-loading.md`](./plugin-loading.md)), so there's no
finer-grained way to symlink only part of one.

For commands and plugins, neither flag is remembered across runs — it only applies to
the run it's passed on. Re-running plain `./setup.sh` relinks anything a previous
`--skip` or `--include` left out, and re-running with a *different* `--skip`/`--include`
list links or unlinks whatever the change affects. All directions are idempotent: a
repeated run with the same flags changes nothing.

**Conventions** are the third kind of feature (`--list-features` shows them). Those in
`claude/conventions/DEFAULT_ENABLED` are on by default; every other file in
`claude/conventions/` is opt-in. `./setup.sh --include=background-tasks` enables one and
is *additive*: a convention-only `--include` does not narrow commands and plugins. The
choice is saved in `~/.claude/agent-config.conventions` and reapplied by bare
`./setup.sh` and `./upgrade.sh`. `--skip=<name>` removes an opt-in from that file (for a
default convention it drops it for that run only). `teardown.sh` deletes the file.

With `CLAUDE_CONFIG_DIR` set, the saved-choice files (`agent-config.conventions`,
`agent-config.plugins`, `agent-config.browser`) live in that directory. Older setups wrote
them to `~/.claude` whatever the variable said, so when the active directory has none,
setup reads the `~/.claude` one and writes a copy into the active directory (`--plan`
shows it as a `save-*` line). After that the two directories are independent.
`agent-config.json` is hand-written and is not carried over.

**Opt-in plugins** work the same way: `read-guard`, `gemini`, `programmer-lenses` and `react-ts-review` (the last two experimental until their eval gates pass) and `gateway-delegate` and `demo-recording` are not installed by a bare run.
`./setup.sh --include=read-guard` adds one (additive, like a convention; an `--include`
that also names other plugins enables only what it names), and the choice is saved in
`~/.claude/agent-config.plugins` and reapplied by bare `./setup.sh` and `./upgrade.sh`.
`--skip=read-guard` removes one. `teardown.sh --plugins` deletes the file. The list lives
in `OPT_IN_PLUGINS` in `setup.sh`. `gateway` is selected the same way but is not a plugin:
see [Personal gateway wrapper](#personal-gateway-wrapper-opt-in).

`gateway-delegate` declares its own MCP server in its manifest, so linking it is the whole
install: setup registers nothing else. It keeps run-time state in `~/.claude/gateway-delegate/`,
which `teardown.sh --plugins` removes. See
[`plugins/gateway-delegate/README.md`](../plugins/gateway-delegate/README.md).

**Standing overrides.** To keep a choice without retyping flags, create
`~/.claude/agent-config.json` (optional; with no file, nothing changes and Node is not
needed). Each entry acts like the matching flag on every run:

```json
{ "features": { "plugin/nvm": false, "command/adversarial-review": false,
                "convention/background-tasks": true, "convention/scratch-files": false } }
```

IDs are `plugin/<name>`, `command/<name>` and `convention/<name>`, the names
`--list-features` prints; `false` leaves a plugin or command unlinked, a convention
`true` enables an opt-in one and `false` drops any. An unknown ID or a non-boolean value
stops setup before it changes anything. Flags win: `--include` replaces the plugin and
command entries, and a convention named on the command line ignores its entry. A
`true` convention entry is saved into `agent-config.conventions` like its flag would be,
so deleting the entry later does not undo it. A `false` entry on a default convention
is not saved: it holds only while the entry stays, and deleting it enables the
convention again. Reading the file needs Node 22.18 or newer;
setup says so and stops if Node is missing. `./setup.sh --list-features` shows each name
with its effective state, and `--plan` shows what the entries would change. Teardown leaves the file alone. Hooks,
skills and agents have no entry yet: they go with their plugin.

**Browser choice.** `./setup.sh --browser=playwright|builtin|chrome` picks the browser
agents use (see `claude/conventions/prefer-real-chrome.md`), writes deny rules for the
other two browsers' MCP tools into `~/.claude/settings.json`, and saves the choice in
`~/.claude/agent-config.browser`. Bare `./setup.sh` and `./upgrade.sh` reapply it;
`teardown.sh` removes the deny rules.

**Default model.** Setup sets `"model": "sonnet"` in `settings.json` when no `model` is
there, and records that in `~/.claude/agent-config.model`. `teardown.sh` removes the
line only if that record exists and the value is still `sonnet`.

This is a separate mechanism from the per-project hook toggles described in
`docs/hook-composition.md` — every plugin hook already ships off by
default and stays off until a project's own `.claude/settings.json` (or a session env
var) opts it in, regardless of `--skip`/`--include`. Those flags control whether this
machine gets the plugin (and therefore its hooks' *code*) at all; the per-project
settings control whether an installed hook actually *does* anything in a given repo.

### Runtime dependency: `pyte`

The `detached-terminal` skill's `agent_term.py` is `#!/usr/bin/env python3`, so it runs
under whatever `python3` is first on `PATH` when an agent invokes it. Nothing activates
this repo's `.venv` (the one `scripts/ci.sh venv` builds for CI) on the skill's behalf, so a green
`scripts/ci.sh check` says nothing about whether the skill can start — [`pyte`](https://github.com/selectel/pyte)
has to be importable by that *ambient* interpreter.

`setup.sh` checks it at the end of a run. If it's missing, the run still succeeds (the
symlinks are correct either way) but it names the interpreter and prints the command:

```bash
python3 -m pip install --user pyte
```

Or let `setup.sh` do it:

```bash
./setup.sh --install-deps
```

That's opt-in because installing into an interpreter this repo doesn't own is a bigger
claim than symlinking config. On a PEP 668 externally-managed interpreter — a Homebrew or
distro `python3` — `pip install --user` is refused; `setup.sh` detects that up front and
prints the real options (the OS package, `--break-system-packages`, or putting an
interpreter you own first on `PATH`) rather than letting pip fail confusingly. The skill
still carries its own "pyte is not installed" error as the last line of defence for anyone
who skips setup.

### Optional: pre-approving the Aikido Safe Chain installer

Some repos' `CONTRIBUTING.md` ask contributors to install
[Aikido Safe Chain](https://github.com/AikidoSec/safe-chain) — a free, tokenless CLI that
wraps `npm`/`pnpm`/`npx`/`yarn` and blocks installs of packages flagged as malware or
published in the last 48 hours. Its documented installer is a `curl | sh` pipeline pinned
to an exact version and verified against a published sha256 before it runs — but Claude
Code's auto-mode classifier blocks any pipe-to-shell installer by default, checksum or not.

At the end of a run, `setup.sh` asks (interactively, y/n) whether to add a Bash permission
rule to `~/.claude/settings.json` that pre-approves exactly that pinned command, so a future
agent session doesn't have to stop and ask. It's an exact-string match tied to one specific
version and checksum — not a blanket `curl *` allow — and it only *allowlists* the command;
it doesn't run the installer itself. This is the reference example the
`fetch-execute-guide` skill points to for when a standing,
already-approved rule like this one is allowed to skip the ask-every-time default: the user
approved this exact pinned command once, visibly, through this y/n prompt — a broad or
wildcard rule never gets the same treatment. The prompt is skipped cleanly (no hang) when there's no
interactive terminal, e.g. in CI or a piped run.

Answer no, or run non-interactively, and nothing is written. Add the rule later with:

```bash
./scripts/offer-safe-chain-permission.sh --yes
```

or remove it any time from `~/.claude/settings.json`'s `permissions.allow` array.

## Personal gateway wrapper (opt-in)

```bash
~/Development/agent-config/setup.sh --include=gateway
```

Links `bin/claude-eval` to `~/.local/bin/claude-eval` (which must be on `PATH`) and
prints the three steps it leaves to you. It needs zsh and macOS `security`. An existing
`~/.local/bin/claude-eval` that is a real file is reported and left alone; move it aside
and re-run.
The choice is remembered like other opt-in features; Only `--skip=gateway` removes the link: a run under a config directory that did not
select it (see `CLAUDE_CONFIG_DIR`) leaves it alone.

1. In `~/.zshrc`: `source ~/Development/agent-config/shell/gateway.zsh`, replacing any
   hand-written `claude-personal` / `claude-eval` functions.
2. Write the gateway URL to `~/.claude/agent-config.gateway-url` (one line, per machine,
   never committed). `CLAUDE_GATEWAY_URL` overrides it.
3. Store the token in the Keychain; the command prompts for it:

   ```bash
   security add-generic-password -s claude-gateway -a "$USER" -w
   ```

`claude-personal` runs `claude` against the gateway. `claude-eval <command>` does the same
for any command, after unsetting the host session's `CLAUDE_CODE_*` variables. Both use
`~/.claude-personal` as the config directory and leave the calling shell's environment
unchanged.

## Removing from a machine

```bash
~/Development/agent-config/teardown.sh
```

`teardown.sh` is the inverse of `setup.sh`: it removes every symlink this repo
created in `~/.claude` and restores `~/.claude/CLAUDE.md` from
`~/.claude/CLAUDE.personal.md`. If `CLAUDE.personal.md` is non-empty (your original
`CLAUDE.md` before setup.sh migrated it), it is moved back to `CLAUDE.md`. If it's
empty (the placeholder setup.sh created when there was nothing to migrate), it is
removed and `CLAUDE.md` is left absent.

A full run or `--plugins` also unlinks `~/.local/bin/claude-eval` when that config
directory had selected `gateway`; the URL file, the Keychain item and your
`~/.zshrc` line are yours to remove.

It also unsets this checkout's `core.hooksPath` when it is still exactly `scripts/hooks`
(any other value is yours and stays). `--git-hooks` does only that; `--commands`,
`--plugins` and `--claude-md` never touch git.

Only symlinks that point into this repo are removed. Foreign symlinks — including any
other skills-dir plugins under `~/.claude/skills/` — are left untouched.

It's safe to re-run: a second pass is silent.

See also: [companion plugins](./companion-plugins.md) for optional installs
`setup.sh` doesn't manage, and [contributing](./contributing.md) for adding
new content that `setup.sh` then picks up.
