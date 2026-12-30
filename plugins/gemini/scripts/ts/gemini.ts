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
  | { route: "api-key"; work: boolean }
  | { route: "cloud"; work: boolean; project: string; location: string };

export type Env = Record<string, string | undefined>;

export interface Run {
  status: number;
  stdout: string;
}

export interface Deps {
  env: Env;
  /** `capture` returns stdout; otherwise the child owns the terminal. */
  exec(cmd: string, args: string[], opts: { env: Env; cwd?: string; capture?: boolean }): Run;
  question(text: string): Promise<string>;
  out(text: string): void;
}

/** Variables that would move `agy` to a different account than the configured one. */
const ACCOUNT_VARS = [
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GOOGLE_GEMINI_BASE_URL",
  "AGY_ADC_AUTH",
  "GOOGLE_CLOUD_LOCATION",
  "GOOGLE_CLOUD_QUOTA_PROJECT",
];

export function instanceDir(env: Env): string {
  return resolve(env["CLAUDE_CONFIG_DIR"] || join(env["HOME"] || homedir(), ".claude"));
}

export function configPath(env: Env): string {
  return join(instanceDir(env), "agent-config.gemini.json");
}

export function keychainService(env: Env): string {
  return `agent-config-gemini${basename(instanceDir(env))}`;
}

export function parseConfig(text: string): Config {
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== "object" || raw === null || !("route" in raw) || !("work" in raw)) {
    throw new Error("config needs `route` and `work`");
  }
  const { route, work } = raw;
  if (typeof work !== "boolean") throw new Error("`work` must be true or false");
  if (route === "google" || route === "api-key") return { route, work };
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
  throw new Error("unknown `route`, or a cloud route without `project` and `location`");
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
): { args: string[]; env: Env } {
  const childEnv: Env = Object.fromEntries(
    Object.entries(env).filter(([name]) => !ACCOUNT_VARS.includes(name)),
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
  return {
    args: [
      "--settings",
      JSON.stringify(settings),
      "-p",
      prompt,
      "--sandbox",
      "--print-timeout",
      "10m",
    ],
    env: childEnv,
  };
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
    const found = deps.exec(
      "security",
      ["find-generic-password", "-s", keychainService(deps.env), "-a", userInfo().username, "-w"],
      { env: deps.env, capture: true },
    );
    apiKey = found.stdout.trim();
    if (found.status !== 0 || !apiKey) {
      deps.out("No API key in the keychain for this instance. Run setup again.");
      return EXIT.notSetUp;
    }
  }
  const call = invocation(config, readFileSync(file, "utf8"), deps.env, apiKey);
  const run = deps.exec("agy", call.args, { env: call.env, cwd: dir });
  return run.status === 0 ? EXIT.ok : EXIT.failed;
}

async function choose(deps: Deps): Promise<Config | null> {
  const routes = ["google", "api-key", "cloud"] as const;
  deps.out("1) Google sign-in\n2) My own Gemini API key\n3) Google Cloud project");
  const route = routes[Number(await deps.question("Route [1-3]: ")) - 1];
  if (!route) return null;
  const work = /^y/i.test(await deps.question("Is this a work account? [y/N]: "));
  if (route !== "cloud") return { route, work };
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
    // `-w` last makes `security` prompt, so the key never appears in the argument list.
    return run("security", [
      "add-generic-password",
      "-U",
      "-s",
      keychainService(deps.env),
      "-a",
      userInfo().username,
      "-w",
    ]);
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
  if (!signIn(config, deps)) {
    deps.out("Sign-in failed. Nothing was saved.");
    return EXIT.failed;
  }
  const dir = mkdtempSync(join(tmpdir(), "gemini-setup-"));
  try {
    const file = join(dir, "prompt.md");
    writeFileSync(file, "Reply with the single word ok.");
    deps.out("Testing the route:");
    if (ask(config, file, deps) !== EXIT.ok) {
      deps.out("The test question failed. Nothing was saved.");
      return EXIT.failed;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  mkdirSync(instanceDir(deps.env), { recursive: true });
  writeFileSync(configPath(deps.env), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  deps.out(`Saved ${configPath(deps.env)}`);
  return EXIT.ok;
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
    exec(cmd, args, { env, cwd, capture }) {
      const run = spawnSync(cmd, args, {
        env,
        cwd,
        encoding: "utf8",
        stdio: capture ? ["ignore", "pipe", "ignore"] : "inherit",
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
