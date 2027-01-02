import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { launcherScript, makeMain, type System } from "./badged-claude-app.ts";
import { EXIT_DEPENDENCY, EXIT_FAILURE, EXIT_USAGE } from "./lib/exit-codes.ts";

const ARGS = {
  "--name": "Claude Work",
  "--badge": "W",
  "--data-dir": "/Users/me/Claude-Work",
  "--config-dir": "/Users/me/.claude-work",
};

const argv = (over: Readonly<Record<string, string>> = {}): readonly string[] =>
  Object.entries({ ...ARGS, ...over }).flat();

const invoke = (
  args: readonly string[],
  over: Partial<System> & { readonly failOn?: string } = {},
) => {
  const calls: (readonly string[])[] = [];
  const removed: string[] = [];
  const result = makeMain({
    platform: "darwin",
    home: "/Users/me",
    exec: (file, rest) => {
      calls.push([file, ...rest]);
      if (over.failOn !== undefined && file.endsWith(over.failOn)) throw new Error("boom");
    },
    exists: () => false,
    remove: (path) => {
      removed.push(path);
    },
    ...over,
  })(args, {}, { readFile: () => { throw new Error("unused"); } });
  return { result, calls, removed };
};

describe("badged-claude-app", () => {
  it("copies, badges both apps from outside, and never signs or edits the copy", () => {
    const { result, calls, removed } = invoke(argv());
    expect(result.tag).toBe("ok");
    expect(removed).toEqual([]);
    expect(calls.map((c) => c[0])).toEqual([
      "/usr/bin/xcode-select",
      "/usr/bin/codesign",
      "/bin/cp",
      "/usr/bin/osacompile",
      "/usr/bin/swift",
      "/usr/bin/codesign",
    ]);
    expect(calls[2]).toEqual([
      "/bin/cp", "-Rc", "/Applications/Claude.app", "/Applications/Claude Work.app",
    ]);
    expect(calls[4]?.slice(2)).toEqual([
      "/Applications/Claude.app", "W", "2563EB",
      "/Applications/Claude Work.app", "/Applications/Open Claude Work.app",
    ]);
    for (const call of calls.filter((c) => c[0] === "/usr/bin/codesign")) {
      expect(call).toContain("--verify");
      expect(call).not.toContain("--sign");
      expect(call).not.toContain("-s");
    }
  });

  it.each([
    ["no name", { "--name": "" }],
    ["a path as name", { "--name": "../Claude" }],
    ["a long badge", { "--badge": "ABC" }],
    ["a bad colour", { "--color": "blue" }],
    ["a relative data folder", { "--data-dir": "work" }],
    ["a relative config folder", { "--config-dir": "~/.claude-work" }],
    ["a newline in a folder", { "--data-dir": "/a\nb" }],
    ["stock Claude's data folder", { "--data-dir": "/Users/me/Library/Application Support/claude/" }],
    ["the default config folder", { "--config-dir": "/Users/me/x/../.claude" }],
  ])("rejects %s before running anything", (_label, over) => {
    const { result, calls } = invoke(argv(over));
    expect(result).toMatchObject({ tag: "err", error: { code: EXIT_USAGE } });
    expect(calls).toEqual([]);
  });

  it.each(["/Applications/Claude Work.app", "/Applications/Open Claude Work.app"])(
    "leaves an existing %s alone",
    (existing) => {
      const { result, calls, removed } = invoke(argv(), { exists: (p) => p === existing });
      expect(result).toMatchObject({ tag: "err", error: { code: EXIT_FAILURE } });
      expect(calls).toEqual([]);
      expect(removed).toEqual([]);
    },
  );

  it("stops before copying when the source is not signed by Anthropic", () => {
    const { result, calls } = invoke(argv(), { failOn: "codesign" });
    expect(result).toMatchObject({ tag: "err", error: { code: EXIT_FAILURE } });
    expect(calls.some((c) => c[0] === "/bin/cp")).toBe(false);
  });

  it("removes what it built when a later step fails", () => {
    const { result, removed } = invoke(argv(), { failOn: "swift" });
    expect(result).toMatchObject({ tag: "err", error: { code: EXIT_FAILURE } });
    expect(removed).toEqual(["/Applications/Claude Work.app", "/Applications/Open Claude Work.app"]);
  });

  it.each([{ platform: "linux" }, { failOn: "xcode-select" }])(
    "reports a missing dependency: %o",
    (over) => {
      expect(invoke(argv(), over).result).toMatchObject({
        tag: "err",
        error: { code: EXIT_DEPENDENCY },
      });
    },
  );

  it("prints usage for --help", () => {
    expect(invoke(["--help"]).result).toMatchObject({ tag: "ok" });
  });

  it("quotes paths so the shell sees each as one argument", () => {
    const script = launcherScript({
      copy: "/Applications/It's \"Work\".app",
      dataDir: "/Users/me/$(touch x) \\ data",
      configDir: "/Users/me/.claude work",
    });
    const literal = /^do shell script "(.*)"$/s.exec(script)?.[1] ?? "";
    const command = literal.replace(/\\(["\\])/g, "$1");
    const seen = execFileSync(
      "/bin/sh",
      ["-c", command.replace("/usr/bin/open", "printf '%s\\n'")],
      { encoding: "utf8" },
    );
    expect(seen.trimEnd().split("\n")).toEqual([
      "-n",
      "-a",
      "/Applications/It's \"Work\".app",
      "--env",
      "CLAUDE_CONFIG_DIR=/Users/me/.claude work",
      "--args",
      "--user-data-dir=/Users/me/$(touch x) \\ data",
    ]);
  });
});
