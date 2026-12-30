#!/usr/bin/env node
/**
 * Ask Gemini through `agy` with the route this Claude instance is set up for.
 *
 *   gemini.ts setup          choose a route, sign in, test it (interactive)
 *   gemini.ts status         print the route and whether it is a work setup
 *   gemini.ts ask <file>     send the prompt in <file>, which must be alone in its folder
 *
 * The config is per instance: $CLAUDE_CONFIG_DIR (default ~/.claude).
 * Exit codes: 0 ok, 1 agy or a sign-in failed, 2 usage, 3 not set up.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

export const EXIT = { ok: 0, failed: 1, usage: 2, notSetUp: 3 } as const;

export type Config =
  | { route: "google"; work: boolean }
  | { route: "api-key"; work: boolean; key: string }
  | { route: "cloud"; work: boolean; project: string; location: string };

export type Env = Record<string, string | undefined>;

export interface Run {
  status: number;
  stdout: string;
}

export interface Deps {
  env: Env;
  /** `capture` returns stdout; otherwise the child owns the terminal. */
  exec(
    cmd: string,
    args: string[],
    opts: { env: Env; cwd?: string; capture?: boolean; input?: string },
  ): Run;
  question(text: string): Promise<string>;
  out(text: string): void;
}

/*
 * The only variables `agy` gets. An allowlist keeps this shell's secrets out of it, and keeps
 * out every variable that would move it to another account.
 */
const PASSED_VARS = /^(PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|TERM|LANG|LC_\w+|SSL_CERT_(FILE|DIR)|(HTTPS?|NO)_PROXY|(https?|no)_proxy)$/;

export function instanceDir(env: Env): string {
  return resolve(env["CLAUDE_CONFIG_DIR"] || join(env["HOME"] || homedir(), ".claude"));
}

export function configPath(env: Env): string {
  return join(instanceDir(env), "agent-config.gemini.json");
}

export function parseConfig(text: string): Config {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== "object" || raw === null || !("route" in raw) || !("work" in raw)) {
    throw new Error("config needs `route` and `work`");
  }
  const { route, work } = raw;
  if (typeof work !== "boolean") throw new Error("`work` must be true or false");
  if (route === "google") return { route, work };
  if (route === "api-key" && "key" in raw && typeof raw.key === "string" && raw.key !== "") {
    return { route, work, key: raw.key };
  }
  if (
    route === "cloud" &&
    "project" in raw &&
    typeof raw.project === "string" &&
    raw.project !== "" &&
    "location" in raw &&
    typeof raw.location === "string" &&
    raw.location !== ""
  ) {
    return { route, work, project: raw.project, location: raw.location };
  }
  throw new Error("unknown `route`, or a route with missing fields");
}

function readConfig(env: Env): Config | null {
  let text: string;
  try {
    text = readFileSync(configPath(env), "utf8");
  } catch {
    return null;
  }
  return parseConfig(text);
}

/*
 * Default permission mode (`agentMode: ""`), not plan mode: headless plan mode can answer a
 * question by writing an implementation plan. The default mode denies tools it would have to
 * ask about, and nothing here ever passes --dangerously-skip-permissions.
 */
export function invocation(
  config: Config,
  prompt: string,
  env: Env,
  apiKey?: string,
): { args: string[]; env: Env; input: string } {
  const childEnv: Env = Object.fromEntries(
    Object.entries(env).filter(([name]) => PASSED_VARS.test(name)),
  );
  const settings: Record<string, unknown> = { modelProvider: "", agentMode: "" };
  if (config.route === "api-key") {
    if (!apiKey) throw new Error("the api-key route needs a key");
    settings["modelProvider"] = "gemini";
    childEnv["GEMINI_API_KEY"] = apiKey;
  }
  if (config.route === "cloud") {
    settings["gcp"] = { project: config.project, location: config.location };
    childEnv["AGY_ADC_AUTH"] = "true";
    childEnv["GOOGLE_CLOUD_LOCATION"] = config.location;
    childEnv["GOOGLE_CLOUD_QUOTA_PROJECT"] = config.project;
  }
  // The prompt goes over stdin, so it never shows in the process list.
  return {
    args: [
      "--settings",
      JSON.stringify(settings),
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--sandbox",
      "--print-timeout",
      "10m",
    ],
    env: childEnv,
    input: `${JSON.stringify({ event: "user", message: { content: prompt } })}\n`,
  };
}

/** The answer from the last successful `result` event, or null. */
export function answer(output: string): string | null {
  let found: string | null = null;
  for (const line of output.split("\n")) {
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof event !== "object" || event === null || !("result" in event)) continue;
    const { result } = event;
    if (
      typeof result === "object" &&
      result !== null &&
      "status" in result &&
      result.status === "SUCCESS" &&
      "response" in result &&
      typeof result.response === "string"
    ) {
      found = result.response;
    }
  }
  return found;
}

function keychain(verb: "add" | "find" | "delete", service: string, deps: Deps): Run {
  // For `add`, `-w` last makes `security` prompt, so the key never appears in the argument list.
  const tail = verb === "delete" ? [] : ["-w"];
  return deps.exec(
    "security",
    [`${verb}-generic-password`, "-s", service, "-a", userInfo().username, ...tail],
    { env: deps.env, capture: verb !== "add" },
  );
}

function ask(config: Config, promptFile: string, deps: Deps): number {
  const file = resolve(promptFile);
  const dir = dirname(file);
  if (readdirSync(dir).some((name) => name !== basename(file))) {
    deps.out(`${dir} holds other files. Put the prompt alone in a new, empty folder.`);
    return EXIT.usage;
  }
  let apiKey: string | undefined;
  if (config.route === "api-key") {
    const found = keychain("find", config.key, deps);
    apiKey = found.stdout.trim();
    if (found.status !== 0 || !apiKey) {
      deps.out("No API key in the keychain for this instance. Run setup again.");
      return EXIT.notSetUp;
    }
  }
  const call = invocation(config, readFileSync(file, "utf8"), deps.env, apiKey);
  const run = deps.exec("agy", call.args, {
    env: call.env,
    cwd: dir,
    capture: true,
    input: call.input,
  });
  const text = run.status === 0 ? answer(run.stdout) : null;
  if (text === null) {
    deps.out(`Gemini gave no answer. ${run.stdout.trim().slice(-2000)}`);
    return EXIT.failed;
  }
  deps.out(text.trimEnd());
  return EXIT.ok;
}

async function choose(deps: Deps): Promise<Config | null> {
  const routes = ["google", "api-key", "cloud"] as const;
  deps.out("1) Google sign-in\n2) My own Gemini API key\n3) Google Cloud project");
  const route = routes[Number(await deps.question("Route [1-3]: ")) - 1];
  if (!route) return null;
  const work = /^y/i.test(await deps.question("Is this a work account? [y/N]: "));
  if (route === "google") return { route, work };
  // A new keychain entry each time: a failed setup leaves the saved key untouched.
  if (route === "api-key") return { route, work, key: `agent-config-gemini-${randomUUID()}` };
  const project = (await deps.question("Project ID: ")).trim();
  const location = (await deps.question("Location [global]: ")).trim() || "global";
  return project ? { route, work, project, location } : null;
}

function signIn(config: Config, deps: Deps): boolean {
  const run = (cmd: string, args: string[]) => deps.exec(cmd, args, { env: deps.env }).status === 0;
  if (config.route === "google") {
    return run("agy", ["login", "--status"]) || run("agy", ["login"]);
  }
  if (config.route === "api-key") {
    deps.out("Paste the key at the hidden prompt. It is stored in your keychain only.");
    return keychain("add", config.key, deps).status === 0;
  }
  return run("gcloud", ["auth", "application-default", "login", "--project", config.project]);
}

async function setup(deps: Deps): Promise<number> {
  deps.out(`Setting up Gemini for the Claude instance in ${instanceDir(deps.env)}`);
  const config = await choose(deps);
  if (!config) {
    deps.out("Nothing changed.");
    return EXIT.usage;
  }
  let previous: Config | null = null;
  try {
    previous = readConfig(deps.env);
  } catch {
    // An unreadable old config is replaced.
  }
  const saved = signIn(config, deps) && passesTest(config, deps);
  const stale = saved ? previous : config;
  if (stale?.route === "api-key") keychain("delete", stale.key, deps);
  if (!saved) {
    deps.out("Setup failed. The saved setup is unchanged.");
    return EXIT.failed;
  }
  mkdirSync(instanceDir(deps.env), { recursive: true });
  writeFileSync(configPath(deps.env), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  deps.out(`Saved ${configPath(deps.env)}`);
  return EXIT.ok;
}

function passesTest(config: Config, deps: Deps): boolean {
  const dir = mkdtempSync(join(tmpdir(), "gemini-setup-"));
  try {
    const file = join(dir, "prompt.md");
    writeFileSync(file, "Reply with the single word ok.");
    deps.out("Testing the route:");
    return ask(config, file, deps) === EXIT.ok;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function main(argv: string[], deps: Deps): Promise<number> {
  const [command, file] = argv;
  if (command === "setup") return setup(deps);
  if (command !== "status" && !(command === "ask" && file)) {
    deps.out("usage: gemini.ts setup | status | ask <prompt-file>");
    return command === "-h" || command === "--help" ? EXIT.ok : EXIT.usage;
  }
  const config = readConfig(deps.env);
  if (!config) {
    deps.out(`Not set up for ${instanceDir(deps.env)}. Run: gemini.ts setup`);
    return EXIT.notSetUp;
  }
  if (command === "status") {
    deps.out(`route: ${config.route}\nwork: ${String(config.work)}`);
    return EXIT.ok;
  }
  return ask(config, file ?? "", deps);
}

/* v8 ignore start -- process wiring */
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rl = () => createInterface({ input: process.stdin, output: process.stdout });
  process.exitCode = await main(process.argv.slice(2), {
    env: process.env,
    exec(cmd, args, { env, cwd, capture, input }) {
      const run = spawnSync(cmd, args, {
        env,
        cwd,
        encoding: "utf8",
        input,
        maxBuffer: 64 * 1024 * 1024,
        // `agy` reports denied tools on stderr; `security` only adds noise there.
        stdio: capture ? ["pipe", "pipe", input === undefined ? "ignore" : "inherit"] : "inherit",
      });
      return { status: run.status ?? 1, stdout: capture ? run.stdout : "" };
    },
    async question(text) {
      const line = rl();
      try {
        return await line.question(text);
      } finally {
        line.close();
      }
    },
    out(text) {
      console.log(text);
    },
  });
}
/* v8 ignore stop */
