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
