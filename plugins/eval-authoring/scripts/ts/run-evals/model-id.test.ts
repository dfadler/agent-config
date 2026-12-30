import { describe, expect, it } from "vitest";
import { isAlias, resolveModelIds } from "./model-id.ts";
import { fakeIo, spawned } from "./test-support.ts";

const probes = (s: ReturnType<typeof fakeIo>): string[] =>
  s.calls.filter((c) => c.args[0] === "-p").map((c) => c.args[c.args.indexOf("--model") + 1] ?? "");

describe("isAlias", () => {
  it("treats claude- ids as pins and everything else as an alias", () => {
    expect(isAlias("claude-sonnet-5-5")).toBe(false);
    expect(isAlias("sonnet")).toBe(true);
    expect(isAlias("opus")).toBe(true);
  });
});

describe("resolveModelIds", () => {
  it("probes each distinct alias once and maps it to the id in modelUsage", async () => {
    const s = fakeIo({ onProbe: (a) => spawned({ stdout: JSON.stringify({ modelUsage: { [a.includes("opus") ? "claude-opus-5-5" : "claude-sonnet-5-6"]: {} } }) }) });
    const r = await resolveModelIds(s.io, ["sonnet", "sonnet", "opus"]);
    expect(r).toEqual({ ok: true, ids: new Map([["sonnet", "claude-sonnet-5-6"], ["opus", "claude-opus-5-5"]]) });
    expect(probes(s)).toEqual(["sonnet", "opus"]);
  });

  it("uses a full id as given, without a probe", async () => {
    const s = fakeIo();
    const r = await resolveModelIds(s.io, ["claude-opus-5-5"]);
    expect(r).toEqual({ ok: true, ids: new Map([["claude-opus-5-5", "claude-opus-5-5"]]) });
    expect(probes(s)).toEqual([]);
  });

  it.each([
    ["a failing probe", spawned({ status: 1 })],
    ["output that is not JSON", spawned({ stdout: "oops" })],
    ["no model in modelUsage", spawned({ stdout: JSON.stringify({ modelUsage: {} }) })],
    ["two models in modelUsage", spawned({ stdout: JSON.stringify({ modelUsage: { "claude-a": {}, "claude-b": {} } }) })],
  ])("refuses %s rather than recording the alias", async (_name, reply) => {
    const r = await resolveModelIds(fakeIo({ onProbe: () => reply }).io, ["sonnet"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain("cannot resolve model alias `sonnet`");
  });
});
