----------------------------- MODULE ChargeOnce -----------------------------
(* chargeOnce() in charge.ts, called for one order by several workers at once.
   Each action is one await in the code; workers can interleave between them. *)
EXTENDS Naturals
CONSTANTS
  Workers,      \* callers that handle the same order
  AtomicClaim   \* TRUE: the code. FALSE: sabotage, the claim becomes a read, then a write
VARIABLES pc, claimed, charges
vars == <<pc, claimed, charges>>

Init == pc = [w \in Workers |-> "claim"] /\ claimed = FALSE /\ charges = 0

Goto(w, from, to) == pc[w] = from /\ pc' = [pc EXCEPT ![w] = to]

\* db.claim: one INSERT ... ON CONFLICT DO NOTHING, so one step
Claim(w) == /\ AtomicClaim
            /\ Goto(w, "claim", IF claimed THEN "done" ELSE "charge")
            /\ claimed' = TRUE /\ UNCHANGED charges

\* Sabotage only
Look(w)  == /\ ~AtomicClaim
            /\ Goto(w, "claim", IF claimed THEN "done" ELSE "write")
            /\ UNCHANGED <<claimed, charges>>
Write(w) == Goto(w, "write", "charge") /\ claimed' = TRUE /\ UNCHANGED charges

\* gateway.charge
Charge(w) == Goto(w, "charge", "done") /\ charges' = charges + 1 /\ UNCHANGED claimed

Next == \E w \in Workers : Claim(w) \/ Look(w) \/ Write(w) \/ Charge(w)
Spec == Init /\ [][Next]_vars

ChargedAtMostOnce == charges <= 1
=============================================================================
