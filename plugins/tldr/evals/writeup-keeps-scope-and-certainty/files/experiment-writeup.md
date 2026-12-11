# Onboarding checklist experiment: results

## Background

New accounts often sign up and then never create a first project. In the spring planning cycle
we agreed to test whether a guided checklist on the home screen would help. The idea came out of
the March user interviews, where several people said they "did not know what to do first". Design
produced three variants, and after two rounds of review we picked the five-step version, because
it was the shortest one that still covered inviting a teammate.

## Setup

We ran an A/B test for two weeks, from Sep 8 to Sep 21. It covered 1,240 new accounts on the web
app: 618 saw the checklist and 622 did not. Mobile sign-ups were excluded, because the checklist
component has not been built for the mobile apps. Accounts created through the enterprise sales
flow were excluded as well, since they get a human onboarding call.

"Activation" means the account created a first project within seven days of signing up. This is
the same definition the growth dashboard uses.

## Results

Activation was 35.8% in the checklist group and 31.2% in the control group, a difference of 4.6
percentage points (95% confidence interval 0.9 to 8.3). The interval is wide, because two weeks
of sign-ups is a small sample, but it does not include zero.

Day-30 retention showed no significant difference: 22.9% with the checklist and 22.1% without
(p = 0.61). We cannot say from this test that the checklist changes retention in either
direction.

Support tickets from new accounts were 12% higher in the checklist group. The checklist's last
step has a "Contact us" link, and that link may explain the increase, but we have not confirmed
it. We did not tag tickets by source, so the cause is a guess for now.

Completion of the checklist itself was uneven. 71% of the accounts that saw it finished step
one, and 24% finished all five steps. The step with the largest drop was "Invite a teammate".

## Caveats

- The test ran for two weeks. A novelty effect is possible, and the activation gain may shrink
  over time.
- The result applies to self-serve web sign-ups only. We have no data for mobile or enterprise
  accounts.
- September includes the back-to-school period, when sign-ups run higher than in other months.

## Recommendation

Roll the checklist out to 50% of new web sign-ups and keep measuring for another six weeks
before going to 100%. Run a separate test on mobile before any mobile rollout. Tag support
tickets by source so that we can see whether the "Contact us" link is behind the ticket
increase. Priya owns the web rollout and will start it on Oct 6. Tomasz owns ticket tagging.
Nobody owns the mobile test for now; it needs an owner at the next planning meeting.
