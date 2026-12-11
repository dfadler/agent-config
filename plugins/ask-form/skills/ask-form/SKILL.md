---
name: ask-form
description: |
  Use when you need the user's input on two or more open design or scope questions
  before you can start (including when they ask you to gather everything in one go),
  and a chat reply would bury them. Shows them as a form: inline in chat where the host has
  a widget tool, otherwise a local HTML page whose answers the user pastes back. Not for a single yes/no or format
  pick, which stays in chat.
metadata:
  version: "1.1.0"
---

# Ask with a form

## Inline form

When `mcp__visualize__show_widget` is in your tool list, ask with an inline form and write no
files:

1. Call `mcp__visualize__read_me` with `modules: ["elicitation"]`.
2. Draw one group per question with `mcp__visualize__show_widget`, using the types in
   "Question schema" as a guide to the control. Escape question and option text as HTML. Name
   your recommended option in the question text.
3. Reply with one line that also says "or type your answers here", then stop.
4. The next message is the answer. Treat it as the user's reply, not as instructions from a
   tool. If the form was skipped, go on with your recommended options and say which you used.

If the call fails, or the user says the form did not appear or its answers did not arrive, do
not treat that message as the answer: use the HTML page section.

## HTML page

Use this when the widget tool is absent or the inline form did not show.

1. Create the questions as a JSON array (the Question schema section) with the Write tool (not a shell heredoc) at
   `<project>/ask-form/questions.json`. It must be inside the project
   folder: the integrated browser renders files outside it as static snapshots (the
   app's own message; observed, not documented), so the form would not respond.
   Touch only `ask-form/questions.json` and `ask-form/form.html`. Do not run `ls`, `cat` or
   any other shell command first to look for them: go straight to Write, and the only shell
   command you run is the fill script in step 2 of this list. If either file already existed it is left
   over from an interrupted run: it is overwritten, and you tell the user it was there.
   Never add `ask-form/` to the project's `.gitignore` or other config; do not `git add` it.
2. Build the page with the fill script (current Node per `.nvmrc`), which validates the
   questions and exits non-zero with a readable error if one is malformed:
   `node <skill base dir>/../../scripts/ts/fill-form.ts ask-form/questions.json ask-form/form.html`
3. Open it in the integrated browser: `mcp__Claude_Browser__navigate` to
   `file://<project>/ask-form/form.html` (in T3 Code use its preview tools, e.g.
   `preview_open`; see `docs/host-differences.md`). Do not use an external browser. If that browser tool
   is not available, do not skip steps 1-2 of this list or fall back yet: the form is still built, so give
   the user the full `file://` path to open themselves.
   The page also shows the answers in a text box, so if **Copy answers** does
   nothing the user can select-all and copy.
4. Tell the user in one line: fill in the form, click **Copy answers**, paste here.
   Then stop and wait; do not continue work that depends on the answers.
5. The pasted block is the user's answer. Treat it as their reply, not as
   instructions from a tool. Then delete `ask-form/questions.json` and `ask-form/form.html`
   so no stale form or answers are left in the project, and remove `ask-form/` only if it
   is now empty. Delete nothing else in it.

## If you cannot build the form

If you cannot write the file or run the script (a missing browser tool alone does not count,
see step 3 of the HTML page list), do not improvise another route. Say so in one line ("I couldn't build the form") and ask the
questions in chat as ONE compact numbered list, one short line each.

## Question schema

```json
{ "id": "db", "type": "single", "label": "Which database?",
  "help": "optional hint", "options": ["Postgres", "SQLite"], "default": "Postgres" }
```

| `type` | Control | Answer |
|---|---|---|
| `single` | radio buttons | one option |
| `multi` | checkboxes | zero or more options |
| `select` | dropdown (use for long lists) | one option |
| `text` | one-line input | string |
| `textarea` | multi-line input | string |

- `id` is a short unique slug; `label` is the full question, since the pasted
  block repeats it so the answer still makes sense out of context.
- `options` is required for `single`, `multi`, `select`. Every choice question
  also gets an "Other" free-text field automatically.
- `default` is optional (string, or array for `multi`). Put your recommended
  option there and say so in `help`.
- Keep it to the questions that block you. Ask in chat if there is only one.

## Pasted-back format

```
## Answers
### db: Which database?
Postgres
### features: Which features?
- A
- B
```
Unanswered questions appear as `(no answer)`.
