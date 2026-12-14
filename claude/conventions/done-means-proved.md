## Done means proved

1. Before saying done, fixed, passing or verified, run the repo's check for the changed surface and quote the command and its result. Check: the quoted command appears in the tool calls of the same turn.
2. When that check could not run, or ran on a different surface than the reproduction, write "not run" or "inconclusive". Check: `grep -niE "not run|inconclusive"` on the final message when no run happened.
3. To get green, change the code; when you must skip, delete or loosen a test, threshold or lint rule, or add `@ts-ignore`, `eslint-disable`, `.skip` or `.only`, say so and give the reason. Check: `git diff | grep -nE '^\+.*(\.skip|\.only|@ts-ignore|eslint-disable)'` is empty, or the final message names each hit.
4. State a speed, size or productivity figure only after measuring it the same way before and after; otherwise write "not measured". Check: `grep -nE "[0-9]+(\.[0-9]+)?\s*(%|x|ms)"` on the final message returns only measured figures.
