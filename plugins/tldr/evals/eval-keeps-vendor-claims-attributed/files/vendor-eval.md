# Stratus DB evaluation notes

Author: platform team. Status: draft for the architecture review.

## Why we are looking

Our current database contract (Corvid, $150,000 a year) renews in June. Query latency on the
reporting workload has been the top complaint from internal users for two quarters. Stratus DB
approached us in January, and we agreed to a two-week trial.

## What Stratus says

From the Stratus sales deck and two calls with their solutions engineer:

- Queries run "up to 3x faster" than on Corvid.
- 99.99% uptime, backed by a service-level agreement.
- "Zero-downtime migration" using their replication tool.
- A reference customer in logistics cut its database spend by 40%.

Stratus quoted us $212,000 a year for our current data volume.

## What we measured

We ran the trial from Mar 2 to Mar 13 on a copy of production data, replaying one week of real
traffic.

- **Read-heavy workload (reporting).** p95 latency was 1.4x faster than Corvid (410 ms against
  575 ms).
- **Write-heavy workload (event ingestion).** p95 latency was slower than Corvid: 0.8x the
  speed (62 ms against 50 ms). Ingestion is about 60% of our total database load.
- **Availability.** The trial cluster had one outage of 38 minutes on Mar 9. Stratus attributes
  it to the trial tier, which runs on shared infrastructure, and says that production tiers are
  isolated. We have no way to check that from the trial.
- **Migration.** We did not test the replication tool. Our schema uses two extension types that
  the tool's documentation lists as "partially supported", and Stratus could not tell us what
  that means in practice.
- **Cost.** We could not verify the reference customer's 40% saving. At the quoted price,
  Stratus would cost us $62,000 a year more than Corvid, before any migration work.

## Open questions

1. Does the write-path slowdown hold at production scale, or is it a tuning problem? Stratus
   offered a tuning session; it has not happened.
2. Does the production tier behave differently from the trial tier on availability?
3. What does "partially supported" mean for our two extension types?

## Recommendation

We are not ready to recommend for or against Stratus. The read-path gain is real but smaller
than advertised, the write path got slower, and the three claims that matter most for a
migration (uptime, zero downtime, cost) are untested. We recommend asking Stratus for a
four-week extension of the trial on a production-tier cluster, focused on the write-heavy
workload and a migration rehearsal. Corvid needs notice by May 1 if we are not renewing, so
the extended trial has to finish by Apr 24. Nadia owns the request to Stratus.
