# Host differences: Claude Code Desktop vs T3 Code

Both hosts run the same Claude Code harness, so CLAUDE.md, conventions, skills and
hooks load identically. Only the host-provided MCP tools differ. Skills and conventions
name a capability and point here; add a row when a new host-specific tool is needed.

Tool names below come from each host's own tool listing in a live session, not from
published docs. T3 tools are deferred: load a schema with `ToolSearch` before calling.
For Desktop versus the terminal CLI, see [desktop-cli-compat.md](desktop-cli-compat.md).

| Capability | Claude Code Desktop | T3 Code |
|---|---|---|
| List sibling sessions | `mcp__ccd_session_mgmt__list_sessions` | `t3_thread_list`, `t3_thread_read` |
| Context percent used | `mcp__ccd_session_mgmt__get_usage` | none known; use the ~15-turn estimate |
| Start a separate session | `mcp__ccd_session__start_session` (`context: "fork"` adds this conversation; `"fresh"`, the default, sends only the brief) | `delegate_task` (`isolation: "worktree"` for its own checkout); no fork option known |
| Message a session | `SendMessage` to a `local_…` id (only sessions this session started; see `pr-session-sweep`) | `t3_thread_send` |
| Stop a delegated run | none known | `task_cancel` |
| Hand off the task in progress | `mcp__ccd_session__hand_off_to_session` | none known; `delegate_task` starts a new thread but does not move the task in progress (unverified) |
| Open a local page | `mcp__Claude_Browser__navigate`. Absent when `setup.sh --browser=playwright` or `chrome` denied `mcp__Claude_Browser__*` (that also disables the dev-server preview), so a missing tool there is not T3 Code | `html_preview` / `html_render`, or `preview_open` |
| Link or watch a PR | `mcp__ccd_pr__bind_pr`, `get_status`, `set_monitor` (also `set_auto_merge`). The `bind-pr-guard` plugin hook (PreToolUse on `bind_pr`) asks the user before a bind | `link_pull_request`, `watch_pull_request` |
| Run or drive a terminal | `mcp__terminal__run_in_terminal`, `read_terminal`. The `permissions.allow` rule is optional: without it agents may be unable to launch eval runs through the terminal tool and auto mode may deny the call. `doctor.sh` reports whether it is set (`check_eval_run_permission`) and never edits it | `Bash` |
| Scheduled tasks | `mcp__scheduled-tasks__*` | `/loop` (session-scoped) |
| Inline chart | `mcp__easel__chart` | none known; use a plain table |
| App panes, sidebar, settings, host | `mcp__ccd_view__*`, `ccd_window__*`, `ccd_sidebar__*`, `ccd_settings__*`, `ccd_host__*`, `ccd_directory__*`, `ccd_turn__*` | none known |
| Show an inline visual | `mcp__visualize__show_widget` (call `mcp__visualize__read_me` first). Reading state back with `mcp__ccd_session__read_widget_context` is untested, and users report widgets losing state or not rendering: see `docs/inline-widgets.md` | none known; use plain markdown, or a local page with `html_preview` / `html_render` |

If a listed tool is not in your tool list, you are on the other host: use the other
column, or the documented fallback in the skill. Do not report the capability as missing.

Each eval case gets only the tools it lists in `allowed_tools` (`Bash`, `Write` and
`Edit` also need an operator grant). Desktop tools such as `start_session` and
`show_widget` are in no case's list, so evals of skills that use them test the
fallback path or grade text only (see `plugins/fan-out/evals/`, `plugins/inline-widgets/evals/`).
