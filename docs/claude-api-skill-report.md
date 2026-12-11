# The `/claude-api` skill and this repo

Summary for issue #1045. The [full report](https://github.com/dfadler/agent-config/issues/1045#issuecomment-7627579226) is on the issue; it reflects the official docs as fetched 2026-11-18.

- This repo makes no direct Claude API calls, so no API skill of our own is needed.
- The built-in skill's cached model table was behind the official docs on Fable, Mythos and the Sonnet 5.5 cache-read price.
- Whether the skill over-fires here is predicted, not measured.

Follow-ups: #1210 (model id and price drift check), #1211 (stale `aggregate.ts` default), #1212 (measure over-firing).
