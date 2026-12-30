import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server as HttpServer } from "node:http";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileId } from "./folders.ts";
import { check } from "./gateway-check.ts";
import { handle, isRecord, serve, type Json, type ToolResult } from "./mcp.ts";
import { createDelegate, delegateServer, processDelegate, stateDir, TOOL } from "./server.ts";

/*
 * No gateway and no model: the gateway is a local HTTP server that only lists
 * models, and `claude` is a stub (via DELEGATE_CLAUDE_BIN) that records its
 * arguments, environment, input and working folder, then answers as STUB_MODE says.
 */
const KEY = "test-key-not-real";
const IDS = ["claude-sonnet-5-6", "claude-sonnet-10-0", "claude-sonnet-9-9", "claude-haiku-5-5"];
const PLUGIN_ROOT = resolve(import.meta.dirname, "..", "..");

const STUB = `#!${process.execPath}
const fs = require("node:fs");
let stdin = "";
process.stdin.on("data", (d) => (stdin += d)).on("end", () => {
  const { STUB_RECORD, STUB_MODE, ANTHROPIC_AUTH_TOKEN } = process.env;
  fs.writeFileSync(STUB_RECORD, JSON.stringify({
    argv: process.argv.slice(2), env: process.env, stdin, cwd: process.cwd(), pid: process.pid,
  }));
  const say = (o) => console.log(JSON.stringify(o));
  if (STUB_MODE === "hang") return setInterval(() => {}, 1000);
  if (STUB_MODE === "tree") {
    const kid = require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
    fs.writeFileSync(STUB_RECORD + ".kid", String(kid.pid));
    return setTimeout(() => {}, 30000);
  }
  if (STUB_MODE === "slow") return setTimeout(() => say({ result: "late", session_id: "s-1" }), 200);
  if (STUB_MODE === "split") {
    const bytes = Buffer.from(JSON.stringify({ result: "caf\u00e9", session_id: "s-1" }));
    const cut = bytes.indexOf(0xc3) + 1;
    process.stdout.write(bytes.subarray(0, cut));
    return setTimeout(() => process.stdout.write(bytes.subarray(cut)), 100);
  }
  if (STUB_MODE === "echo-key") return say({ result: "key is " + ANTHROPIC_AUTH_TOKEN, session_id: "s-1" });
  if (STUB_MODE === "long-error") {
    return say({ is_error: true, result: "x".repeat(495) + ANTHROPIC_AUTH_TOKEN });
  }
  if (STUB_MODE === "silent") return;
  if (STUB_MODE === "garbage") {
    process.stderr.write("boom, key was " + ANTHROPIC_AUTH_TOKEN);
    return process.exit(1);
  }
  if (STUB_MODE === "garbage-stdout") return console.log("plain words, not JSON");
  if (STUB_MODE === "is_error") return say({ is_error: true, result: "gateway said no " + ANTHROPIC_AUTH_TOKEN });
  if (STUB_MODE === "note") return say({ result: fs.readFileSync("note.txt", "utf8"), session_id: "s-1" });
  if (STUB_MODE === "usage") return say({ result: "the answer", session_id: "abc-123", modelUsage: { "model-that-ran": {} } });
  say({ result: "the answer", session_id: "abc-123" });
});
`;

let sandbox: string;
let home: string;
let project: string;
let recordFile: string;
let settingsFile: string;
let gateway: HttpServer;
let requests: (string | undefined)[];
let env: Record<string, string>;

const record = () => {
  const v: unknown = JSON.parse(readFileSync(recordFile, "utf8"));
  if (!isRecord(v) || !Array.isArray(v["argv"]) || !isRecord(v["env"])) throw new Error("record");
  return {
    argv: v["argv"].map(String),
    env: v["env"],
    stdin: String(v["stdin"]),
    cwd: String(v["cwd"]),
    pid: Number(v["pid"]),
  };
};

const delegate = (args: Json, extra: Record<string, string> = {}): Promise<ToolResult> =>
  createDelegate({ env: { ...env, ...extra }, home, pluginRoot: PLUGIN_ROOT })(args);

const texts = (r: ToolResult): readonly string[] => r.content.map((c) => c.text);

beforeEach(async () => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), "delegate-server-")));
  home = join(sandbox, "home");
  project = join(home, "project");
  recordFile = join(sandbox, "record.json");
  settingsFile = join(home, ".claude", "settings.json");
  mkdirSync(project, { recursive: true });
  mkdirSync(join(home, ".claude", "projects"), { recursive: true });
  writeFileSync(join(project, "note.txt"), "The word is zebra.\n");
  const stub = join(sandbox, "claude-stub");
  writeFileSync(stub, STUB);
  chmodSync(stub, 0o755);

  requests = [];
  gateway = createServer((req, res) => {
    requests.push(req.headers.authorization);
    res.end(JSON.stringify({ data: IDS.map((id) => ({ id })) }));
  });
  await new Promise<void>((done) => gateway.listen(0, "127.0.0.1", done));
  const address = gateway.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  writeFileSync(
    settingsFile,
    JSON.stringify({
      env: {
        ANTHROPIC_AUTH_TOKEN: KEY,
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${String(address.port)}/`,
      },
    }),
  );

  env = {
    PATH: process.env["PATH"] ?? "",
    DELEGATE_CLAUDE_BIN: stub,
    STUB_RECORD: recordFile,
    // What a host session exports; none of it may reach the child.
    CLAUDE_CODE_ENTRYPOINT: "host",
    CLAUDECODE: "1",
    CLAUDE_AGENT_SDK_VERSION: "host",
    CLAUDE_PID: "1",
    CLAUDE_EFFORT: "high",
    ANTHROPIC_API_KEY: "host-key-not-real",
    ANTHROPIC_MODEL: "host-model",
    // Near misses that must survive.
    CLAUDE_PIDFILE: "kept",
    MY_ANTHROPIC_NOTE: "kept",
  };
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise((done) => gateway.close(done));
  rmSync(sandbox, { recursive: true, force: true });
});

describe("child launch", () => {
  it("runs claude with exactly the confined, read-only flags", async () => {
    await delegate({ prompt: "hi", cwd: project, model: "claude-haiku-5-5" });
    const mcp = JSON.stringify({
      mcpServers: {
        cwdsearch: {
          command: process.execPath,
          args: [join(PLUGIN_ROOT, "scripts", "ts", "search.ts"), project, settingsFile],
          env: { SEARCH_ROOT_ID: fileId(project) },
        },
      },
    });
    expect(record().argv).toEqual([
      "--bare",
      "-p",
      "--output-format",
      "json",
      "--setting-sources",
      "user",
      "--disallowedTools",
      `Read(/${settingsFile})`,
      `Read(/${join(home, ".claude")}/**)`,
      `Read(/${join(home, ".claude", "gateway-delegate")}/**)`,
      "Read(//proc/**)",
      "Read(//sys/**)",
      "Read(//dev/**)",
      "--model",
      "claude-haiku-5-5",
      "--restricted",
      "--tools",
      "Read",
      "--allowedTools",
      "Read,mcp__cwdsearch__list_files,mcp__cwdsearch__search",
      "--mcp-config",
      mcp,
      "--strict-mcp-config",
    ]);
    expect(existsSync(join(PLUGIN_ROOT, "scripts", "ts", "search.ts"))).toBe(true);
  });

  it("adds --resume for a session_id", async () => {
    await delegate({ prompt: "hi", session_id: "abc-123" });
    expect(record().argv.slice(-2)).toEqual(["--resume", "abc-123"]);
  });

  it("sends the prompt on stdin and the key in the environment, neither on the command line", async () => {
    await delegate({ prompt: "the secret prompt", cwd: project });
    const r = record();
    expect(r.stdin).toBe("the secret prompt");
    expect(r.env["ANTHROPIC_AUTH_TOKEN"]).toBe(KEY);
    expect(r.argv.join(" ")).not.toContain(KEY);
    expect(r.argv.join(" ")).not.toContain("the secret prompt");
  });

  it("strips the host session's variables and sets the gateway and a private config folder", async () => {
    await delegate({ prompt: "hi" }, { CLAUDE_CONFIG_DIR: join(home, ".claude") });
    const child = record().env;
    expect(child["ANTHROPIC_BASE_URL"]).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(child["CLAUDE_CONFIG_DIR"]).toBe(join(home, ".claude", "gateway-delegate", "child-config"));
    expect(
      Object.keys(child)
        .filter((k) => /CLAUDE|ANTHROPIC/.test(k))
        .sort(),
    ).toEqual([
      "ANTHROPIC_AUTH_TOKEN",
      "ANTHROPIC_BASE_URL",
      "CLAUDE_CONFIG_DIR",
      "CLAUDE_PIDFILE",
      "DELEGATE_CLAUDE_BIN",
      "MY_ANTHROPIC_NOTE",
    ]);
  });

  it("runs in cwd when given, else in an empty folder under the state folder", async () => {
    await delegate({ prompt: "hi", cwd: project });
    expect(record().cwd).toBe(project);
    await delegate({ prompt: "hi" });
    const empty = join(home, ".claude", "gateway-delegate", "empty-cwd");
    expect(record().cwd).toBe(empty);
    expect(record().argv).toContain(
      JSON.stringify({
        mcpServers: {
          cwdsearch: {
            command: process.execPath,
            args: [join(PLUGIN_ROOT, "scripts", "ts", "search.ts"), empty, settingsFile],
            env: { SEARCH_ROOT_ID: fileId(empty) },
          },
        },
      }),
    );
  });

  it("creates the state folder private to the user, where DELEGATE_STATE_DIR says", async () => {
    const state = join(sandbox, "state");
    await delegate({ prompt: "hi" }, { DELEGATE_STATE_DIR: state });
    expect(statSync(state).mode & 0o777).toBe(0o700);
    expect(statSync(join(state, "child-config")).mode & 0o777).toBe(0o700);
    expect(record().cwd).toBe(join(state, "empty-cwd"));
    expect(stateDir({ DELEGATE_STATE_DIR: state }, home)).toBe(state);
    expect(existsSync(join(home, ".claude", "gateway-delegate"))).toBe(false);
  });

  it("kills a child that does not answer within DELEGATE_TIMEOUT_MS", async () => {
    const r = await delegate({ prompt: "hi" }, { STUB_MODE: "hang", DELEGATE_TIMEOUT_MS: "1500" });
    expect(r.isError).toBe(true);
    expect(texts(r)).toEqual(["delegate failed: no answer within 1.5s (is the gateway reachable?)"]);
    const { pid } = record();
    await vi.waitFor(() => {
      expect(() => process.kill(pid, 0)).toThrow();
    });
  });
});

describe("child output", () => {
  it("returns the answer and a line naming the model and session", async () => {
    const r = await delegate({ prompt: "hi", model: "haiku" });
    expect(r.isError).toBeUndefined();
    expect(texts(r)).toEqual([
      "the answer",
      "[delegate: model claude-haiku-5-5, session_id abc-123]",
    ]);
  });

  it("names the model the child reports it ran", async () => {
    const r = await delegate({ prompt: "hi" }, { STUB_MODE: "usage" });
    expect(texts(r)[1]).toBe("[delegate: model model-that-ran, session_id abc-123]");
  });

  it.each([
    ["is_error", "delegate failed: gateway said no [redacted]"],
    ["garbage", "delegate failed: boom, key was [redacted]"],
    ["garbage-stdout", "delegate failed: plain words, not JSON"],
    ["silent", "delegate failed: no output"],
  ])("maps %s output to an error without the key", async (mode, expected) => {
    const r = await delegate({ prompt: "hi" }, { STUB_MODE: mode });
    expect(r.isError).toBe(true);
    expect(texts(r)).toEqual([expected]);
  });

  it("reports a claude executable that cannot be started", async () => {
    const r = await delegate({ prompt: "hi" }, { DELEGATE_CLAUDE_BIN: join(sandbox, "missing") });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toMatch(/^delegate failed: .*ENOENT/);
  });
});

describe("child output and lifetime", () => {
  it("keeps a character split between two chunks", async () => {
    expect(texts(await delegate({ prompt: "hi" }, { STUB_MODE: "split" }))[0]).toBe("caf\u00e9");
  });

  it("removes the key from a successful answer", async () => {
    const r = await delegate({ prompt: "hi" }, { STUB_MODE: "echo-key" });
    expect(texts(r)[0]).toBe("key is [redacted]");
  });

  it("removes the key before cutting a long error, leaving no part of it", async () => {
    const r = await delegate({ prompt: "hi" }, { STUB_MODE: "long-error" });
    expect(texts(r)[0]).toBe(`delegate failed: ${"x".repeat(495)}[reda`);
  });

  it("does not let a huge DELEGATE_TIMEOUT_MS fire at once", async () => {
    const r = await delegate({ prompt: "hi" }, { STUB_MODE: "slow", DELEGATE_TIMEOUT_MS: "1e12" });
    expect(texts(r)[0]).toBe("late");
  });

  it("kills the child and sends no reply when the request is cancelled", async () => {
    const server = delegateServer(
      createDelegate({ env: { ...env, STUB_MODE: "hang" }, home, pluginRoot: PLUGIN_ROOT }),
    );
    const running = new Map<unknown, AbortController>();
    const call = handle(
      JSON.stringify({
        id: 7,
        method: "tools/call",
        params: { name: "delegate", arguments: { prompt: "hi" } },
      }),
      server,
      running,
    );
    await vi.waitFor(() => {
      expect(existsSync(recordFile)).toBe(true);
      record();
    });
    await handle(
      '{"method":"notifications/cancelled","params":{"requestId":7}}',
      server,
      running,
    );
    expect(await call).toBeUndefined();
    const { pid } = record();
    await vi.waitFor(() => {
      expect(() => process.kill(pid, 0)).toThrow();
    });
  });

  const gone = (pid: number): Promise<void> =>
    vi.waitFor(() => {
      expect(() => process.kill(pid, 0)).toThrow();
    });
  const kid = (): number => Number(readFileSync(`${recordFile}.kid`, "utf8"));

  it("kills the child's own subprocesses on timeout", async () => {
    await delegate({ prompt: "hi" }, { STUB_MODE: "tree", DELEGATE_TIMEOUT_MS: "1500" });
    await gone(kid());
  });

  it("stops the child and still answers when the client's input ends", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    serve(
      delegateServer(
        createDelegate({ env: { ...env, STUB_MODE: "tree" }, home, pluginRoot: PLUGIN_ROOT }),
      ),
      input,
      output,
    );
    const replies = createInterface({ input: output })[Symbol.asyncIterator]();
    input.write(
      `${JSON.stringify({ id: 1, method: "tools/call", params: { name: "delegate", arguments: { prompt: "hi" } } })}\n`,
    );
    await vi.waitFor(() => {
      expect(kid()).toBeGreaterThan(0);
    });
    input.end();
    expect((await replies.next()).value).toContain("delegate failed: cancelled");
    await gone(record().pid);
    await gone(kid());
  });

  it("removes the key from a refusal that quotes the gateway's model list", async () => {
    const listModels = () => Promise.resolve([KEY]);
    const r = await createDelegate({ env, home, pluginRoot: PLUGIN_ROOT, listModels })({
      prompt: "hi",
      model: "gpt-9",
    });
    expect(texts(r)[0]).toContain("The gateway has: [redacted]");
  });

  it("denies the child every protected folder by rule, so a later swap cannot expose one", async () => {
    const extra = join(home, "vault");
    mkdirSync(extra);
    await createDelegate({
      env: { ...env, DELEGATE_PROTECTED_DIRS: [extra, join(home, "missing")].join(delimiter) },
      home,
      pluginRoot: PLUGIN_ROOT,
    })({ prompt: "hi", cwd: project, model: "claude-haiku-5-5" });
    const { argv } = record();
    const denied = argv.slice(argv.indexOf("--disallowedTools") + 1, argv.indexOf("--model"));
    expect(denied).toEqual([
      `Read(/${settingsFile})`,
      `Read(/${join(home, ".claude")}/**)`,
      `Read(/${join(home, ".claude", "gateway-delegate")}/**)`,
      `Read(/${extra}/**)`,
      "Read(//proc/**)",
      "Read(//sys/**)",
      "Read(//dev/**)",
    ]);
  });

  it("refuses a folder swapped for another after it was checked", async () => {
    const listModels = () => {
      renameSync(project, join(home, "moved"));
      symlinkSync(join(home, ".claude"), project);
      return Promise.resolve(IDS);
    };
    const r = await createDelegate({ env, home, pluginRoot: PLUGIN_ROOT, listModels })({
      prompt: "hi",
      cwd: project,
    });
    expect(texts(r)[0]).toMatch(/was replaced after it was checked/);
    expect(existsSync(recordFile)).toBe(false);
  });

  it("answers with an error when the state folder cannot be made", async () => {
    const file = join(sandbox, "a-file");
    writeFileSync(file, "x");
    const reply = await handle(
      JSON.stringify({
        id: 1,
        method: "tools/call",
        params: { name: "delegate", arguments: { prompt: "hi" } },
      }),
      delegateServer(
        createDelegate({
          env: { ...env, DELEGATE_STATE_DIR: join(file, "state") },
          home,
          pluginRoot: PLUGIN_ROOT,
        }),
      ),
    );
    expect(reply).toContain('"isError":true');
    expect(reply).toContain("delegate failed: ENOTDIR");
  });
});

describe("folder rules", () => {
  it("starts the child in the folder it checked, even if the link moves meanwhile", async () => {
    const link = join(sandbox, "link");
    symlinkSync(project, link);
    const listModels = () => {
      rmSync(link);
      symlinkSync(join(home, ".claude"), link);
      return Promise.resolve(IDS);
    };
    await createDelegate({ env, home, pluginRoot: PLUGIN_ROOT, listModels })({
      prompt: "hi",
      cwd: link,
    });
    expect(record().cwd).toBe(project);
  });

  it("refuses a system folder that exposes processes or devices", async () => {
    const r = await delegate({ prompt: "hi", cwd: "/dev" });
    expect(texts(r)[0]).toMatch(/protected folder \/dev/);
  });

  it("keeps state in CLAUDE_CONFIG_DIR when one is set", () => {
    const other = join(sandbox, "claude-other");
    expect(stateDir({ CLAUDE_CONFIG_DIR: other }, home)).toBe(join(other, "gateway-delegate"));
  });

  it("refuses a project holding the key file or a protected folder", async () => {
    const other = join(project, "other-settings.json");
    writeFileSync(other, readFileSync(settingsFile));
    mkdirSync(join(project, "private"));
    for (const extra of [
      { GATEWAY_KEY_FILE: other },
      { DELEGATE_PROTECTED_DIRS: join(project, "private") },
    ]) {
      const r = await delegate({ prompt: "hi", cwd: project }, extra);
      expect(texts(r)[0]).toMatch(/contains the protected path/);
    }
    expect(existsSync(recordFile)).toBe(false);
  });

  it.each([
    ["the home folder", () => home, /home folder or above/],
    ["the parent of home", () => dirname(home), /home folder or above/],
    ["the root", () => "/", /home folder or above/],
    ["~/.claude", () => join(home, ".claude"), /protected folder/],
    ["a folder in ~/.claude", () => join(home, ".claude", "projects"), /protected folder/],
    ["the state folder", () => join(home, ".claude", "gateway-delegate"), /protected folder/],
    ["the plugin's own folder", () => join(PLUGIN_ROOT, "scripts"), /protected folder/],
    ["a missing folder", () => join(home, "nope"), /cwd not found/],
  ])("refuses %s before any gateway request or launch", async (_what, cwd, why) => {
    const r = await delegate({ prompt: "hi", cwd: cwd() });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toMatch(why);
    expect(texts(r)[0]).toMatch(/^delegate failed: /);
    expect(requests).toEqual([]);
    expect(existsSync(recordFile)).toBe(false);
  });

  it("refuses the folder named by CLAUDE_CONFIG_DIR and each of DELEGATE_PROTECTED_DIRS", async () => {
    const dirs = ["config", "a", "b"].map((n) => join(home, n));
    for (const d of dirs) mkdirSync(join(d, "inner"), { recursive: true });
    const extra = {
      CLAUDE_CONFIG_DIR: join(home, "config"),
      DELEGATE_PROTECTED_DIRS: [join(home, "a"), "", join(home, "b")].join(delimiter),
    };
    for (const d of dirs) {
      const r = await delegate({ prompt: "hi", cwd: join(d, "inner") }, extra);
      expect(texts(r)[0]).toMatch(/protected folder/);
    }
    expect(existsSync(recordFile)).toBe(false);
    const open = await delegate({ prompt: "hi", cwd: join(home, "a", "inner") });
    expect(open.isError).toBeUndefined();
  });

  it("refuses a symlink into a protected folder and accepts a similarly named sibling", async () => {
    symlinkSync(join(home, ".claude", "projects"), join(project, "innocent"));
    mkdirSync(join(home, ".claude-notes"));
    const bad = await delegate({ prompt: "hi", cwd: join(project, "innocent") });
    expect(texts(bad)[0]).toMatch(/protected folder/);
    expect(existsSync(recordFile)).toBe(false);
    const good = await delegate({ prompt: "hi", cwd: join(home, ".claude-notes") });
    expect(good.isError).toBeUndefined();
  });
});

describe("models and settings", () => {
  it.each<[string | undefined, string]>([
    [undefined, "claude-sonnet-10-0"],
    ["claude-sonnet-5-5", "claude-sonnet-10-0"],
    ["Haiku", "claude-haiku-5-5"],
    ["claude-sonnet-5-6", "claude-sonnet-5-6"],
  ])("model %s reaches the child as %s", async (model, expected) => {
    await delegate({ prompt: "hi", ...(model !== undefined ? { model } : {}) });
    const { argv } = record();
    expect(argv[argv.indexOf("--model") + 1]).toBe(expected);
    expect(requests).toEqual([`Bearer ${KEY}`]);
  });

  it("uses DELEGATE_MODEL as the default, and the call's model over it", async () => {
    await delegate({ prompt: "hi" }, { DELEGATE_MODEL: "haiku" });
    expect(record().argv).toContain("claude-haiku-5-5");
    await delegate({ prompt: "hi", model: "sonnet" }, { DELEGATE_MODEL: "haiku" });
    expect(record().argv).toContain("claude-sonnet-10-0");
  });

  it("refuses an unknown model with the gateway's list, without launching", async () => {
    const r = await delegate({ prompt: "hi", model: "gpt-9" });
    expect(texts(r)).toEqual([
      `delegate failed: the gateway has no model like "gpt-9". The gateway has: ${IDS.join(", ")}`,
    ]);
    expect(existsSync(recordFile)).toBe(false);
  });

  it("with no model list: passes a named model through, and has no default", async () => {
    const listModels = () => Promise.resolve(undefined);
    const run = createDelegate({ env, home, pluginRoot: PLUGIN_ROOT, listModels });
    await run({ prompt: "hi", model: "some-model" });
    expect(record().argv).toContain("some-model");
    rmSync(recordFile);
    const r = await run({ prompt: "hi" });
    expect(texts(r)[0]).toMatch(/^delegate failed: could not get the model list/);
    expect(existsSync(recordFile)).toBe(false);
  });

  it.each<[string, Record<string, unknown>, RegExp]>([
    ["no key", { ANTHROPIC_BASE_URL: "https://gateway.example.com" }, /no gateway key/],
    ["no address", { ANTHROPIC_AUTH_TOKEN: KEY }, /no gateway address/],
  ])("fails closed with %s: no request, no launch, no key in the message", async (_w, e, why) => {
    writeFileSync(settingsFile, JSON.stringify({ env: e }));
    const r = await delegate({ prompt: "hi", model: "sonnet" });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toMatch(why);
    expect(texts(r)[0]).not.toContain(KEY);
    expect(requests).toEqual([]);
    expect(existsSync(recordFile)).toBe(false);
  });

  it("reads the settings file GATEWAY_KEY_FILE names and denies the child that file", async () => {
    const other = join(sandbox, "other-settings.json");
    writeFileSync(other, readFileSync(settingsFile));
    rmSync(settingsFile);
    await delegate({ prompt: "hi" }, { GATEWAY_KEY_FILE: other });
    expect(record().argv).toContain(`Read(/${other})`);
  });
});

describe("arguments", () => {
  it.each<[string, Json, string]>([
    ["a model that looks like an option", { model: "--dangerously-skip-permissions" }, "model is not a valid value"],
    ["a session_id that looks like an option", { session_id: "--model" }, "session_id is not a valid value"],
    ["a session_id with a space", { session_id: "a b" }, "session_id is not a valid value"],
    ["a cwd that is not a string", { cwd: 7 }, "cwd must be a string"],
    ["a relative cwd", { cwd: "project" }, "cwd must be an absolute path: project"],
    ["a prompt that is not a string", { prompt: 7 }, "prompt must be a string"],
  ])("refuses %s without launching", async (_what, args, message) => {
    const r = await delegate({ prompt: "hi", ...args });
    expect(texts(r)).toEqual([`delegate failed: ${message}`]);
    expect(r.isError).toBe(true);
    expect(existsSync(recordFile)).toBe(false);
  });

  it("refuses a relative DELEGATE_STATE_DIR", async () => {
    const r = await delegate({ prompt: "hi" }, { DELEGATE_STATE_DIR: "state" });
    expect(texts(r)).toEqual(["delegate failed: DELEGATE_STATE_DIR must be an absolute path"]);
  });

  it("treats null and empty optional arguments as absent", async () => {
    const r = await delegate({ prompt: "hi", cwd: "", model: null, session_id: "" });
    expect(r.isError).toBeUndefined();
    expect(record().argv).not.toContain("--resume");
  });
});

describe("the MCP server", () => {
  const server = () =>
    delegateServer(createDelegate({ env, home, pluginRoot: PLUGIN_ROOT }));
  const ask = async (req: unknown): Promise<unknown> => {
    const reply = await handle(JSON.stringify(req), server());
    return reply === undefined ? undefined : JSON.parse(reply);
  };

  it("initializes as gateway-delegate and lists exactly one tool, delegate", async () => {
    expect(await ask({ id: 1, method: "initialize" })).toMatchObject({
      result: { serverInfo: { name: "gateway-delegate" } },
    });
    expect(await ask({ id: 2, method: "tools/list" })).toEqual({
      jsonrpc: "2.0",
      id: 2,
      result: { tools: [TOOL] },
    });
    expect(TOOL.name).toBe("delegate");
    expect(Object.keys(isRecord(TOOL.inputSchema["properties"]) ? TOOL.inputSchema["properties"] : {})).toEqual([
      "prompt",
      "cwd",
      "model",
      "session_id",
    ]);
  });

  it("answers a delegate call with the child's answer", async () => {
    expect(
      await ask({
        id: 3,
        method: "tools/call",
        params: { name: "delegate", arguments: { prompt: "hi", cwd: project } },
      }),
    ).toEqual({
      jsonrpc: "2.0",
      id: 3,
      result: {
        content: [
          { type: "text", text: "the answer" },
          { type: "text", text: "[delegate: model claude-sonnet-10-0, session_id abc-123]" },
        ],
      },
    });
  });

  it("returns a refusal as an isError result", async () => {
    expect(
      await ask({
        id: 4,
        method: "tools/call",
        params: { name: "delegate", arguments: { prompt: "hi", cwd: home } },
      }),
    ).toMatchObject({ result: { isError: true } });
  });

  it("rejects an unknown tool, a missing prompt and an unknown method", async () => {
    expect(await ask({ id: 5, method: "tools/call", params: { name: "other" } })).toMatchObject({
      error: { code: -32602, message: "unknown tool other" },
    });
    expect(await ask({ id: 6, method: "tools/call", params: { name: "delegate" } })).toMatchObject({
      error: { code: -32602, message: 'expected tool "delegate" with a string prompt' },
    });
    expect(await ask({ id: 7, method: "nope" })).toMatchObject({ error: { code: -32601 } });
    expect(existsSync(recordFile)).toBe(false);
  });

  it("built from the process: protects the plugin folder and uses the process home", async () => {
    vi.stubEnv("HOME", home);
    vi.stubEnv("DELEGATE_STATE_DIR", join(sandbox, "state"));
    const run = processDelegate();
    expect(texts(await run({ prompt: "hi", cwd: PLUGIN_ROOT }))[0]).toMatch(/protected folder/);
    expect(texts(await run({ prompt: "hi", cwd: home }))[0]).toMatch(/home folder/);
  });
});

describe("gateway-check", () => {
  it("passes when the delegated read returns the word, and prints the model line", async () => {
    const got = await check((args) => delegate(args, { STUB_MODE: "note" }), "haiku");
    expect(got).toEqual({
      ok: true,
      lines: [
        "PASS: a delegated read came back through the gateway",
        "[delegate: model claude-haiku-5-5, session_id s-1]",
      ],
    });
    expect(existsSync(record().cwd)).toBe(false);
  });

  it("fails on a wrong answer and on an error, never printing the key", async () => {
    expect(await check((args) => delegate(args))).toEqual({
      ok: false,
      lines: ["FAIL: the answer"],
    });
    const got = await check((args) => delegate(args, { STUB_MODE: "is_error" }));
    expect(got).toEqual({ ok: false, lines: ["FAIL: delegate failed: gateway said no [redacted]"] });
  });
});
