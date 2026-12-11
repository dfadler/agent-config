# Diagnosing a failing or misbehaving service

A "why is X broken" or "X won't start" request is a Tier 1 diagnostic phase
followed by a Tier 2 fix, not a single step — resist naming the fix before
the diagnosis actually supports it, even when the symptom looks familiar.

1. **Status first**: `systemctl status <unit>`. This alone often names the
   failure directly (a crashed process, a failed config test, an unmet
   dependency) and tells you what to look at next, before touching logs at
   all.
2. **Bounded logs next, scoped to the unit**: `journalctl -u <unit> --since
   <window>` or `-n <N>` — not a bare `-f`/`--follow` (see Tier 1 in SKILL.md),
   and not an unscoped read of the entire system log when the unit name is
   already known. Widen the time window only if the first read doesn't
   explain it.
3. **State the diagnosis before proposing the fix.** "The status output
   shows `(dead) failed` and the log shows a syntax error at
   `nginx.conf:12`, so the fix is correcting that line and reloading" is a
   diagnosis someone can check against the evidence. "Let's restart it and
   see" is a guess wearing a diagnosis's clothes — it may work, but it
   didn't come from reading the evidence, and Tier 2's "state the exact
   command and target" requirement means the target should follow from
   what was actually found, not from the symptom alone.
4. **Apply the Tier 2 procedure for the fix itself** (state the command,
   get the go-ahead, run it), **then re-check** status/logs afterward to
   confirm the fix actually took — `active (running)` immediately after a
   config reload does not prove the underlying problem is gone if the
   failure was intermittent or config-validation-only; re-reading the same
   status/log source you diagnosed from is what closes the loop.
