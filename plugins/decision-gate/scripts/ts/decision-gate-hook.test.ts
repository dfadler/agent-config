import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findClaims, flagged, runHook } from "./decision-gate-hook.ts";

const ev = (tool_name: string, tool_input: unknown) => JSON.stringify({ tool_name, tool_input });
const plan = (p: string) => ev("ExitPlanMode", { plan: p });
const decision = (out: string): string | undefined =>
  /"permissionDecision":"(\w+)"/.exec(out)?.[1];

describe("flagged", () => {
  it.each([
    "The rate limit is 5000 requests per hour.",
    "Output is limited to 200 lines.",
    "The default is `warn` for this setting.",
    "It defaults to 30 seconds.",
    "The timeout is 10 minutes.",
  ])("flags one strong claim: %s", (s) => {
    expect(flagged(s)).toEqual([s]);
  });

  it("needs two weak claims", () => {
    expect(flagged("Playwright supports WebKit.")).toEqual([]);
    expect(flagged("Playwright supports WebKit. `claude -p` ignores hooks.")).toHaveLength(2);
  });

  it.each([
    "The rate limit is 5000 per hour (see https://docs.github.com/rest).",
    "The limit is 5 per docs.",
    "The default is `warn` (verified in scratch-guard-hook.ts:30).",
    "The default is `warn`, unverified.",
    "I ran it: the timeout is 10 minutes.",
    "The limit is 20, per the hooks guide.",
  ])("exempts a sourced or marked sentence: %s", (s) => {
    expect(flagged(s)).toEqual([]);
  });

  it("ignores code fences and quoted lines", () => {
    expect(flagged("```\nthe limit is 5\n```\n> the default is 3")).toEqual([]);
  });

  it("ignores ordinary plan prose", () => {
    const p = "## Plan\n1. Add the hook.\n2. Write tests for the check.\n3. Run lint.\nThe hook asks on a match.";
    expect(flagged(p)).toEqual([]);
  });

  it("classifies strong and weak separately", () => {
    const f = findClaims("The limit is 5. Foo supports bar.");
    expect(f.strong).toHaveLength(1);
    expect(f.weak).toHaveLength(1);
  });
});

describe("runHook", () => {
  it("asks on an unsourced plan claim, never denies", () => {
    const out = runHook(plan("Step 1.\nThe default is 30 seconds."), {});
    expect(decision(out)).toBe("ask");
    expect(out).toContain("The default is 30 seconds.");
    expect(out).toContain("DECISION_GATE=off");
  });

  it("stays quiet on a clean plan", () => {
    expect(runHook(plan("Add a test and run it."), {})).toBe("");
  });

  it("is off with DECISION_GATE=off", () => {
    expect(runHook(plan("The limit is 5."), { DECISION_GATE: "off" })).toBe("");
  });

  it("checks gh issue create and gh pr create commands", () => {
    const c = (cmd: string) => decision(runHook(ev("Bash", { command: cmd }), {}));
    expect(c(`gh issue create --title t --body "The limit is 5 items."`)).toBe("ask");
    expect(c(`cd x && gh pr create --body "The default is on."`)).toBe("ask");
    expect(c(`gh issue create --body "The limit is 5 (see https://example.com)."`)).toBeUndefined();
  });

  it("ignores other Bash commands, other tools and bad input", () => {
    expect(runHook(ev("Bash", { command: `echo "the limit is 5"` }), {})).toBe("");
    expect(runHook(ev("Bash", { command: `gh issue comment 1 -b "the limit is 5"` }), {})).toBe("");
    expect(runHook(ev("Edit", { plan: "the limit is 5" }), {})).toBe("");
    expect(runHook(ev("ExitPlanMode", {}), {})).toBe("");
    expect(runHook("not json", {})).toBe("");
  });

  it("caps the claims it lists", () => {
    const many = [1, 2, 3, 4, 5].map((n) => `The limit is ${String(n)}.`).join("\n");
    expect(runHook(plan(many), {})).toContain("(+2 more)");
  });
});

describe("script entrypoint", () => {
  it("reads stdin and writes the decision", () => {
    const r = spawnSync("node", [join(import.meta.dirname, "decision-gate-hook.ts")], {
      input: plan("The limit is 5."),
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(decision(r.stdout)).toBe("ask");
  });
});
