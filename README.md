# agent-config

Version-controlled home for agent configuration that's generic enough to apply across
projects, not tied to any single repo. Each tool gets its own top-level directory
(Claude Code's is `claude/`) so this can hold config for other agent CLIs later without
the layouts colliding. The one exception is `plugins/`, which sits at the root because
Claude Code's plugin format expects it there. Content is symlinked into the tool's
own config dir — e.g. `~/.claude/` — so every project's session picks it up
automatically, with no per-project copy to keep in sync.

## Layout

- `claude/` — Claude Code config that isn't part of a plugin.
  - `CLAUDE.md` — `~/.claude/CLAUDE.md` is a generated file whose managed section
    `@include`s this file, the user's own `CLAUDE.personal.md`, and the default
    convention files — not a symlink.
  - `conventions/` — one file per convention (worktree usage, secrets handling, etc.),
    each independently `@include`-able. `DEFAULT_ENABLED` controls which ones a fresh
    machine gets; everything else is opt-in via `./setup.sh --include=<name>`.
  - `commands/` — slash commands, symlinked individually into `~/.claude/commands/`.
- `plugins/` — one directory per plugin (the list below is not exhaustive; `ls plugins/` has all). Each plugin's directory name matches its
  manifest `name`, which is what makes skills resolve as `<plugin-name>:<skill>`.
  - `accessibility-skills/` — WCAG 2.2 code review for web markup and CSS, graded
    with an evidence-basis/severity system.
  - `ask-form/` — ask several questions at once as a form: inline in chat where the
    host has a widget tool, otherwise a local HTML page whose Copy button returns the
    answers as one block to paste into chat.
  - `code-review/` — `review-branch` skill: an adversarial review of the checked-out
    branch with serious findings re-checked before reporting. Needs
    `adversarial-reviewer`.
  - `demo-recording/` — off by default (`./setup.sh --include=demo-recording`). `demo-recording`
    skill that records a demo video of a macOS desktop app and draws a coachmark (an outlined
    control and a caption) for each step. macOS only; needs `swiftc` and `ffmpeg`.
  - `detached-terminal/` — run and drive an interactive terminal (TUI, REPL,
    alternate-screen app) on a headless PTY without stealing focus. Requires `pyte`.
  - `inline-widgets/` — add or audit inline-widget output in skills, with a text
    fallback. The opt-in `inline-widgets` convention covers widget use in chat.
  - `docker/` — Dockerfile and Compose rules cited to docs.docker.com, a read-only
    diagnosis order for failing builds and containers, which `docker` commands need a
    go-ahead or must be handed back (prune, `down -v`).
  - `eval-authoring/` — author, lint, run and diagnose `claude plugin eval` cases: a
    free lint (rules in `plugins/eval-authoring/docs/lint-rules.md`) with an edit
    hook, five skills, three read-only agents, and a cost-tier run wrapper. Needs a current Node (see `.nvmrc`).
  - `fetch-execute-guide/` — skill with the scope and procedure for asking permission
    before fetch-and-execute installs (`npx <pkg>@latest`, `curl | sh`).
  - `five-whys/` — `five-whys` skill that traces a problem to a root cause this repo
    can fix, asking why up to five times with evidence for each answer. Runs on its
    own or from another skill.
  - `formal-verification/` — user-invoked skill that checks one risky rule (never charge twice)
    in every order of events with a small TLA+ model, and shows the check failing on deliberately
    broken code. Needs a current Node (see `.nvmrc`), Java 11+ and a pinned `tla2tools.jar`, which
    it asks before downloading. Adapted from pstack (MIT).
  - `gemini/` — off by default (`./setup.sh --include=gemini`). `ask-gemini` skill that asks
    Google's Gemini through the Antigravity CLI (`agy`) from Claude Code, on the account each
    Claude instance is set up with (`scripts/ts/gemini.ts setup`). Sends the prompt to Google.
  - `gh-attach-image/` — upload local images and videos to GitHub's
    user-attachments endpoint so they render inline in PR/issue bodies.
  - `gh-untrusted/` — read GitHub issues, PRs and review threads as labeled JSON
    with hidden-text warnings, so third-party text is treated as data. Needs a current Node (see `.nvmrc`).
  - `gha-ci-audit/` — audit GitHub Actions usage for any repository (workflow
    volumes, critical-path analysis, cost/performance opportunities), plus the
    `gha-workflow-authoring` skill: SHA-pinning, `timeout-minutes`, `actionlint`
    and human-merge rules that fire on any `.github/workflows/` edit.
  - `nodejs/` — choosing and checking the Node version: `.nvmrc` vs `engines`,
    version symptoms, upgrading the pin, Node in CI.
  - `nvm/` — running commands under nvm from an agent shell: `nvm use` not
    persisting between calls, `nvm` undefined in non-interactive shells, `PATH`
    shadowing, safe fixes.
  - `storybook/` — writing and running Storybook stories: CSF shape, play
    functions, dev/build commands, verifying a story renders.
  - `pnpm/` — pnpm projects: `packageManager` pin, where settings go in pnpm 11,
    lockfile drift and conflicts, blocked build scripts, supply-chain settings.
  - `pii-cleanup/` — user-invoked skill that finds personal data (a real home-directory
    name, a non-reserved email, names you supply) in tracked files and fixes each hit after
    your yes; reports file, line and rule only and never touches git history. Also ships a
    pre-commit hook (`scripts/hooks/pre-commit`); `./setup.sh` enables it for this checkout
    (`git config core.hooksPath scripts/hooks`, unless `--skip=pii-cleanup` or you already set
    a different value). Needs a current Node (see `.nvmrc`).
  - `playwright/` — skill and agent for headless Playwright scripting: `.webm`
    recording, real key presses, Storybook play functions, frame extraction.
    Needs Node and the `playwright` package.
  - `programmer-lenses/` — experimental, off by default (`./setup.sh --include=programmer-lenses`).
    Review a change, plan or design through thirteen programmer lenses (`lens` skill,
    `lens-reviewer` agent): findings cite documented principle ids, a panel mode reports
    where lenses disagree, and `check-lens-refs.ts` checks ids against a committed
    `ids.lock`. Read-only; judgment, not impersonation.
  - `react-ts-review/` — experimental, off by default (`./setup.sh --include=react-ts-review`).
    `react-state` skill for writing and reviewing React component and hook state:
    derived instead of mirrored state, status unions over boolean flags, state
    placement, and memoization that depends on whether the React Compiler is on.
  - `rust/` — the checks to run after a Rust change (format, lint, tests, doc
    tests, minimum Rust version) and the Cargo rule for `default-features` on a workspace-inherited
    dependency.
  - `screen-capture/` — screenshot (PNG) and walkthrough video (MP4) capture,
    before/after comparison, Lighthouse, and attach skills for PR/issue visual
    verification. Uses `gh-attach-image` to upload results.
  - `second-brain/` — vault-path-agnostic Obsidian skills (capture, query, config,
    sync). Vault path resolves from `SECOND_BRAIN_VAULT_PATH` env var or
    `secondBrain.vaultPath` in `~/.claude/settings.json`. The config skill degrades
    gracefully when the Obsidian MCP is disconnected; capture, query, and sync
    require it.
  - `tldr/` — `tldr` skill that summarizes a text, thread or transcript into a short
    stand-alone TL;DR: conclusion first, then the few facts the reader must keep,
    checked against the source.
  - `typescript-gotchas/` — TypeScript/JS patterns that compile but cause runtime
    bugs or are better expressed with a safer API (e.g. `.at()` over indexed reads).
  - `unslop/` — manual `/unslop:unslop` skill that rewrites prose to remove AI-writing
    patterns (filler, stock vocabulary, dashes, chatbot phrases); `check` lists
    matches without rewriting. Adapted from cursor/plugins `pstack` and extended with
    patterns from `blader/humanizer` (both MIT); it replaces the `humanizer` skill.
  - `vite/` — skills and agents for authoring, reviewing, testing, and maintaining
    Vite plugins: lifecycle, hook selection, deprecation guards, testing patterns,
    and peer-dependency maintenance.
  - `vitest/` — skills (`test-conventions`, `test-quality`, `flaky-tests`) and two
    report-only agents (`test-quality-reviewer`, experimental, and `flaky-test-investigator`)
    for writing and reviewing Vitest tests and reproducing flaky ones.
  - `worktree-core/` — `git-worktree-usage` skill plus hooks that enforce worktree
    isolation and auto-prune merged worktrees, and the `reevaluate` skill (sync a
    branch with its base, then re-check the session's assumptions).
- `docs/` — reference material for this repo's own tooling and CI.

See [`docs/plugin-loading.md`](docs/plugin-loading.md) for how a plugin directory
becomes `<plugin-name>:<skill>` in a live session.

## Setup on a new machine

```bash
git clone git@github.com:dfadler/agent-config.git ~/Development/agent-config
~/Development/agent-config/setup.sh
```

`setup.sh` generates `~/.claude/CLAUDE.md`'s managed section, symlinks
`claude/commands/` entry-by-entry, and links each plugin under `plugins/` into
`~/.claude/skills/` — all in one idempotent pass. Re-run it any time after pulling
to pick up new entries.

### Install a subset of features

See available feature names first (slash-command basenames and plugin directory names):

```bash
./setup.sh --list-features
```

Install everything **except** specific features (`--skip`):

```bash
./setup.sh --skip=accessibility-skills,gha-ci-audit
```

Install **only** specific features, leaving everything else out (`--include`):

```bash
./setup.sh --include=github-pr,worktree-core
```

Preview what a run would do, without changing anything (`--dry-run` is an alias; it
combines with `--skip` and `--include`):

```bash
./setup.sh --plan
```

Pick the browser agents should use (`--browser=playwright|builtin|chrome`); this denies
the other two browsers' MCP tools and is remembered in `~/.claude/agent-config.browser`:

```bash
./setup.sh --browser=playwright
```

`--skip` and `--include` cannot be combined. For commands and plugins neither flag is
remembered across runs — re-running plain `./setup.sh` relinks anything a previous
`--skip` or `--include` left out. Convention `--include` choices are the exception and
are remembered (see `docs/setup.md`). See [`docs/setup.md`](docs/setup.md) for the full details including subset
installs and the optional `pyte` dependency.

### Optional: install the `pyte` runtime dependency

The `detached-terminal` skill requires `pyte` to be importable by the ambient
`python3`. Pass `--install-deps` to let `setup.sh` install it:

```bash
./setup.sh --install-deps
```

Without the flag, a missing `pyte` is reported at the end of the run but doesn't
block setup. See [`docs/setup.md`](docs/setup.md) for caveats on
PEP 668 externally-managed interpreters.

## Teardown

```bash
~/Development/agent-config/teardown.sh
```

Removes every symlink this repo created in `~/.claude/` and restores
`~/.claude/CLAUDE.md` from `~/.claude/CLAUDE.personal.md`. Only symlinks that point
into this repo are touched; foreign symlinks (other skills-dir plugins, etc.) are left
alone. It also unsets this checkout's `core.hooksPath` when it is still `scripts/hooks`
(`--git-hooks` does only that). Safe to re-run. See
[`docs/setup.md`](docs/setup.md#removing-from-a-machine).

### Recommended companions

A handful of separately maintained plugins and tools (mattpocock/skills,
bulletproof-react-skills, vercel-labs/agent-skills, anthropics/skills'
`frontend-design`, AWS's Agent Toolkit, rtk, ponytail) pair well with this repo but
aren't vendored into it. See
[`docs/companion-plugins.md`](docs/companion-plugins.md) for what each one does and
how to install it.

### Doctor: detect and fix companion issues

```bash
./doctor.sh          # report only — same checks setup.sh runs at the end
./doctor.sh --fix    # also apply known fixes (rtk's exclude_commands, dangling hooks/symlinks, an unset core.hooksPath)
./upgrade.sh         # git pull --ff-only, ./setup.sh, then ./doctor.sh --fix
```

`doctor.sh` is a thin wrapper around `scripts/check-companions.sh`; both names run
the same checks, and doctor is the one place repairs live (`setup.sh --fix` forwards
to it). Nothing is changed unless `--fix` (or `--install-deps` for the
`pyte` dependency) is passed explicitly — see
[`docs/companion-plugins.md`](docs/companion-plugins.md#known-conflict-rtks-git-rewrite-breaks-git-inside-a-worktree-session)
for the rtk conflict `--fix` currently resolves.

Doctor also reports (never deletes) a leftover `humanizer` skill from the skills CLI, which
`unslop` replaces, and prints the commands to remove it; see
[`docs/companion-plugins.md`](docs/companion-plugins.md#bladerhumanizer-retired-replaced-by-unslop).

## Adding something new

Skills, agents, and slash commands each have a specific place to go, a naming
convention (no `<plugin>-` prefix — the plugin namespace already prevents
collisions), and a `bash scripts/ci.sh check` pass before pushing. See
[`docs/contributing.md`](docs/contributing.md) for the full checklist, why skills
here don't declare `allowed-tools`, the `bash scripts/ci.sh check` target reference, and this
repo's `gh`-only convention for GitHub operations.

## What belongs here vs. in a project

If a rule/skill/agent only makes sense with a specific repo's paths, scripts, or stack
knowledge baked in, it stays in that project's own `.claude/`. This repo is for the
parts that would otherwise get copy-pasted into every new project's config, and it's a
**portable-subset collector**, not a single upstream source of truth — content flows in
both directions depending on where the work actually happens. See
[`docs/scope.md`](docs/scope.md) for the full reasoning, including when a project's own
copy of something is a deliberate fork rather than drift to reconcile.

## Further reading

- [`docs/setup.md`](docs/setup.md) — setup, subset installs, teardown, and the
  optional `pyte`/Aikido Safe Chain pieces.
- [`docs/plugin-loading.md`](docs/plugin-loading.md) — how the plugin directory
  becomes `<plugin-name>:<skill>` in a live session.
- [`docs/companion-plugins.md`](docs/companion-plugins.md) — recommended standalone
  installs (mattpocock/skills, bulletproof-react-skills, vercel-labs/agent-skills,
  anthropics/skills, AWS Agent Toolkit, rtk, ponytail) and the Linux-administration
  vendor-vs-build-it-here decision.
- [`docs/contributing.md`](docs/contributing.md) — adding a skill/agent/command/hook,
  the `allowed-tools` decision, `bash scripts/ci.sh check`, and GitHub operations via `gh`.
- [`docs/scope.md`](docs/scope.md) — what belongs in this repo vs. a project's own
  `.claude/`.
- [`docs/steering-mechanisms.md`](docs/steering-mechanisms.md) — when to use a
  convention, skill, hook, subagent, or path-scoped rule here, and why output
  styles and `--append-system-prompt` aren't used.
- [`docs/hook-composition.md`](docs/hook-composition.md) — how this plugin's hooks
  compose with hooks from other plugins.
- [`docs/prompt-injection-defense.md`](docs/prompt-injection-defense.md) — the
  layered defense model for content Claude reads via web search, PRs, or issues.
- [`docs/settings-json-environment-audit.md`](docs/settings-json-environment-audit.md) —
  environment-layer companion to the prompt-injection doc.
- [`docs/github-actions.md`](docs/github-actions.md) — writing, hardening, and
  debugging this repo's own `.github/workflows/`.
- [`docs/usage-optimization.md`](docs/usage-optimization.md) — where Claude Code cost
  is spent in this repo.
- [`docs/memory-tooling-alternatives.md`](docs/memory-tooling-alternatives.md) —
  survey of memory tooling alternatives (mem0, Zep, Letta, Cognee, Supermemory, MCP
  reference server) evaluated against this repo's own auto-memory conventions.
