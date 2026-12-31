import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answer, configPath, invocation, main, parseConfig, type Deps } from "./gemini.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "gemini-test-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

interface Call {
  cmd: string;
  args: string[];
}

const result = (status: string) =>
  JSON.stringify({ event: "result", result: { status, response: "ok\n" } });

function fake(answers: string[] = [], fail: (call: Call) => boolean = () => false) {
  const calls: Call[] = [];
  const lines: string[] = [];
  const deps: Deps = {
    env: { HOME: root },
    exec(cmd, args) {
      calls.push({ cmd, args });
      const stdout = cmd === "agy" ? `${result("SUCCESS")}\n` : "stored-key\n";
      return { status: fail({ cmd, args }) ? 1 : 0, stdout };
    },
    question: () => Promise.resolve(answers.shift() ?? ""),
    out(text) {
      lines.push(text);
    },
  };
  return { deps, calls, text: () => lines.join("\n") };
}

function save(config: unknown) {
  mkdirSync(join(root, ".claude"), { recursive: true });
  writeFileSync(join(root, ".claude", "agent-config.gemini.json"), JSON.stringify(config));
}

function promptFile() {
  const dir = mkdtempSync(join(root, "ask-"));
  writeFileSync(join(dir, "prompt.md"), "question");
  return join(dir, "prompt.md");
}

describe("per-instance config", () => {
  it("follows CLAUDE_CONFIG_DIR, so two instances never share a config", () => {
    const personal = { HOME: root, CLAUDE_CONFIG_DIR: join(root, ".claude-account") };

    expect(configPath(personal)).toBe(join(root, ".claude-account", "agent-config.gemini.json"));
  });

  it.each(['{"route":"google"}', '{"route":"x","work":true}', '{"route":"cloud","work":true}', '{"route":"api-key","work":true}'])(
    "rejects %s",
    (text) => {
      expect(() => parseConfig(text)).toThrow();
    },
  );
});

describe("invocation", () => {
  const ambient = {
    PATH: "/bin",
    GEMINI_API_KEY: "ambient",
    AGY_ADC_AUTH: "true",
    GOOGLE_APPLICATION_CREDENTIALS: "/other.json",
    AWS_SECRET_ACCESS_KEY: "x",
  };
  const apiKey = { route: "api-key", work: false, key: "service" } as const;

  it("passes only allowlisted variables on the Google route", () => {
    const call = invocation({ route: "google", work: false }, "q", ambient);

    expect(call.env).toEqual({ PATH: "/bin" });
    expect(call.args).not.toContain("--dangerously-skip-permissions");
    expect(call.args).toContain("--sandbox");
  });

  it("keeps the key and the prompt out of the arguments", () => {
    const call = invocation(apiKey, "private question", ambient, "secret-value");

    expect(call.env["GEMINI_API_KEY"]).toBe("secret-value");
    expect(call.args.join(" ")).not.toMatch(/secret-value|private question/);
    expect(call.input).toContain("private question");
    expect(call.args[1]).toContain('"modelProvider":"gemini"');
  });

  it("points the cloud route at its project", () => {
    const config = { route: "cloud", work: true, project: "p-1", location: "eu" } as const;
    const call = invocation(config, "q", ambient);

    expect(call.env).toMatchObject({ AGY_ADC_AUTH: "true", GOOGLE_CLOUD_QUOTA_PROJECT: "p-1" });
    expect(call.args[1]).toContain('"project":"p-1"');
  });

  it("reads the answer only from a successful result", () => {
    expect(answer(`{"event":"init"}\nnot json\n${result("SUCCESS")}`)).toBe("ok\n");
    expect(answer(result("ERROR"))).toBeNull();
  });
});

describe("commands", () => {
  it("says it is not set up without running agy", async () => {
    const t = fake();

    expect(await main(["ask", promptFile()], t.deps)).toBe(3);
    expect(t.calls).toEqual([]);
  });

  it("reports the route and the work flag", async () => {
    save({ route: "google", work: true });
    const t = fake();

    expect(await main(["status"], t.deps)).toBe(0);
    expect(t.text()).toContain("work: true");
  });

  it("refuses a prompt that sits beside other files", async () => {
    save({ route: "google", work: false });
    const file = promptFile();
    writeFileSync(join(file, "..", "source.ts"), "");
    const t = fake();

    expect(await main(["ask", file], t.deps)).toBe(2);
    expect(t.calls).toEqual([]);
  });

  it("reads the key from the keychain, then runs agy", async () => {
    save({ route: "api-key", work: false, key: "service" });
    const t = fake();

    expect(await main(["ask", promptFile()], t.deps)).toBe(0);
    expect(t.calls.map((c) => c.cmd)).toEqual(["security", "agy"]);
  });

  it("stops when the keychain has no key", async () => {
    save({ route: "api-key", work: false, key: "service" });
    const t = fake([], (c) => c.cmd === "security");

    expect(await main(["ask", promptFile()], t.deps)).toBe(3);
  });

  it("prints usage", async () => {
    expect(await main([], fake().deps)).toBe(2);
    expect(await main(["--help"], fake().deps)).toBe(0);
  });
});

describe("setup", () => {
  const saved = () => join(root, ".claude", "agent-config.gemini.json");

  it.each([
    [["1", "n"], { route: "google", work: false }],
    [["2", "n"], { route: "api-key", work: false }],
    [["3", "y", "p-1", ""], { route: "cloud", work: true, project: "p-1", location: "global" }],
  ])("saves the chosen route after a passing test (%j)", async (answers, expected) => {
    const t = fake([...answers]);

    expect(await main(["setup"], t.deps)).toBe(0);
    expect(JSON.parse(readFileSync(saved(), "utf8"))).toMatchObject(expected);
  });

  it("saves nothing when the test question fails", async () => {
    const t = fake(["1", "n"], (c) => c.cmd === "agy" && c.args.includes("--sandbox"));

    expect(await main(["setup"], t.deps)).toBe(1);
    expect(existsSync(saved())).toBe(false);
  });

  it.each([
    ["passing", () => false, 0, "old"],
    ["failing", (c: Call) => c.cmd === "agy", 1, "new"],
  ])("after a %s test deletes only the unused key", async (_, fail, code, deleted) => {
    save({ route: "api-key", work: false, key: "old" });
    const t = fake(["2", "n"], fail);

    expect(await main(["setup"], t.deps)).toBe(code);
    const dropped = t.calls.filter((c) => c.args[0] === "delete-generic-password");
    expect(dropped.map((c) => (c.args[2] === "old" ? "old" : "new"))).toEqual([deleted]);
  });

  it("saves nothing when sign-in fails or no route is chosen", async () => {
    expect(await main(["setup"], fake(["1", "n"], () => true).deps)).toBe(1);
    expect(await main(["setup"], fake(["9"]).deps)).toBe(2);
    expect(existsSync(saved())).toBe(false);
  });
});
