# Using the Claude API from this repo: do we need our own skills or scripts?

Report for issue #1045. Decision aid: how this repo touches the Claude API today, what the built-in `/claude-api` skill adds, what the API offers that we could use, and what to build (if anything).

Method: grep of this repo, a read of the skill's files, and official docs fetched 2026-11-18. No prompts were run and no paid evals. The reference video in the issue comment was not watched. Statements about when the skill fires are predictions from its description, not observed runs.

## Bottom line

1. **This repo makes no direct Claude API calls.** Model spend flows through Claude Code sessions and `claude plugin eval`. So the API features worth knowing (caching, batch, structured outputs) have no consumer here today, and there is nothing for a "how to call the API" skill of ours to guide.
2. **Do not write our own API skill.** The built-in `/claude-api` skill already covers SDK usage, migration and prompt audits, and mostly tracks the docs.
3. **The one real gap is a drift check on the model ids and prices we hardcode.** Candidate script below, needs your call on credentials.
4. **Open question that needs a measured run:** whether `/claude-api` over-fires in this repo. Cheap to test, so test before adding any steering text.

## How this repo touches the API today

| Surface | Where | API-shaped detail |
|---|---|---|
| Eval runs | `plugins/eval-authoring/scripts/ts/run-evals/` wrapper around `claude plugin eval` | `DEFAULT_MODEL` and `DEFAULT_JUDGE_MODEL` are both `claude-sonnet-5-5` (`tiers.ts:171-172`); `--max-cost-usd` caps spend |
| CI evals | `docs/plugin-eval-ci.md` | Auth by `CLAUDE_CODE_OAUTH_TOKEN`, not an API key |
| Audit plugin | `plugins/gha-ci-audit/scripts/ts/gha-ci-audit/aggregate.ts:196` | `--model` defaults to the label `claude-sonnet-4-6` |
| Cost analysis | `docs/usage-optimization.md` | Covers Claude Code cost; §7 notes no direct invocation in this repo's workflows |
| Direct SDK/HTTP calls | none | grep for `@anthropic-ai/sdk`, `import anthropic`, `api.anthropic.com` finds only a doc mention and a test that scrubs `ANTHROPIC_API_KEY` from an environment |

Consequence: batch, caching, token counting and structured outputs apply to code that calls the Messages API. `claude plugin eval` does that internally and exposes none of those knobs to us, so we cannot adopt them from this repo.

## What the built-in `/claude-api` skill is

Source: `~/.claude/plugins/marketplaces/anthropic-agent-skills/skills/claude-api/` (checkout at commit `e4bb5d9`, 2026-11-16). `SKILL.md` is about 105 KB; `shared/` and per-language folders hold the rest and are read on demand (largest: `model-migration.md` 338 KB). It is not in this repo and nothing here references it.

- **Rules it imposes:** use the official SDK, never raw HTTP unless asked; never guess SDK signatures; default to `claude-opus-5-5` ("non-negotiable … never downgrade for cost"); default to adaptive thinking and streaming.
- **Subcommands:** `migrate`, `prompt-audit`, `upgrade` (Python SDK 0.x to 1.x), `cost-optimize`, `build-eval`, `preserved-thinking-migration`, `hillclimb`.
- **Trigger (frontmatter, lines 3-8):** fires when the prompt names Claude or Anthropic in any form, asks about LLM pricing or limits, or is an LLM-shaped task with no provider named. Skipped only when another provider is named or a project grep for `openai|genai|ollama|...` hits.

### Where it helps and where it gets in the way

- **Helps:** any future code here that calls the API; model migration (`migrate`); the Models API lookup guidance.
- **Overlap:** `prompt-audit` overlaps our `agent-writing` skill, and `build-eval`/`hillclimb` overlap `eval-authoring` in name, but they target apps that call the API, not `claude plugin eval` cases. Collision risk is low; nothing steers a session to one over the other.
- **Over-firing (predicted):** "Claude" appears in nearly every prompt in this repo (Claude Code, `CLAUDE.md`, plugin evals). By the description's letter the skill loads about 105 KB on tasks that never touch the API. The description does not exclude Claude Code work.
- **Skip rule (predicted):** it is a substring grep, so an unrelated `genai` or `ollama` hit anywhere in a project suppresses the skill by accident.
- **Convention conflict:** its forced `claude-opus-5-5` default disagrees with our cost-tiered evals (Sonnet 5.5 default). An explicit model choice from the user wins under its own text, so this bites only when the model is left unstated.
- **`cite-platform-claims`:** the skill says never answer pricing from memory, which agrees with us, but its own table is a cache, not an official doc (next section).

## Is its guidance current?

Model table labeled "cached: 2026-10-06". Compared with the [models overview](https://platform.claude.com/docs/en/about-claude/models/overview) and [pricing](https://platform.claude.com/docs/en/about-claude/pricing), fetched 2026-11-18:

| Claim | Skill | Official |
|---|---|---|
| Most capable widely released model | Fable 5.1, $10 / $50 | Fable 5.2 (`claude-fable-5-2`), $8 / $40; 5.1 is now an older row |
| Mythos | 5.1 | 5.2 exists (limited availability) |
| Opus 5.5 | $4 / $20, cache reads $0.20 | same |
| Sonnet 5.5 | $2 / $10, **cache reads $0.20** | $2 / $10, **cache reads $0.10** |
| Haiku 5.5 | $0.10 / $0.50 | same, for prompts up to 100K tokens; $0.50 / $2.50 above that |

Opus and Haiku rows hold. The Fable and Mythos rows are one release behind, and the Sonnet 5.5 cache-read price is double the official one. The skill hedges with a "cached" label and a Models API lookup, but a session that trusts the table will state wrong prices. Other claims in the file (for example that `budget_tokens` is rejected with a 400 on current models) were not individually checked.

## What the API offers (official docs, [features overview](https://platform.claude.com/docs/en/build-with-claude/overview))

Mapped to whether we could use it from this repo:

| Feature | What it does | Usable here? |
|---|---|---|
| [Models API](https://platform.claude.com/docs/en/api/models/list) | Lists models with `max_input_tokens`, `max_tokens`, `capabilities` | Yes, for a drift check, if we have an API key (unverified whether OAuth tokens work) |
| [Batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing) | Async batches at half price | Only with our own API calls; not through `claude plugin eval` |
| [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) | Cache reads cost a fraction of base input (see pricing) | Same; Claude Code does its own caching, see `docs/usage-optimization.md` §2 |
| [Token counting](https://platform.claude.com/docs/en/build-with-claude/token-counting) | Counts tokens before sending | Could size skill/CLAUDE.md files; needs an API key |
| [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) | Constrains output to a JSON schema | Only if we add a direct-API judge or grader |
| [Effort](https://platform.claude.com/docs/en/build-with-claude/effort), [thinking](https://platform.claude.com/docs/en/build-with-claude/thinking) | Control token spend per response | Via Claude Code settings, not API params |

## Recommendations

1. **No new skill now.** Revisit only if a plugin starts calling the API directly; then the built-in skill plus a short pointer in that plugin is enough.
2. **Model-id drift check (candidate script, small).** Compare the ids and prices hardcoded in `tiers.ts` and `aggregate.ts` against the official models page (or the Models API). Decide first: use the public docs page (no credentials) or an API key (more reliable, adds a secret). Also update the stale `claude-sonnet-4-6` default in `aggregate.ts` separately; it is a label, not a behavior bug.
3. **Measure the over-firing question** with about six prompts (Claude Code question, `CLAUDE.md` edit, SDK change, OpenAI task, unstated-provider summarizer, plugin eval task) with and without the skill. This is a paid run and needs your go-ahead. Only if it over-fires, add a one-line convention saying not to load `/claude-api` for Claude Code, plugin or eval work.
4. **Optionally report upstream** the stale Fable/Mythos rows and the Sonnet 5.5 cache-read price.

None of these are filed as issues.
