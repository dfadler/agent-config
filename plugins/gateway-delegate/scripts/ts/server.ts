// MCP server (stdio, no dependencies) with one tool, `delegate`: runs a read-only
// headless Claude Code agent through an Anthropic-compatible LLM gateway you
// configure, and returns its answer. The plugin manifest starts it.
import { mkdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { DEFAULT_TIMEOUT_MS, runChild } from "./child.ts";
import { cwdProblem, fileId } from "./folders.ts";
import {
  attempt,
  failure,
  serve,
  type Json,
  type Server,
  type Tool,
  type ToolResult,
} from "./mcp.ts";
import { createModelList, pickModel, type ListModels } from "./models.ts";
import { loadGateway, type Env, type Problem } from "./settings.ts";

export const TOOL: Tool = {
  name: "delegate",
  description:
    "Hand a self-contained task to a separate Claude agent that runs through the configured " +
    "LLM gateway, and get its final answer back. The agent starts with no knowledge of this " +
    "conversation, so put everything it needs in the prompt. It can read files by path and " +
    "list and search files (plain text, not regular expressions), but only under `cwd`, and " +
    "cannot edit files or run commands, so set `cwd` to the project folder. File contents it " +
    "reads are sent to the gateway. Good for code reading, summarising and review. Pass the " +
    "returned session_id to continue the same delegated conversation.",
  inputSchema: {
    type: "object",
    properties: {
      prompt: { type: "string", description: "The full task, with all needed context." },
      cwd: {
        type: "string",
        description:
          "Absolute folder the agent works in; it can read, list and search files only under " +
          "this folder. Not the home folder or above it, and not in a Claude config folder or " +
          "this tool's own folders. Defaults to an empty folder.",
      },
      model: {
        type: "string",
        description:
          "A model id, or a family name such as sonnet, haiku or opus. If the exact id is not " +
          "on the gateway, the newest listed version of that family is used; the result says " +
          "which model ran. Default: the newest Sonnet.",
      },
      session_id: {
        type: "string",
        description: "From an earlier result, to continue that conversation.",
      },
    },
    required: ["prompt"],
  },
};

/** Where run-time state lives: outside the checkout, in the user's Claude folder. */
export const stateDir = (env: Env, home: string): string =>
  env["DELEGATE_STATE_DIR"] ||
  join(env["CLAUDE_CONFIG_DIR"] || join(home, ".claude"), "gateway-delegate");

// Never a working folder, and never readable: /proc shows each process's environment, the key in it.
const SYSTEM_DIRS = ["/proc", "/sys", "/dev"];

// Both end up on the child's command line, so neither may look like an option.
const MODEL_NAME = /^[A-Za-z0-9][\w.:[\]-]*$/;
const SESSION_ID = /^[A-Za-z0-9][\w-]*$/;

/** An optional string argument: undefined when absent; throws when it is anything else. */
const optional = (args: Json, name: string, shape?: RegExp): string | undefined => {
  const v = args[name];
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string") throw new Error(`${name} must be a string`);
  if (shape !== undefined && !shape.test(v)) throw new Error(`${name} is not a valid value`);
  return v;
};

/** The optional arguments, or which one is wrong. */
const namedArgs = (
  args: Json,
):
  | {
      readonly cwd: string | undefined;
      readonly model: string | undefined;
      readonly sessionId: string | undefined;
    }
  | Problem => {
  try {
    return {
      cwd: optional(args, "cwd"),
      model: optional(args, "model", MODEL_NAME),
      sessionId: optional(args, "session_id", SESSION_ID),
    };
  } catch (e) {
    return { problem: e instanceof Error ? e.message : String(e) };
  }
};

export interface Deps {
  readonly env: Env;
  readonly home: string;
  /** The plugin's own folder, never a working folder. */
  readonly pluginRoot: string;
  readonly listModels?: ListModels;
}

export type Delegate = (args: Json, signal?: AbortSignal) => Promise<ToolResult>;

export const createDelegate = (deps: Deps): Delegate => {
  const { env, home, pluginRoot } = deps;
  const listModels = deps.listModels ?? createModelList();
  const fail = (problem: string): ToolResult => failure(`delegate failed: ${problem}`);

  /** The working folder as it will be launched and which folder that is, or why it is refused. */
  const checkedFolder = (
    asked: string,
    secrets: readonly string[],
  ): { readonly path: string; readonly id: string | undefined } | Problem => {
    if (!isAbsolute(asked)) return { problem: `cwd must be an absolute path: ${asked}` };
    // Check and launch the same resolved path, so a link changed meanwhile does nothing.
    const path = attempt(() => realpathSync(asked));
    if (path === undefined) return { problem: `cwd not found: ${asked}` };
    // The plugin's folder holds no secret, so a checkout containing it is fine.
    const bad = cwdProblem(path, home, secrets, [pluginRoot, ...SYSTEM_DIRS]);
    return bad !== undefined ? { problem: bad } : { path, id: fileId(path) };
  };

  return async (args, signal) => {
    const prompt = args["prompt"];
    if (typeof prompt !== "string") return fail("prompt must be a string");
    const named = namedArgs(args);
    if ("problem" in named) return fail(named.problem);
    const { model, sessionId } = named;

    const state = stateDir(env, home);
    if (!isAbsolute(state)) return fail("DELEGATE_STATE_DIR must be an absolute path");
    const configDir = join(state, "child-config");
    // With no cwd the child gets an empty folder: it can read only under its working folder.
    const emptyCwd = join(state, "empty-cwd");
    for (const dir of [state, configDir, emptyCwd]) mkdirSync(dir, { recursive: true, mode: 0o700 });

    const secrets = [
      join(home, ".claude"),
      env["CLAUDE_CONFIG_DIR"] ?? "",
      env["GATEWAY_KEY_FILE"] ?? "",
      state,
      ...(env["DELEGATE_PROTECTED_DIRS"] ?? "").split(delimiter),
    ].filter((d) => d !== "");
    // Denied to the child's Read by rule too, in case the working folder is swapped for one.
    const protectedDirs = [
      ...secrets.flatMap((d) => {
        try {
          const real = realpathSync(d);
          return statSync(real).isDirectory() ? [real] : [];
        } catch {
          return [];
        }
      }),
      // Listed even where missing: a rule for an absent folder does no harm.
      ...SYSTEM_DIRS,
    ];

    // The folder check comes first: it needs no gateway.
    const folder = named.cwd === undefined ? undefined : checkedFolder(named.cwd, secrets);
    if (folder !== undefined && "problem" in folder) return fail(folder.problem);
    const cwd = folder?.path;
    const checked = folder?.id;

    const gateway = loadGateway(env, home);
    if ("problem" in gateway) return fail(gateway.problem);

    const picked = pickModel(await listModels(gateway), model ?? (env["DELEGATE_MODEL"] || undefined));
    // The model list is the gateway's text, so the key is taken out of it too.
    if ("problem" in picked) return fail(picked.problem.replaceAll(gateway.key, "[redacted]"));

    // The list fetch takes a while: refuse a folder swapped for another since the check.
    if (cwd !== undefined && (fileId(cwd) !== checked || realpathSync(cwd) !== cwd)) {
      return fail(`cwd ${cwd} was replaced after it was checked`);
    }

    const timeout = Number(env["DELEGATE_TIMEOUT_MS"]);
    // The search server serves only the folder that was checked, never one put in its place.
    const rootId = checked ?? fileId(emptyCwd);
    return runChild({
      prompt,
      model: picked.model,
      root: cwd ?? emptyCwd,
      ...(rootId !== undefined ? { rootId } : {}),
      protectedDirs,
      keyFile: gateway.keyFile,
      searchScript: join(pluginRoot, "scripts", "ts", "search.ts"),
      ...(sessionId !== undefined ? { sessionId } : {}),
      gateway,
      env,
      configDir,
      bin: env["DELEGATE_CLAUDE_BIN"] || "claude",
      // setTimeout fires at once above 2^31-1.
      timeoutMs: timeout > 0 ? Math.min(timeout, 2 ** 31 - 1) : DEFAULT_TIMEOUT_MS,
      ...(signal !== undefined ? { signal } : {}),
    });
  };
};

export const delegateServer = (delegate: Delegate): Server => ({
  name: "gateway-delegate",
  tools: [TOOL],
  call: (_name, args, signal) =>
    typeof args["prompt"] === "string"
      ? delegate(args, signal)
      : 'expected tool "delegate" with a string prompt',
});

/** The delegate for this process: its environment, home folder and plugin folder. */
export const processDelegate = (): Delegate =>
  createDelegate({
    env: process.env,
    home: homedir(),
    pluginRoot: resolve(import.meta.dirname, "..", ".."),
  });

if (import.meta.main) serve(delegateServer(processDelegate()));
