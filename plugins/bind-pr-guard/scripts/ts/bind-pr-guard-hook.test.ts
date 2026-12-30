import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "./bind-pr-guard-hook.ts";

const URL = "https://github.com/o/r/pull/1";
const call = (
  opts: { head?: string; mine?: string; env?: Record<string, string>; stdin?: string } = {},
) => {
  const out: string[] = [];
  const code = run({
    env: opts.env ?? {},
    stdin: opts.stdin ?? JSON.stringify({ cwd: "/w", tool_input: { url: URL } }),
    out: (t) => out.push(t),
    headBranchOf: () => opts.head,
    currentBranch: () => opts.mine,
  });
  return { code, out: out.join("") };
};

const decision = (out: string): unknown => JSON.parse(out);

describe("bind-pr-guard hook", () => {
  it("is silent when the PR head is the session's branch", () => {
    expect(call({ head: "feat-x", mine: "feat-x" })).toEqual({ code: 0, out: "" });
  });

  it("asks when the PR head is another branch", () => {
    const r = call({ head: "other", mine: "feat-x" });
    expect(r.code).toBe(0);
    expect(decision(r.out)).toMatchObject({
      hookSpecificOutput: { permissionDecision: "ask" },
    });
    expect(r.out).toContain(URL);
    expect(r.out).toContain("other");
  });

  it("asks when the lookup fails, even if both sides are undefined", () => {
    expect(decision(call({}).out)).toMatchObject({
      hookSpecificOutput: { permissionDecision: "ask" },
    });
  });

  it("asks when the session branch is unknown", () => {
    expect(call({ head: "feat-x" }).out).toContain('"ask"');
  });

  it("is silent when off", () => {
    expect(call({ head: "a", mine: "b", env: { BIND_PR_GUARD: "off" } }).out).toBe("");
  });

  it("fails open on bad input", () => {
    expect(call({ stdin: "not json" })).toEqual({ code: 0, out: "" });
    expect(call({ stdin: JSON.stringify({ tool_input: { url: 42 } }) })).toEqual({ code: 0, out: "" });
  });
});

describe("entrypoint (spawned)", () => {
  it("asks for an unreachable PR and exits 0", () => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, "bind-pr-guard-hook.ts")], {
      input: JSON.stringify({ cwd: "/", tool_input: { url: URL } }),
      encoding: "utf8",
      env: { PATH: "" },
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('"permissionDecision":"ask"');
  });
});
