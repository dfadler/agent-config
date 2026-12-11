---
status: accepted
---

# Eval judge model: the same model as the agent, from the `sonnet` alias, with the resolved id recorded

`DEFAULT_MODEL` and `DEFAULT_JUDGE_MODEL` in `plugins/eval-authoring/scripts/ts/run-evals/tiers.ts` are both the `sonnet` alias, so the agent and the judge are the same model and follow the latest Sonnet on the machine. The wrapper resolves each alias once per run (`model-id.ts`) and records the resolved id (`claude-sonnet-5-5` on 2026-12-11) in the result files, the baseline-cache key, the summary and committed baselines, so a score always names the model that produced it. A full `claude-...` id passed to `--model` or `--judge-model` is used as given: pin one for an A/B or to reproduce an older run. Decision: keep the judge the same as the agent, and change it only if `judge-agreement.ts` or `validate-judge` shows poor agreement with human labels. Only 9 of 97 `eval-authoring` cases have an `llm` grader, and Δ, the gated quantity, mostly cancels a shared judge bias.

Evidence, options and the full reasoning are in the [#955 comment](https://github.com/dfadler/agent-config/issues/955#issuecomment-6986322003). The paid A/B (2026-12-11, `claude-sonnet-5-5` against `claude-opus-5-5` as judge, 9 judged cases, 3 runs per arm, $12.28 list price) is in [this comment](https://github.com/dfadler/agent-config/issues/955#issuecomment-7628384899): mean Δ +0.48 against +0.52, inside the noise of that design, with the one large per-case gap on an ambiguous rubric. It does not show the two judges are equivalent, and Opus judge calls cost about 3x.

A judge change, and an alias that moves to a newer Sonnet, shifts every judged score, so it also needs a paid A/B, a regenerated `docs/eval-baselines/eval-authoring.json` and a recheck of the 0.14 Δ floor (#736).
