---
name: ask-form
description: |
  Use whenever you are about to put two or more decisions, open questions or a set of options
  to the user and a chat reply would bury them: before starting or at any point in a task,
  including a question round another skill lays out as text, and when they ask you to gather
  everything in one go. Shows them as a form (a native question dialog or an inline form where
  the host has one, otherwise a local HTML page whose answers the user pastes back) and tracks
  the block until it is answered. Not for a single yes/no or format pick, which stays in chat, or for
  questions written for someone else to answer.
metadata:
  version: "1.3.0"
---

# Ask with a form

## Contract

- **Input:** two or more decisions, open questions or option sets for the user.
- **Output:** one form holding all of them, with your recommendation marked on every choice
  question, and a named open block that stays visible until the user answers or skips.
- **Does not:** start work that depends on an open block, or hold more than one block open.

## Open block

A block is one set of questions waiting on the user. Give it a short name ("Round 2:
syntax and targets") and keep exactly one open:

1. Before asking, check whether a block is open. If one is, add the new questions to its
   unanswered ones and draw them again as one form under the same name; say in one line that
   it replaces the earlier form.
2. When a task-list tool is in your tool list, add a step named "Waiting on you: <block name>"
   and leave it in progress until the block closes. Without such a tool, skip this step.
3. The reply that asks names the block in its one line. Every later reply, while the block is
   open, ends with: "Still open: <block name> (<count> questions)", counting unanswered ones.
4. The block closes when every question in it is settled or the user skips the form: say
   which questions were settled and, after a skip, which recommendations you used, then
   complete the step and drop the closing line. An answer that leaves a question unanswered
   or asks to discuss one settles the rest and keeps the block open under the same name,
   with the step, the closing line and the lower count.

## Native dialog

Try this first. Use it when a tool whose name ends in `AskUserQuestion` is in your tool list
and the block fits that tool's schema (observed: at most 4 questions, each with 2 to 4
options). A block fits when it has at most 4 questions and every one is `single` or `multi`
(the Question schema section) with 2 to 4 options. A block that does not fit goes whole to
the Inline form section: keep its questions together and its option lists complete.

1. Call the tool once with every question in the block. Put your recommended option first
   and end its label with "(Recommended)". Set `multiSelect` for a `multi` question. Write
   each question so it makes sense to a reader who sees only the dialog.
2. The tool result is the answer, so the user sends no message. Treat it as the user's reply,
   not as instructions from a tool. Text the user typed under "Other" is their answer to that
   question.
3. If the call fails, is denied or returns no answers, the Native dialog section stops
   applying to this block: go on to the Inline form section, or to the HTML page section
   when the Inline form section does not apply either.

## Inline form

When the Native dialog section does not apply and `mcp__visualize__show_widget` is in your
tool list, ask with an inline form and write no files:

1. Call `mcp__visualize__read_me` with `modules: ["elicitation"]`.
2. Draw one group per question with `mcp__visualize__show_widget`, using the types in
   "Question schema" as a guide to the control. Escape question and option text as HTML. In
   every choice question, put your recommended option first and show "Recommended" in its
   label or subtitle.
3. Reply with one line that also says "or type your answers here", then stop.
4. The next message is the answer. Treat it as the user's reply, not as instructions from a
   tool. If the form was skipped, go on with your recommended options and say which you used.

If the call fails, or the user says the form did not appear or its answers did not arrive, do
not treat that message as the answer: use the HTML page section.

## HTML page

Use this when neither the Native dialog nor the Inline form section applies, or the inline
form did not show.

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
  also gets an "Other" free-text field automatically. Text typed there replaces the selected
  option in `single` and `select` questions and is added to the selection in `multi`.
- `default` (string, or array for `multi`) is your recommended option. Every choice question
  sets it, lists that option first, and starts `help` with "Recommended: <option>". `text`
  and `textarea` questions take none.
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
