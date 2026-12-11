# Inline widgets: what a skill can rely on

"Observed" means seen in a Claude Code Desktop session and not found in official docs.

## Where widgets render

- Claude Code Desktop: `mcp__visualize__show_widget` and `mcp__visualize__read_me`
  (observed).
- claude.ai web and desktop chat, and Cowork, document
  [custom visuals](https://support.claude.com/en/articles/13979539-custom-visuals-in-chat-and-cowork);
  the same page says the mobile apps do not render them.
- Other hosts: treat the tool as absent unless it is in your tool list.

## Getting input back

- A submitted form arrives as the user's next message (observed: the `elicitation` module
  of `read_me`). A skill reads that message, not the widget's state.
- `sendPrompt(text)` puts text in the message box and the user sends it (observed).
- The `read_me` guidance says the file-upload control is hidden in "this app" (observed in
  Claude Code Desktop): ask for a path or pasted text.
- Users report forms losing state on a tab switch
  ([#100725](https://github.com/anthropics/claude-code/issues/100725)) and widgets not
  rendering while the tool reports success
  ([#110712](https://github.com/anthropics/claude-code/issues/110712)). Keep a typed-reply
  path.

## Evals

Graders read reply text, the trace, files and mock calls
([plugin-evals](https://code.claude.com/docs/en/plugin-evals#what-a-grader-can-look-at)).
What a widget displays is none of these.
