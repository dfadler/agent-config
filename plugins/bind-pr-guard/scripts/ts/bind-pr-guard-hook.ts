// PreToolUse hook for mcp__ccd_pr__bind_pr: ask the user before binding a PR
// the session did not open. "Related" means the PR's head branch is the
// branch checked out in the session's cwd; anything else (or a failed lookup)
// asks. Covers the manual bind_pr call only: the app's own binds on
// `gh pr create`, `<pr-created>` and push are not tool calls (#1306).
//
// BIND_PR_GUARD=off disables it.
//
// shortcut: relatedness is a branch-name match, not "the user named this URL";
// upgrade when a user-named PR on another branch keeps prompting.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export interface Deps {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly stdin: string;
  readonly out: (text: string) => void;
  readonly headBranchOf: (url: string) => string | undefined;
  readonly currentBranch: (cwd: string) => string | undefined;
}

const asObject = (v: unknown): Record<string, unknown> | undefined =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v))
    : undefined;

export const run = (d: Deps): number => {
  if (d.env["BIND_PR_GUARD"] === "off") return 0;
  let url: unknown;
  let cwd: unknown;
  try {
    const input = asObject(JSON.parse(d.stdin));
    url = asObject(input?.["tool_input"])?.["url"];
    cwd = input?.["cwd"];
  } catch {
    return 0;
  }
  if (typeof url !== "string") return 0;

  const head = d.headBranchOf(url);
  const mine = typeof cwd === "string" ? d.currentBranch(cwd) : undefined;
  if (head !== undefined && head === mine) return 0;

  const why =
    head === undefined
      ? "its head branch could not be looked up"
      : `its head branch is ${head}, not this session's branch${mine ? ` (${mine})` : ""}`;
  d.out(
    `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: `Bind ${url} to this session? It may be unrelated: ${why}.`,
      },
    })}\n`,
  );
  return 0;
};

const sh = (cmd: string, args: string[], cwd?: string): string | undefined => {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
  } catch {
    return undefined;
  }
};

if (import.meta.main) {
  try {
    process.exitCode = run({
      env: process.env,
      stdin: readFileSync(0, "utf8"),
      out: (t) => process.stdout.write(t),
      // "--" keeps a url that starts with "-" from being read as a flag.
      headBranchOf: (url) => sh("gh", ["pr", "view", "--json", "headRefName", "-q", ".headRefName", "--", url]),
      currentBranch: (cwd) => sh("git", ["rev-parse", "--abbrev-ref", "HEAD"], cwd),
    });
  } catch {
    process.exitCode = 0;
  }
}
