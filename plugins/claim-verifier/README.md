# claim-verifier

A read-only subagent that checks factual claims without seeing the author's
reasoning, so the agent that wrote a premise does not also confirm it. See
`agents/claim-verifier.md` for the input, tiers and return format.

## When to spawn one

Spawn it when all three hold:

1. The claim is a capability, limit, default, version, path, flag or behavior.
2. The plan, design, issue or PR body changes if the claim is false.
3. You wrote the claim, or a source you read asserted it, and your only backing
   is memory or inference (tier 4), or you hold a hypothesis it supports.

Skip it when one grep or one doc page settles the claim, the user stated it, or
you verified it earlier this session.

Cost: one call per decision, not per claim. Batch up to 5 claims in one call; the
agent verdicts each separately. Pass the claim and sources only.

## Where it lives

A new plugin, because the existing reviewers do other jobs: `adversarial-reviewer`
hunts code defects (opus) and `docs-staleness-checker` audits doc prose against
code. Neither takes a bare claim, and the independence rule (no author reasoning)
is the point of this one. Plugins load by glob in `setup.sh`, so nothing else
registers it.
