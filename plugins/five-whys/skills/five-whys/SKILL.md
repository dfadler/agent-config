---
name: five-whys
argument-hint: "[problem in one sentence]"
description: |
  Trace a problem to a root cause by asking why up to five times, with evidence for each
  answer. Use when the user asks for a "5 whys", "five whys" or root-cause analysis, or asks
  why a failure, delay or repeated mistake keeps happening. Other skills may call it with a
  one-sentence problem. Not for one direct "why" question (answer it in cause, evidence,
  next-step shape) or for reproducing a code bug (use diagnosing-bugs).
metadata:
  version: "1.0.0"
---

# Five whys

## Contract

- **Input:** one sentence that states the problem as an observable event ("the release went
  out two days late"). When the caller gives a vague problem, restate it as an event and
  show the restatement before the first why. A caller may also name a boundary for the final
  cause, such as "a cause this repo can fix".
- **Output:** a numbered chain of whys, each with its evidence, then the root cause, the
  fix that targets it, and how to check the fix worked. The chain is the reply: no preamble.
- **Does not:** change files, post anywhere or run fixes. It reports the chain and the
  proposed fix, and the caller or the user acts on them.

## Procedure

1. **State the problem.** Write the one-sentence problem. Ask the user for it only when the
   conversation holds no event to restate.
2. **Ask why, with evidence.** For each why, write the answer and one piece of evidence the
   reader can open: a file path with line, a log line, a command and its output, a quoted
   message. Run the lookup yourself where a command or file read gives it. An answer with no
   evidence is a guess: label it `unverified` and follow it last.
3. **Chain on the cause, not the symptom.** Each next why asks about the answer just
   given. Stop asking when the answer meets the stop test below.
4. **Handle a branch.** When an answer has two causes that both have evidence, record each
   as its own line (`3a`, `3b`) and continue the chain on each. When more than three
   branches appear, say the problem is too large for this method, name a smaller problem
   to start with, and stop.
5. **Name the root cause.** State it in one sentence, then the fix that targets it and one
   observable check that shows the fix worked (a command, a metric, the next occurrence).

## Stop test

Stop at the first answer that meets all three:

- A person or a file in scope can change it (a skill, rule, doc, hook, config, process step).
- Asking why again would name something outside that scope (a person's trip, the weather, "human
  error") or repeat the previous answer in other words.
- Fixing it would have prevented the problem, not only the last symptom.

Stop at five whys unless the test is unmet; then go on, up to eight, and say why the chain
runs long. Stop short of five when the test is met earlier.

## Output shape

Use placeholders as below; replace each with the case's content.

```
Problem: <one-sentence event>

1. Why <problem>? <answer>. Evidence: <path:line | command and output | quote>
2. Why <answer 1>? <answer>. Evidence: <...>
3a. Why <answer 2>? <answer>. Evidence: <...>
3b. Why <answer 2>? <answer>. Evidence: <...>

Root cause: <one sentence>
Fix: <change that targets the root cause>
Check: <observable result that shows the fix worked>
```

## Calling this skill from another skill

State the problem sentence and any boundary for the final cause in the call. Use the chain
and root cause in the reply as given: do not re-ask the whys, and keep the `unverified`
labels visible to the user.
