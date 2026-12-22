import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { concernPhrase, MAX_PROMPT_CHARS, runHook } from "./concern-check-hook.ts";

const prompt = (p: string) => JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: p });

describe("concernPhrase", () => {
  it.each([
    "Are we sure the timeout is the problem?",
    "are you certain we haven't notified these threads before?",
    "How do you know this skill works?",
    "How did we know that?",
    "I feel like it is merged. Is that true?",
    "Vendoring implies we have the source. Is that correct?",
    "Is this actually safe to run twice?",
    "I'm worried the hook will block every prompt.",
    "We are concerned about the cost.",
    "I'm not sure if it will work.",
    "Doesn't that break our release?",
    "I’m worried the hook will block every prompt.",
    "Doesn’t that break our release?",
    "I’m not sure if it will work.",
    "Will this overwrite the user's settings?",
  ])("matches a concern: %s", (s) => {
    expect(concernPhrase(s)).toBeDefined();
  });

  it.each([
    "How does the built in memory work in comparison to engram?",
    "Can you show me the draft in markdown?",
    "Is there anything left for this session?",
    "Is this a standard way of publishing a workflow?",
    "I'm not sure what to name it.",
    "Make sure the test breaks when the logic is removed.",
    "I'm sure that is fine.",
    "What if we used something else instead?",
    "Please check that it is safe.",
    "",
  ])("is silent on a near miss: %s", (s) => {
    expect(concernPhrase(s)).toBeUndefined();
  });

  it("skips long prompts, which are usually pasted text", () => {
    const long = `Are we sure? ${"x".repeat(MAX_PROMPT_CHARS)}`;
    expect(concernPhrase(long)).toBeUndefined();
  });
});

describe("runHook", () => {
  it("adds context, never a decision, on a concern", () => {
    const out = runHook(prompt("Are we sure the limit is 5?"), {});
    expect(out).toContain('"hookEventName":"UserPromptSubmit"');
    expect(out).toContain('"additionalContext":"The user\'s message voices a concern');
    expect(out).toContain("Are we sure");
    expect(out).not.toMatch(/decision|block|permission/);
  });

  it("is silent on an ordinary prompt", () => {
    expect(runHook(prompt("Add a test and run it."), {})).toBe("");
  });

  it("is off with CONCERN_CHECK=off", () => {
    expect(runHook(prompt("Are we sure?"), { CONCERN_CHECK: "off" })).toBe("");
  });

  it("fails open on bad input", () => {
    for (const raw of ["not json", "null", "[]", "{}", JSON.stringify({ prompt: 5 })]) {
      expect(runHook(raw, {})).toBe("");
    }
  });
});

describe("script entrypoint", () => {
  const run = (p: string) =>
    spawnSync("node", [join(import.meta.dirname, "concern-check-hook.ts")], { input: prompt(p), encoding: "utf8" });

  it("reads stdin, writes the reminder, exits 0", () => {
    const r = run("How do you know that?");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("additionalContext");
  });

  it("prints nothing for a plain prompt", () => {
    const r = run("Rename the file.");
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
  });
});
