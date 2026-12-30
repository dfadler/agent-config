// Launches the delegated agent: one headless, read-only Claude Code turn through
// the gateway. The key reaches the child in its environment only, never on a
// command line.
import { spawn } from "node:child_process";
import { attempt, failure, isRecord, text, type ToolResult } from "./mcp.ts";
import type { Env, Gateway } from "./settings.ts";

/*
 * What the parent session exported and the child must not inherit: the
 * host-managed-auth variables break a nested run, ANTHROPIC_* would carry the
 * parent's endpoint, and CLAUDE_CONFIG_DIR the parent's own config folder.
 */
const STRIP =
  /^(CLAUDE_CODE_|CLAUDECODE$|CLAUDE_AGENT|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_CONFIG_DIR$|ANTHROPIC_)/;

/*
 * The child gets Read and nothing else: --tools removes the rest, --allowedTools
 * alone only pre-approves. Widening this lets it act unprompted on the caller's word.
 */
const CHILD_TOOLS = "Read";
const SEARCH_TOOLS = "mcp__cwdsearch__list_files,mcp__cwdsearch__search";

export const DEFAULT_TIMEOUT_MS = 600000;

/**
 * The child's environment: the parent's minus the stripped variables, plus the
 * gateway and an empty config folder, so no settings file can override the
 * address set here.
 */
export const childEnv = (env: Env, gw: Gateway, configDir: string): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(env).flatMap(([k, v]) => (v === undefined || STRIP.test(k) ? [] : [[k, v]])),
  ),
  ANTHROPIC_AUTH_TOKEN: gw.key,
  ANTHROPIC_BASE_URL: gw.url,
  CLAUDE_CONFIG_DIR: configDir,
});

export interface Launch {
  readonly model: string;
  /** The child's working folder; it can read, list and search only under it. */
  readonly root: string;
  /** The settings file holding the key: denied to Read and excluded from search. */
  readonly keyFile: string;
  /** Absolute path of search.ts. */
  readonly searchScript: string;
  /** Which folder `root` named when it was checked; the search server refuses any other. */
  readonly rootId?: string;
  /** Folders the child may never read, wherever its working folder ends up. */
  readonly protectedDirs?: readonly string[];
  readonly sessionId?: string;
}

/** The `claude` arguments. The prompt is not among them: it goes in on stdin. */
export const childArgs = (l: Launch): readonly string[] => {
  /*
   * Bare mode has no Grep or Glob, so the child gets listing and search from our
   * own MCP server, confined to its working folder. The settings file is passed
   * as an exclusion because the Read deny rule does not cover MCP tools.
   */
  const mcp = {
    mcpServers: {
      cwdsearch: {
        command: process.execPath,
        args: [l.searchScript, l.root, l.keyFile],
        ...(l.rootId !== undefined ? { env: { SEARCH_ROOT_ID: l.rootId } } : {}),
      },
    },
  };
  return [
    // Bare mode never uses the claude.ai login: with no working gateway
    // credential the run fails instead of billing that account.
    "--bare",
    "-p",
    "--output-format",
    "json",
    "--setting-sources",
    "user",
    /*
     * Never readable by the child, even when its working folder contains them. The
     * folders are denied too: if the working folder is swapped for another between
     * the check and the launch, the protected ones still cannot be read.
     */
    "--disallowedTools",
    `Read(/${l.keyFile})`,
    ...(l.protectedDirs ?? []).map((d) => `Read(/${d}/**)`),
    "--model",
    l.model,
    "--restricted",
    "--tools",
    CHILD_TOOLS,
    "--allowedTools",
    `${CHILD_TOOLS},${SEARCH_TOOLS}`,
    "--mcp-config",
    JSON.stringify(mcp),
    "--strict-mcp-config",
    ...(l.sessionId !== undefined ? ["--resume", l.sessionId] : []),
  ];
};

export interface Run extends Launch {
  readonly prompt: string;
  readonly gateway: Gateway;
  readonly env: Env;
  /** The child's CLAUDE_CONFIG_DIR. */
  readonly configDir: string;
  /** The executable to run. */
  readonly bin: string;
  readonly timeoutMs: number;
  /** Aborting kills the child. */
  readonly signal?: AbortSignal;
}

/** Run the child and map its JSON output to a tool result. Never rejects. */
export const runChild = (r: Run): Promise<ToolResult> =>
  new Promise((resolve) => {
    // The key has no business in a result; if the child ever echoes it, drop it.
    const redact = (s: string): string => s.replaceAll(r.gateway.key, "[redacted]");
    // Redact before cutting: a cut through the key leaves a part no match finds.
    const fail = (message: string): void => {
      resolve(failure(`delegate failed: ${redact(message).slice(0, 500)}`));
    };
    if (r.signal?.aborted === true) {
      fail("cancelled");
      return;
    }
    const child = spawn(r.bin, childArgs(r), {
      cwd: r.root,
      env: childEnv(r.env, r.gateway, r.configDir),
      stdio: ["pipe", "pipe", "pipe"],
      // Its own process group, so its search server can be killed with it.
      detached: true,
    });
    const killTree = (): void => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    // A detached child no longer gets the signals sent to this process's group.
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
    const forward = (signal: NodeJS.Signals): void => {
      killTree();
      process.kill(process.pid, signal);
    };
    for (const s of signals) process.once(s, forward);
    const done = (): void => {
      clearTimeout(timer);
      for (const s of signals) process.removeListener(s, forward);
    };
    const cancel = (): void => {
      clearTimeout(timer);
      killTree();
      fail("cancelled");
    };
    r.signal?.addEventListener("abort", cancel, { once: true });
    // Output arrives in pieces; they are joined once the child has closed.
    const out: string[] = [];
    const err: string[] = [];
    const timer = setTimeout(() => {
      killTree();
      fail(`no answer within ${String(r.timeoutMs / 1000)}s (is the gateway reachable?)`);
    }, r.timeoutMs);
    // Decode across chunks, so a character split between two is not corrupted.
    child.stdout.setEncoding("utf8").on("data", (d: string) => out.push(d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => err.push(d));
    child.on("error", (e) => {
      done();
      fail(String(e));
    });
    child.on("close", () => {
      done();
      const stdout = out.join("");
      const j = attempt((): unknown => JSON.parse(stdout));
      if (!isRecord(j)) {
        fail((err.join("") || stdout).trim() || "no output");
        return;
      }
      if (j["is_error"] === true) {
        fail(String(j["result"]));
        return;
      }
      const ran = isRecord(j["modelUsage"]) ? Object.keys(j["modelUsage"]).join(", ") : "";
      resolve(
        text(
          redact(String(j["result"])),
          redact(`[delegate: model ${ran || r.model}, session_id ${String(j["session_id"])}]`),
        ),
      );
    });
    // A child that exits without reading its input must not take the server down.
    child.stdin.on("error", () => undefined);
    // The prompt goes in on stdin: no quoting, and not visible in the process list.
    child.stdin.end(r.prompt);
  });
