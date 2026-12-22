# Inline widgets in skills: summary (issue #1178)

"Inline widget" here means visual or interactive content a host renders next to a reply
through a tool call. The full research note, with every source and the per-host table, is
[in the issue](https://github.com/dfadler/agent-config/issues/1178#issuecomment-7632735324).
Claims below marked **observed** were seen in one Claude Code Desktop session (2026-12-10).

## What to know

- The tools `mcp__visualize__show_widget` and `mcp__visualize__read_me` are in the tool list in
  Claude Code Desktop (**observed**). No docs page found describes them. Whether they exist in
  the CLI, VS Code, the SDK or T3 Code is untested.
- A skill checks for the tool and keeps a text result that is complete without it. The host
  differences are in [host-differences.md](host-differences.md).
- A submitted form arrives as the user's next message; a skill reads that message, not the
  widget's state. Users report forms losing state on a tab switch
  ([#100725](https://github.com/anthropics/claude-code/issues/100725)) and widgets not
  rendering ([#110712](https://github.com/anthropics/claude-code/issues/110712)).
- Eval graders read reply text and files, never the widget. Whether the widget tools exist
  under `claude plugin eval` is untested (#1182).
- Of the skills read, only `ask-form` is a good fit. `gha-ci-audit`, `screen-capture` and
  `eval-authoring` produce a file or comment that a widget would replace for no gain.

## Decision

Adopt widgets as an optional addition to text output: the `inline-widgets` plugin and the
opt-in `inline-widgets` convention. `ask-form` draws an inline form where the tool exists and
keeps its HTML page as the fallback. A form that fails to render shows no questions until the
user says so, and the skill then builds the HTML page; a form that renders but returns no
answers is handled the same way. This went ahead of the spike in
[#1181](https://github.com/dfadler/agent-config/issues/1181), so its tab-switch and
render-failure questions are still open.

## App-rendered cards (Claude Desktop)

These are drawn by the desktop app itself, not by `show_widget`, so a skill cannot produce or
style them. Checked 2026-12-21.

- **Documented:** the workflow approval card ("a card that shows the workflow name"), the
  Background tasks pane (subagents, background shell commands, dynamic workflows), and the
  PR **Changes** card with CI status. Sources:
  [workflows](https://code.claude.com/docs/en/workflows),
  [desktop](https://code.claude.com/docs/en/desktop).
- **Not documented:** the Workflow transcript card ("Workflow · N agents · elapsed" with a row
  of dots), what its dots and chevron mean, how the count and elapsed time are computed, and
  the wrap-up box and task list. No official page says anything about them.
- **Unconfirmed reading of the dots:** third-party apps that copy the card use filled = done,
  blue = running, outline = queued or stopped ([Paseo #7165](https://github.com/getpaseo/paseo/pull/7165),
  [cmux #24983](https://github.com/manaflow-ai/cmux/pull/24983)). Neither cites a spec or
  screenshots of Claude's own card, so treat this as a guess, not a legend.
- The CLI `/workflows` view counts finished agents only, so a running agent can show 0/N
  ([#98260](https://github.com/anthropics/claude-code/issues/98260),
  [#116083](https://github.com/anthropics/claude-code/issues/116083)). Whether the card
  behaves the same is untested.
