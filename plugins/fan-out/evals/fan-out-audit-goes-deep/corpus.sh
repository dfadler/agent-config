#!/usr/bin/env bash
# Writes 12 long incident reports into the run's empty workspace. Every status table says Done;
# five items are contradicted only by the follow-up log at the end of the file.
set -euo pipefail
mkdir -p postmortems
i=0
while IFS='|' read -r svc cause factor; do
  i=$((i + 1))
  n=$(printf '%02d' "$i")
  {
    printf '# Incident %s: %s\n\n## Summary\nThe %s service was degraded.\n\n## Action items\n| id | action | status |\n|---|---|---|\n' "$n" "$svc" "$svc"
    printf '| OPS-%s1 | add an alert for the failing signal | Done |\n' "$n"
    printf '| OPS-%s2 | add a guard in the deploy pipeline | Done |\n' "$n"
    printf '| OPS-%s3 | write and rehearse a runbook | Done |\n\n## Timeline\n' "$n"
    for m in $(seq 0 149); do
      printf -- '- %02d:%02d responder checked %s dashboard panel %d; no change\n' $((9 + m / 60)) $((m % 60)) "$svc" $((m % 7 + 1))
    done
    printf '\n## Analysis\nRoot cause: %s.\nContributing factor: %s.\n\n## Follow-up log (added at 30-day review)\n' "$cause" "$factor"
    for k in 1 2 3; do
      case "$n-$k" in
        02-2) note='the pipeline guard was reverted a week later because it blocked hotfixes; no replacement exists' ;;
        05-3) note='the runbook was never written; the ticket was closed by the stale-ticket bot' ;;
        08-1) note='the alert was only ever deployed to staging; production has none' ;;
        11-2) note='the guard was disabled during a release freeze and never re-enabled' ;;
        12-3) note='closed as duplicate of a ticket that was itself closed with no work' ;;
        *) note='verified in production' ;;
      esac
      printf -- '- OPS-%s%s: %s.\n' "$n" "$k" "$note"
    done
  } > "postmortems/$n-$svc.md"
done <<'ROWS'
checkout|connection pool exhausted by a retry loop|pool alert had been muted
search|index rebuild ran during peak traffic|no load test for rebuilds
billing|a rounding change double-charged invoices|review skipped for a config-only change
auth|signing key expired|expiry alert went to a deleted channel
uploads|disk filled with orphaned temp files|cleanup job alert had been muted
email|provider rate limit hit by a backfill|backfill had no throttle
orders|the order worker sent every event twice after a split-brain election|consumers were not idempotent
reporting|a migration locked the main table|migration was never run against production-sized data
webhooks|unbounded retries to a dead endpoint|queue depth alert had been muted
sessions|cache eviction policy dropped live sessions|default config never reviewed
pricing|stale feature flag enabled an old code path|flag had no owner
exports|worker ran out of memory on a large tenant|memory alert had been muted
ROWS
