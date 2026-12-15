## Claude API work: load the skill, verify the table

When a task writes, changes or reviews code that calls the Claude API or an Anthropic
SDK, or states a Claude model id, Claude price, Claude limit or Claude migration path, invoke the built-in
`claude-api` skill before writing code or answering, without waiting to be asked. Then
confirm every model id and price against the official
[models](https://platform.claude.com/docs/en/about-claude/models/overview) and
[pricing](https://platform.claude.com/docs/en/about-claude/pricing) pages before stating
or hardcoding it: the skill's own table is a dated cache.

- Skip the skill for work on Claude Code itself (settings, `CLAUDE.md`, plugins, skills,
  `claude plugin eval` cases). That work makes no API calls, and the skill's description
  is broad enough to load on any mention of Claude.
- Its [documented triggers](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/claude-api-skill)
  are SDK imports, Claude API or Managed Agents work, and Claude model references.
- To hide it where it is unwanted, set `"claude-api": "off"` under `skillOverrides`
  ([skills docs](https://code.claude.com/docs/en/skills)). The override blocks invocation
  by name too, so remove it from that settings scope before any API work there.

Check: in a session that edits a file importing `anthropic` or `@anthropic-ai/sdk`, the
transcript shows the `claude-api` skill invoked before the first edit.
