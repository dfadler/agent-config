# Using the Claude API, and the `/claude-api` skill

Summary for issue #1045. The [full how-to guide](https://github.com/dfadler/agent-config/issues/1045#issuecomment-7627579226) is on the issue; it reflects the official docs as fetched 2026-12-13.

- The API is separate from a Claude Code subscription and needs a Claude Console account. Max, Ultra and Team plans include monthly API credits (Claude Code excluded).
- The guide covers, for each capability, how to turn it on, its limits and its price: structured outputs, Batch (half price), prompt caching, token counting, the Models API, the Agent SDK and Managed Agents.
- The built-in `/claude-api` skill has subcommands for migration, prompt audits, cost and latency work, and eval building. Its model table matched the official pricing page on 2026-12-13.
- Not tested: whether the skill loads on prompts that never touch the API (a paid run).

Follow-ups: #1210 (model id and price drift check), #1211 (stale `aggregate.ts` default), #1212 (measure over-firing).
