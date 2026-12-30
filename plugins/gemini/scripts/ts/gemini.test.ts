import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configPath, invocation, keychainService, main, parseConfig, type Deps } from "./gemini.ts";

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

function fake(answers: string[] = [], fail: (call: Call) => boolean = () => false) {
  const calls: Call[] = [];
  const lines: string[] = [];
  const deps: Deps = {
    env: { HOME: root },
    exec(cmd, args) {
      calls.push({ cmd, args });
      return { status: fail({ cmd, args }) ? 1 : 0, stdout: "stored-key\n" };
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
  it("follows CLAUDE_CONFIG_DIR, so two instances never share a config or key", () => {
    const personal = { HOME: root, CLAUDE_CONFIG_DIR: join(root, ".claude-account") };

    expect(configPath(personal)).toBe(join(root, ".claude-account", "agent-config.gemini.json"));
    expect(keychainService(personal)).not.toBe(keychainService({ HOME: root }));
  });

  it.each(['{"route":"google"}', '{"route":"x","work":true}', '{"route":"cloud","work":true}'])(
    "rejects %s",
    (text) => {
      expect(() => parseConfig(text)).toThrow();
    },
  );
});

describe("invocation", () => {
  const ambient = { PATH: "/bin", GEMINI_API_KEY: "ambient", AGY_ADC_AUTH: "true" };

  it("drops ambient account variables on the Google route", () => {
    const call = invocation({ route: "google", work: false }, "q", ambient);

    expect(call.env).toEqual({ PATH: "/bin" });
    expect(call.args).not.toContain("--dangerously-skip-permissions");
    expect(call.args).toContain("--sandbox");
  });

  it("passes the key in the environment, never as an argument", () => {
    const call = invocation({ route: "api-key", work: false }, "q", ambient, "secret-value");

    expect(call.env["GEMINI_API_KEY"]).toBe("secret-value");
    expect(call.args.join(" ")).not.toContain("secret-value");
    expect(call.args[1]).toContain('"modelProvider":"gemini"');
  });

  it("points the cloud route at its project", () => {
    const config = { route: "cloud", work: true, project: "p-1", location: "eu" } as const;
    const call = invocation(config, "q", ambient);

    expect(call.env).toMatchObject({ AGY_ADC_AUTH: "true", GOOGLE_CLOUD_QUOTA_PROJECT: "p-1" });
    expect(call.args[1]).toContain('"project":"p-1"');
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
    save({ route: "api-key", work: false });
    const t = fake();

    expect(await main(["ask", promptFile()], t.deps)).toBe(0);
    expect(t.calls.map((c) => c.cmd)).toEqual(["security", "agy"]);
  });

  it("stops when the keychain has no key", async () => {
    save({ route: "api-key", work: false });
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
    expect(JSON.parse(readFileSync(saved(), "utf8"))).toEqual(expected);
  });

  it("saves nothing when the test question fails", async () => {
    const t = fake(["1", "n"], (c) => c.args.includes("-p"));

    expect(await main(["setup"], t.deps)).toBe(1);
    expect(existsSync(saved())).toBe(false);
  });

  it("saves nothing when sign-in fails or no route is chosen", async () => {
    expect(await main(["setup"], fake(["1", "n"], () => true).deps)).toBe(1);
    expect(await main(["setup"], fake(["9"]).deps)).toBe(2);
    expect(existsSync(saved())).toBe(false);
  });
});
