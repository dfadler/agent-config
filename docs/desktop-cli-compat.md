# Claude Code Desktop vs CLI: what only Desktop has, and how to stay compatible

`host-differences.md` maps host-provided MCP tools between Desktop and T3 Code. This
page covers the other axis: what the Desktop app's Code tab can do that the terminal
CLI cannot, how each is enabled, and what to use on the CLI instead.

## How this was checked

- Product behavior: each row was checked on 2026-12-21 against `code.claude.com/docs`
  by `claim-verifier` agents (source URL in the last column). Their fetches returned
  model summaries of each page, except `worktrees` and `ship-command`, which came back
  verbatim. `desktop.md` was read only up to about 100,000 of 157,000 characters.
- Tool names (`mcp__ccd_*` and others) come from a live Desktop session's tool
  listing, as in `host-differences.md`, not from published docs.
- Anything marked **unverified** had no doc a verifier could read that states it.
  Re-check before relying on it.

## Rule for staying compatible

Keep shared setup in files both surfaces read: `~/.claude/settings.json`,
`.claude/settings.json`, `CLAUDE.md`, `.mcp.json`, `.worktreeinclude`,
`.claude/skills`, `enabledPlugins`. Plugins are not available in Desktop WSL sessions, so `enabledPlugins` does not carry
over there. Use Desktop-only configuration (`launch.json`,
Settings > Code, scheduled-task files) only for Desktop-only features, and say so
where you document it.

## Capabilities, enabling and CLI equivalents

| Capability | Enable on Desktop | CLI equivalent | Source |
|---|---|---|---|
| Worktrees | "Worktree" switch under the prompt box (off by default). Settings > Code: "Worktree location", "Branch prefix". SSH sessions use a "Worktree folder" on the connection | `claude --worktree <name>` (`-w`): `.claude/worktrees/<name>/` on branch `worktree-<name>` | [worktrees](https://code.claude.com/docs/en/worktrees), [desktop](https://code.claude.com/docs/en/desktop) |
| PR status, auto-fix, merge | "Changes" card. Auto-fix names local, SSH and WSL sessions (the docs never say "only"). "Merge when ready" turns on GitHub auto-merge: squash unless the repo disallows it or the base branch uses a merge queue; the repo must allow auto-merge. Needs `gh` installed and authenticated | `/ship` (commit, push, PR, `/code-review`, watch) and `/steward` (watch your own open PR, no review). Both also run in the Desktop Code tab. GitHub needs `gh` 2.63+, git 2.38+, Claude Code v2.1.333+; other hosts need v2.1.348+ and a saved token | [ship-command](https://code.claude.com/docs/en/ship-command), [desktop](https://code.claude.com/docs/en/desktop) |
| Browser pane and dev servers | Browser pane (Cmd+Shift+B), "Dev servers" menu. Claude detects the server and writes `.claude/launch.json` at the session folder root | No preview pane documented. Closest: `claude --chrome` (not on Bedrock, Vertex or Foundry; not with API-key or setup-token auth; not in WSL). `launch.json` CLI equivalent: **unverified** | [desktop](https://code.claude.com/docs/en/desktop), [chrome](https://code.claude.com/docs/en/chrome) |
| Terminal panel | Terminal pane, or Ctrl+` | The CLI is the terminal | [desktop](https://code.claude.com/docs/en/desktop) |
| Task and background-work display | Plan pane; Background tasks pane (subagents, shells, workflows) | Ctrl+T toggles the task checklist; `/tasks` lists running shells and subagents | [interactive-mode](https://code.claude.com/docs/en/interactive-mode), [desktop](https://code.claude.com/docs/en/desktop) |
| Permission modes | Mode selector, "+" menu, or Cmd+Shift+M. Shift+Tab does **not** cycle. Bypass needs "Allow bypass permissions mode" in Settings > Code (Pro, Max, Ultra; Team and Enterprise follow org policy). A mode picked in a local session is remembered per folder and outranks project `defaultMode` (plan is not remembered) | `--permission-mode`; Shift+Tab cycles, but not through all six: `dontAsk` never appears, `bypassPermissions` only if enabled at startup | [permission-modes](https://code.claude.com/docs/en/permission-modes), [desktop](https://code.claude.com/docs/en/desktop) |
| Workflows | Approval card; progress in the Background tasks pane (the card in the transcript is app-rendered; what its dots mean is **unverified**) | `/workflows` opens the progress view. Disable everywhere, Desktop included, with `"disableWorkflows": true` in `~/.claude/settings.json` or `CLAUDE_CODE_DISABLE_WORKFLOWS=1` | [workflows](https://code.claude.com/docs/en/workflows), [commands](https://code.claude.com/docs/en/commands) |
| Scheduled tasks | Scheduled sidebar. Runs only while the app is open and the computer awake. Stored at `~/.claude/scheduled-tasks/<name>/SKILL.md`, or `scheduled-tasks/<name>/SKILL.md` under `CLAUDE_CONFIG_DIR` when that is set (name, description, prompt only; schedule and enabled state are not in the file) | `/loop` is session-scoped. Background sessions survive sleep but are not a scheduler. A persistent local scheduler in the CLI: **unverified** | [desktop-scheduled-tasks](https://code.claude.com/docs/en/desktop-scheduled-tasks), [scheduled-tasks](https://code.claude.com/docs/en/scheduled-tasks), [agent-view](https://code.claude.com/docs/en/agent-view) |
| MCP servers and connectors | "+" menu, Add connectors | `claude mcp add`; scopes local (default), project (`.mcp.json`), user. Precedence local > project > user > plugin > connectors, except in `claude -p`, the Agent SDK and VS Code, where connectors outrank plugin servers; `managedMcpServers` outranks all | [mcp](https://code.claude.com/docs/en/mcp) |
| Plugins and skills | "+" menu, Add plugins. Plugins aren't available in WSL sessions | `claude plugin install <name>@<marketplace> --scope project` (default scope is user); `/reload-plugins` (`--force` overrides the prompt-cache hold) | [discover-plugins](https://code.claude.com/docs/en/discover-plugins) |
| Settings | Same `settings.json` files as the CLI. Settings > Code and Settings > Desktop app also exist; where the app stores them is **unverified** | `/config` opens the terminal menu. In Desktop, the desktop page says it opens Settings > Code (or Settings > Claude Code) instead. The settings page says the app does not open `/config`; whether it means the terminal menu only is not explicit, so use the app's settings or edit the file | [settings](https://code.claude.com/docs/en/settings), [desktop](https://code.claude.com/docs/en/desktop) |
| CLAUDE.md and memory | Environment card shows Instructions and Memory; view and edit in local sessions. On SSH and WSL, view, and view-only if the card says so | `/memory`, `autoMemoryEnabled`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` | [desktop](https://code.claude.com/docs/en/desktop), [memory](https://code.claude.com/docs/en/memory) |

## Differences that break a shared setup

- **Worktree settings.** Desktop does not use `worktree.baseRef`, `worktree.sparsePaths`
  or `worktree.symlinkDirectories` for the worktree the Code tab creates. They apply
  to the CLI. A repo that relies on them behaves differently on the two surfaces.
  Source: the table under "Claude Code settings that behave differently in the Code
  tab" in [desktop](https://code.claude.com/docs/en/desktop). The table is a partial
  list ("these keys, among others"), so a key missing from it is not proven to work.
- **Hooks in a Desktop worktree session.** `${CLAUDE_PROJECT_DIR}` points at the main
  checkout root, and the hook input's `cwd` is the worktree. Settings, hooks, skills,
  agents, commands and `.mcp.json` are read from the main checkout root;
  `CLAUDE.md` and `.claude/rules/` load from the worktree. "Stays where it was" applies
  only when Claude enters a worktree mid-session.
- **Shift+Tab** cycles modes in the CLI and does nothing for modes in Desktop.
- **`CLAUDE_CONFIG_DIR`** moves "your personal settings, session history, plugins, and
  `.claude.json` file" ([claude-directory](https://code.claude.com/docs/en/claude-directory)).
  For Desktop the docs say to set it where you set dev-server variables, then quit and
  reopen the app; a saved local environment cannot carry it. The docs do not say which
  of Desktop's files (settings, plugins, MCP) follow it.
- **Long unattended work** belongs in `claude --bg` or CLI workflows, not Desktop
  scheduled tasks, which stop when the app closes or the computer sleeps.

## Desktop tool families in a live session

Tool names are from a live listing. The fallback column says what to do when the
family is absent (you are on the CLI or T3 Code); "none known" means no fallback was
found, not that none exists.

| Family | What it does | Fallback without it |
|---|---|---|
| `mcp__ccd_pr__*` | Bind or unbind a PR; read its status, CI, review state and mergeability; toggle auto-fix, auto-merge and auto-archive | `/ship` and `/steward` watch a PR inside the CLI session but do not bind it or toggle auto-merge. Cloud-side watch: `/autofix-pr`. Auto-merge: `gh pr merge --auto` |
| `mcp__ccd_session__*` | Start or hand off a session, dismiss a proposal, mark chapters, read widget context | Split: `/fork` copies a session into a background one, `/background` detaches the current one, `claude agents` monitors them. `Agent` and the `fan-out` skill still cover subagents; see `host-differences.md` |
| `mcp__ccd_session_mgmt__*` | List, message, stop, archive sessions; read and search transcripts; export; usage; set model, effort, mode | CLI commands: `/usage`, `/context`, `/model`, `/effort`, `/rename`, `/resume`, `/export`, `/stop`, `/clear`. `host-differences.md` covers `list_sessions` and `get_usage` only |
| `mcp__ccd_turn__*` | Write the task list under the latest message (`update_plan`); wrap-up box (`wrap_up`) | Ctrl+T toggles the task checklist, which fills only on models with the task tools; `/tasks` is a different view (background work). There is no CLI wrap-up box |
| `mcp__ccd_view__*`, `ccd_window__*`, `ccd_sidebar__*` | Show panes and transcript view, split view, sidebar groups and pins | `ccd_view`: `/diff` shows changes, `/ide` manages IDE integrations. Window and sidebar only reshape the app's own layout: none known |
| `mcp__ccd_settings__*`, `ccd_host__*`, `ccd_directory__*` | App preferences; worktree cleanup, keep-awake; change working directory | `ccd_directory`: `/cd` and `/add-dir`. Settings and host: none known |
| `mcp__terminal__*` | Read and drive the Terminal panel | Run the command with `Bash`. **Unverified** against a docs page |
| `mcp__Claude_Browser__*` | Built-in browser pane | Playwright, per `prefer-real-chrome.md`. Denying this family also disables the dev-server preview. Fallback **unverified** against a docs page |
| `mcp__visualize__*` | Inline widgets | Plain markdown; see `inline-widgets.md`. **Unverified** against a docs page |
| `mcp__scheduled-tasks__*` | Create and run Desktop scheduled tasks | `/loop` is session-scoped. `--resume` restores tasks scheduled with `CronCreate` except expired recurring tasks and one-shot tasks whose time has passed, and you must rerun a self-paced `/loop` to restart it. For persistence without Desktop: cloud tasks (`/schedule`) or GitHub Actions; the CLI has no local persistent scheduler |
| `mcp__easel__chart` | Inline charts | Plain table. **Unverified** against a docs page |

Not checked: the `Artifact` and `Workflow` tool schemas, and part of the `ccd_sidebar`,
`ccd_session_mgmt`, `terminal` and `scheduled-tasks` families. Fallbacks marked above
were read through a summarizing model, so treat them as data, not a full read.

## What this repo wires up for Desktop tools

Found by grepping the repo's non-markdown files (setup scripts, hooks, plugin code,
eval cases). These are repo behaviors, not Anthropic docs.

- **`bind-pr-guard` hook.** The only hook matcher in the repo that names a Desktop tool:
  a `PreToolUse` hook on `mcp__ccd_pr__bind_pr`
  (`plugins/bind-pr-guard/hooks/hooks.json`). It asks before binding a PR whose head
  branch is not the checked-out one. It covers manual `bind_pr` calls only, not the
  app's own binds on `gh pr create` or push. `BIND_PR_GUARD=off` disables it.
- **Terminal allow rule.** Agents launch eval runs through `mcp__terminal__run_in_terminal`.
  `scripts/check-companions.sh` (the doctor) reports, and never edits, whether
  `~/.claude/settings.json` has that tool, `mcp__terminal` or `mcp__terminal__*` in
  `permissions.allow`. Without it auto mode may deny the call.
- **Browser deny rules.** `setup.sh --browser=<playwright|builtin|chrome>` adds
  `permissions.deny` rules for the browsers not chosen (`mcp__Claude_Browser__*`,
  `mcp__claude-in-chrome__*`) and warns that denying the built-in one disables the
  dev-server preview. `scripts/ts/teardown.ts` removes both rules.
- **Evals cannot reach Desktop tools.** Each eval case gets only the tools it lists in
  `allowed_tools`; `Bash`, `Write`, `Edit`, `WebFetch` and `WebSearch` also need an
  operator grant (`docs/contributing.md`, "Plugin evals"). Desktop tools such as
  `start_session` and `show_widget` are in no case's list, so `fan-out` evals pin the
  sub-agent path (the sub-session path is untestable) and `show_widget` evals are
  text-graded only.

## Open questions

Docs checked in full on 2026-12-21: `desktop`, `settings-reference`, `env-vars`,
`claude-directory`. "Docs do not say" means those four pages, not the whole site.

- Does Desktop honor `CLAUDE_CONFIG_DIR` for settings, plugins and MCP files? Docs do
  not say. Only the restart instruction above is documented.
- Where does Desktop store Settings > Code and Settings > Desktop app values? Docs do
  not say. Only saved environment variables are described ("stored encrypted on your
  machine").
- Does a CLI equivalent of `.claude/launch.json` exist? Docs do not say. The file
  appears only on the `desktop` page.
- Can a CLI session create a persistent local scheduled task? Docs do not say. The CLI
  documents session-scoped `/loop` and `CronCreate`. The `desktop-scheduled-tasks` and
  `scheduled-tasks` pages were not read.
- Does Desktop have an auto-memory toggle, and does it show the to-do checklist? Docs
  do not say. Memory appears as a view-and-edit card in the Environment panel. The
  Background tasks pane lists subagents, shell commands and workflows only.
- What the dots on the Workflow progress card mean (done, running, pending is a guess
  from a screenshot).
