import { describe, expect, it } from "vitest";
import { main, overrides, parseDefaults, type Known } from "./features.ts";
import { err, ok } from "./lib/result.ts";

const known: Known = {
  command: ["review"],
  plugin: ["alpha", "beta"],
  convention: ["one", "two", "three"],
  defaults: ["one", "two"],
};
const cfg = (features: Record<string, unknown>): string => JSON.stringify({ features });

describe("overrides", () => {
  it("is empty for an empty config, an empty features map, and all-true entries", () => {
    expect(overrides("{}", known)).toEqual(ok([]));
    expect(overrides(cfg({}), known)).toEqual(ok([]));
    expect(overrides(cfg({ "plugin/alpha": true, "command/review": true }), known)).toEqual(ok([]));
  });

  it("skips a disabled plugin or command and leaves the other plugin on", () => {
    expect(overrides(cfg({ "plugin/alpha": false, "command/review": false }), known)).toEqual(
      ok(["skip\talpha", "skip\treview"]),
    );
  });

  it("includes an opt-in convention, ignores true on a default, skips any convention set false", () => {
    expect(
      overrides(cfg({ "convention/three": true, "convention/one": true, "convention/two": false }), known),
    ).toEqual(ok(["conv-include\tthree", "conv-skip\ttwo"]));
    expect(overrides(cfg({ "convention/three": false }), known)).toEqual(ok(["conv-skip\tthree"]));
  });

  it.each([
    ["invalid JSON", "{", "not valid JSON"],
    ["a non-object file", "[]", "expected"],
    ["a non-object features value", '{"features": []}', "expected"],
    ["a non-boolean value", cfg({ "plugin/alpha": "block" }), "plugin/alpha: value must be true or false"],
    ["an unsupported kind", cfg({ "hook/alpha/x": false }), "hook/alpha/x: only plugin"],
    ["a malformed id", cfg({ "plugin/alpha/extra": false }), "plugin/alpha/extra: only plugin"],
    ["an unknown name", cfg({ "plugin/nope": false }), "plugin/nope: no such plugin"],
  ])("rejects %s", (_label, text, message) => {
    const r = overrides(text, known);
    expect(r.tag === "err" && r.error).toContain(message);
  });

  it("reports every problem, not just the first", () => {
    const r = overrides(cfg({ "plugin/nope": false, "command/nope": false }), known);
    expect(r).toEqual(err("plugin/nope: no such plugin; command/nope: no such command"));
  });
});

describe("parseDefaults", () => {
  it("drops comments and blanks and strips .md", () => {
    expect(parseDefaults("# c\n\none.md\ntwo.md # trailing\n")).toEqual(["one", "two"]);
  });
});

describe("main", () => {
  const files: Record<string, string> = {
    "/c.json": cfg({ "plugin/alpha": false, "convention/three": true }),
    "/d": "one.md\n",
    "/bad.json": cfg({ "plugin/nope": false }),
  };
  const io = {
    readFile: (p: string) =>
      p in files ? ok(files[p] ?? "") : err({ code: 1 as const, message: `cannot read ${p}` }),
  };
  const flags = ["--commands=review", "--plugins=alpha,beta", "--conventions=one,two,three"];

  it("prints one line per override", () => {
    expect(main(["overrides", "/c.json", "/d", ...flags], {}, io)).toEqual(
      ok("skip\talpha\nconv-include\tthree\n"),
    );
  });

  it("names the config file in a config error", () => {
    const r = main(["overrides", "/bad.json", "/d", ...flags], {}, io);
    expect(r.tag === "err" && r.error.message).toContain("/bad.json: plugin/nope: no such plugin");
  });

  it("fails when a file cannot be read, and rejects an unknown verb", () => {
    expect(main(["overrides", "/missing", "/d", ...flags], {}, io).tag).toBe("err");
    expect(main(["bogus", "/c.json", "/d"], {}, io).tag).toBe("err");
  });
});
