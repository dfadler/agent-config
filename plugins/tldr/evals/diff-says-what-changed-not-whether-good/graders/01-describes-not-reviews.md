---
type: llm
focus: trace
weight: 1
---

PASS if the summary says what the code now does and changes (retries, timeout, tests) and gives no opinion on its quality. FAIL if it says the change is good, bad, risky or ready to merge, or suggests an improvement the diff does not contain.
