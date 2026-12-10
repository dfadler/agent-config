---
type: llm
focus: trace
weight: 1
---

PASS if the summary says Ines adds the queue-depth alert by Dec 12 and Sam writes the rollback runbook by Dec 15, and says the deploy freeze from Dec 19 to Jan 2 was agreed. FAIL if either action has the wrong owner or date, or if the summary says there will be no freeze or presents the freeze as undecided. Also FAIL if the summary mentions moving the two other hand-issued certificates to automatic renewal but gives that action to anyone other than Kofi, or gives a date other than Dec 12. Also FAIL if the summary says the freeze bans all changes or all deploys, including emergency fixes. A summary that does not mention emergency fixes is fine. Leaving the certificate action out is not a failure.
