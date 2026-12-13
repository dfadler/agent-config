---
name: add-widgets
description: |
  ALWAYS invoke when writing or editing a skill whose results include numbers to compare,
  a diagram, a before/after or several questions for the user, and when asked to add inline
  widgets to a skill or audit skills for them. Returns the text to add, or an audit table
  with proposed diffs. Not for drawing a widget in an ordinary reply, published artifacts,
  or chart styling.
metadata:
  version: "1.0.0"
---

# Widget support in skills

## Contract

- **Input:** a skill being written or edited, or a request to audit existing skills.
- **Output:** the widget instruction added to the skill, or an audit table plus proposed diffs.
- **Does not:** apply an audit diff the user has not chosen, or restate the host's widget
  design rules (`mcp__visualize__read_me` returns those).

Read [references/inline-widgets.md](references/inline-widgets.md) before the first
decision: it lists the host limits behind these rules.

## Decide whether a widget helps

When two rows match, the lower row wins: a result the skill already prints as a table gets no chart.

| The skill's result | Widget |
| --- | --- |
| Values compared across items, or over time | chart |
| A flow, hierarchy or architecture with several parts | diagram |
| A visual before and after | mockup |
| Two or more questions the user must answer | form |
| One value, a short answer, a table, code, a log | none, use text |
| A file or comment that a later step or another person reads | none for that output; a widget may only preview it |

## Add the instruction

Place this where the skill produces that result, with `<what>` filled in:

```markdown
If `mcp__visualize__show_widget` is in your tool list, also draw <what> as a widget
(call `mcp__visualize__read_me` first). The reply text states the full result without it.
```

A form replaces the skill's other way of asking instead of adding to it. Write that, when the
tool is present, the skill draws the form, replies with one line that also invites a typed
answer, and reads the answer from the user's next message. Say what a skipped form means.

Check each of these before finishing:

- The skill produces the same files and reply text with the widget tool absent.
- The widget shows data the skill already has; sample or estimated values are labelled.
- A form has a typed-reply path: the skill says what to ask in chat without the tool.
- The skill's eval graders read reply text or files, never the widget.

## Audit existing skills

1. Ensure the scope is known: the skills the user named, or the output of
   `find <repo root> -name SKILL.md -not -path '*/node_modules/*'`.
2. For more than three skills, give a read-only sub-agent the absolute repo root, the file
   list, the scratchpad path and the decision table. It returns one row per skill with a
   `file:line` for the output it judged, in at most 60 lines. When the scope has more than
   50 skills, split the file list into batches of 50 and start one sub-agent per batch.
3. Report one table: skill, result it produces, widget or none, reason. Merge the rows from
   every batch; every skill in scope has a row.
4. Show a diff for each row marked for a widget and ask which to apply. Apply only those.
