# Inline widgets in skills: findings (issue #1178)

Researched 2026-12-10. "Inline widget" here means visual or interactive content a host
renders next to a reply through a tool call. Artifacts (published pages) are out of scope.
Platform claims carry a link to the page that owns them; anything without one is marked
**observed** (seen in one Claude Code Desktop session, 2026-12-10), **untested** or
**undocumented**.

Three separate mechanisms get called "widgets". Do not mix them up:

- **Custom visuals**: claude.ai's built-in inline visuals ([support article](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork)).
- **The `visualize` tools in Claude Code Desktop**: `mcp__visualize__show_widget`,
  `mcp__visualize__read_me`, and `mcp__ccd_session__read_widget_context` (observed; not in
  any docs page found).
- **MCP Apps**: UI that an MCP server ships and a host renders ([MCP Apps docs](https://claude.com/docs/connectors/building/mcp-apps/getting-started)).
  A skill cannot emit one without shipping a server, so they are out of scope below.

## 1. Which hosts expose an inline-widget tool

| Host | Status | Source |
|---|---|---|
| claude.ai web and desktop chat, Cowork | Documented: custom visuals, beta, "available to all Claude users on web and desktop, in both chat and Cowork". Tool name undocumented | [support article](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork), [launch post](https://claude.com/blog/claude-builds-visuals) |
| claude.ai iOS and Android | Documented as not rendering | same support article |
| Claude Code Desktop (Code tab) | Observed: the three tools above are in the session's tool list. Undocumented: no mention found in the [Desktop docs](https://code.claude.com/docs/en/desktop) (first ~200k of 274k characters checked). Corroborated only by user bug reports in the official repo | [#100725](https://github.com/anthropics/claude-code/issues/100725), [#110712](https://github.com/anthropics/claude-code/issues/110712) |
| Claude Code CLI (terminal, JetBrains) | No inline-widget tool documented. The documented inline chart route is the built-in charts mod `cc-plugin-easel`: needs a claude.ai subscription, v2.1.321+, macOS or Linux outside WSL | [mods overview](https://code.claude.com/docs/en/plugins/mods/overview) |
| VS Code extension | No widget tool documented. Mermaid diagrams render as drawings with the New Look setting, extension 2.1.334+ | [VS Code guide](https://code.claude.com/docs/en/vs-code-guide) |
| `claude -p` and the Agent SDK | No widget tool documented. Mods run there but "what the mod draws" does not appear, so there is no drawing surface | [mods overview, "Where mods run"](https://code.claude.com/docs/en/plugins/mods/overview) |
| Bedrock, Vertex, Foundry | Undocumented for widgets. The charts mod's subscription sign-in requirement excludes it there | [mods overview](https://code.claude.com/docs/en/plugins/mods/overview) |
| T3 Code and other third-party harnesses | Undocumented by Anthropic; untested. `docs/host-differences.md` lists only local-page tools (`html_preview`, `html_render`) | this repo |

## 2. Detecting the tool, and the fallback

- No official capability-detection mechanism for widgets was found (undocumented). The only
  signal a skill has is its own tool list, which is the rule `docs/host-differences.md`
  already uses: name the capability, check for the tool, use the documented fallback.
- The check: `mcp__visualize__show_widget` is in the tool list (observed name; it may be
  deferred behind `ToolSearch` on some hosts, untested).
- A skill must work with the widget absent. Fallback order:
  1. **Plain markdown in the reply** (a table, a fenced Mermaid block). Works everywhere and
     is the simplest form for an eval grader to read (section 4).
  2. **A local file** when the output is too rich for markdown: the `ask-form` and
     `gha-ci-audit` pattern (HTML in the project, opened with the host's page tool).
  3. **An artifact** only when the result must be shared. It needs a claude.ai subscription
     and the Artifact tool is off in eval runs ([plugin-evals, "How runs are isolated"](https://code.claude.com/docs/en/plugin-evals#how-runs-are-isolated)).
- The widget is an addition to the text answer, never a replacement: custom visuals are
  "ephemeral by default" and "aren't saved separately when the conversation moves on"
  ([support article](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork)).

## 3. Reading state back from a widget

- **claude.ai chat (documented):** "clicking inside a visual sends a follow-up prompt to
  Claude"; that shortcut "isn't available in Cowork yet"
  ([support article](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork)).
  No documented way for Claude to read a visual's state.
- **Claude Code Desktop (observed, undocumented):** the `show_widget` tool description says a
  global `sendPrompt(text)` puts text in the user's message box and the user sends it;
  `mcp__ccd_session__read_widget_context` is described as reading "the current state of a
  widget". Neither is in the docs, and the round trip is untested here.
- **Reliability (user reports in the official repo, no maintainer confirmation):**
  [#100725](https://github.com/anthropics/claude-code/issues/100725) (open): a widget is
  re-mounted on tab switch, loses in-page state, and a filled-in form submits nothing.
  [#110712](https://github.com/anthropics/claude-code/issues/110712) (open): widgets land in
  the wrong conversation or never render while the tool reports success.
  [#92294](https://github.com/anthropics/claude-code/issues/92294) (closed): a failed call
  plus a retry leaves a duplicate.
  [#90594](https://github.com/anthropics/claude-code/issues/90594) (closed): persistent 404
  from the tool.
- Conclusion: the read-back tool is untested here, and the reported widget failures mean
  it cannot be relied on for input a skill needs. The
  tool can report success when the user saw nothing, so a skill cannot tell a rendered
  widget from a lost one. `ask-form`'s paste-back is slower but survives all of the above.

## 4. Widgets under `claude plugin eval`

- A run is "a fresh, isolated non-interactive session with only your plugin loaded", run as
  a `claude -p` child process; personal MCP servers do not load
  ([plugin-evals, "What happens in a run" and "How runs are isolated"](https://code.claude.com/docs/en/plugin-evals#how-runs-are-isolated)).
- Graders see `last_message`, `trace`, `files` (paths), the contents of one workspace file
  (an image file is shown to an `llm` judge), or `mock_calls`
  ([plugin-evals, "What a grader can look at"](https://code.claude.com/docs/en/plugin-evals#what-a-grader-can-look-at);
  this repo: `plugins/eval-authoring/skills/author-cases/references/graders.md`). What a
  widget displays is none of these, so the widget itself is never graded.
- The docs say the Artifact tool is off in a run and say nothing about widgets
  (undocumented). Inference, untested: the `visualize` tools come from the Desktop host,
  not from the plugin, so they are absent from the child session. Mocks only substitute
  servers the plugin declares ([plugin-evals, "Mock MCP servers"](https://code.claude.com/docs/en/plugin-evals#mock-mcp-servers)),
  so the tool cannot be mocked in either (untested).
- Consequence: a skill that emits a widget needs a second path that graders can read and
  that carries the whole answer: text in the reply, or a workspace file the skill writes.
  Reply text is the recommended one. A `tool_used` grader on `mcp__visualize__show_widget` would
  fail in every run if the inference holds. Since the first fallback in section 2 is
  that same reply text, one path serves both.

## 5. Which skills here would benefit

| Plugin | A widget would replace | Worth it? |
|---|---|---|
| `ask-form` | Write `questions.json`, run `fill-form.ts`, open the page, copy and paste answers, delete the files | Best fit on paper, **not yet**. It depends entirely on read-back (section 3), and the open state-loss bug is exactly its use case (a filled-in form). The current flow works on both hosts in `docs/host-differences.md`. Worth a time-boxed spike, not adoption |
| `gha-ci-audit` | The KPI grid and Gantt chart of `report.html` | **No.** The report is a file by design: a fixed design system so reports compare side by side, and the plugin's own grader agent reads `report.html`. An ephemeral widget breaks both |
| `screen-capture` (`compare`) | A local before/after preview ahead of `screen-capture:attach` | **No.** The deliverable is the PR comment. Whether a widget can load local image files is untested |
| `eval-authoring` | A chart of with/without scores in `diagnose-scores` or `run-evals` | **No.** `claude plugin eval` already writes `report.html` ([docs](https://code.claude.com/docs/en/plugin-evals#html-report)), and these skills are themselves graded on reply text |

Only these four were read. Going by name alone, no other plugin under `plugins/` produces
visual output, but their skill files were not read, so "no better candidate" is not
established.

## Untested or undocumented

- That `mcp__visualize__*` exists outside Claude Code Desktop (CLI, VS Code, SDK, T3 Code).
- That the tools reference lists no widget tool: the page was fetched but not read in full.
- Any official documentation of `show_widget`, `read_me` or `read_widget_context`.
- The `sendPrompt` and `read_widget_context` round trip, and what state the latter returns.
- Whether widget tools are present, absent or mockable under `claude plugin eval`.
- Whether a widget can read local files or images, or use `localStorage`.
- Whether the two open bugs in section 3 still reproduce, and what fixed the two closed ones.
- The Desktop changelog: the changelog URL served the Desktop reference page instead.

## Decision

The research recommended documenting the fallback only. The decision taken afterwards is to
adopt widgets as an optional addition to text output: the `inline-widgets` plugin and the
opt-in `inline-widgets` convention. The limits above still apply: text output stays
complete without the widget, and a skill reads a form's answer from the user's next
message (stated by the `elicitation` module of `read_me`; observed, 2026-12), not from the
widget's state. `ask-form` draws an inline form where the tool exists and keeps its HTML page
as the fallback. This went ahead of the spike in
[#1181](https://github.com/dfadler/agent-config/issues/1181), so its tab-switch and
render-failure questions are still open. The one-line reply of the inline form does not repeat
the questions, so a form that fails to render shows the user no questions until they say so;
the skill then builds the HTML page. A form that renders but returns no answers is handled the
same way.

## Sources

- https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork
- https://claude.com/blog/claude-builds-visuals (12 March 2026, updated 22 April 2026)
- https://code.claude.com/docs/en/plugin-evals
- https://code.claude.com/docs/en/plugins/mods/overview
- https://code.claude.com/docs/en/vs-code-guide
- https://code.claude.com/docs/en/desktop
- https://claude.com/docs/connectors/building/mcp-apps/getting-started
- https://github.com/anthropics/claude-code/issues/100725, /110712, /92294, /90594
