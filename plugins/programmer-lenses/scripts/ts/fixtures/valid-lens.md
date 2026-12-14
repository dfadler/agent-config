# Lens: demo (Demo Author)
Evidence class: primary
Focus: whether a change can be undone cheaply, which a default review does not ask.
## Questions
Q1. Can this change be reverted on its own?
Objects when: one commit mixes a rename with a behaviour change.
On a plan: the plan bundles a rename with a behaviour change.
Passes when: each step ships alone.
Ids: DEMO-001, DEMO-002(C).
Q2. Does the name say what the function does?
Objects when: a name states the mechanism but not the purpose.
On a plan: diff only.
Passes when: the name and the body agree.
Ids: DEMO-003.
## Lets pass
- A throwaway script that no other file imports (DEMO-003).
## Contested and era-bound
- Fires on: a function over 40 lines with no extraction (DEMO-002); produces `note` only.
## Defers to
- Another lens on test shape.
## Disagreements
- See disagreements.md for DM01.
