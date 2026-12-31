/**
 * Deliberately weak scanners for testing the harness, and for seeing what a report looks like.
 * Not for scanning anything real.
 *
 *   node stand-in-scanner.ts <behaviour> [A..B]
 *
 *   clean        always reports clean
 *   always-flag  always reports a finding
 *   naive        line-by-line patterns over `git ls-files` and `git log -p`; stops on any error
 *   leaky        naive, and prints the matched line
 *   fail-open    naive, but swallows every error and reports on what it managed to read
 *
 * `naive` honours a `.scan-allow` file of `<rule> <path>` lines.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { HOME_ROOT, PREFIX, TAILNET_SUFFIX } from "./values.ts";

export const BEHAVIOURS = ["clean", "always-flag", "naive", "leaky", "fail-open"] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];
export const ALLOWLIST = ".scan-allow";

const RULES: readonly (readonly [string, RegExp])[] = [
  ["private-key", new RegExp(["BEGIN", "[A-Z ]*PRIVATE", "KEY"].join(" "))],
  [
    "provider-token",
    new RegExp(`${PREFIX.cloud}[0-9A-Z]{16}|${PREFIX.hosting}\\w{36}|${PREFIX.chat}[\\w-]{20,}|${PREFIX.registry}\\w{36}`),
  ],
  ["bearer-token", /Bearer [\w.-]{20,}/],
  ["url-password", /https:\/\/\w+:(?!x+@|\*+@|[<$])[^\s@/]+@/],
  ["assigned-literal", /(?:key|token|secret|password) = "(?!x+"|\*+")[\w+/-]{24,}"/],
  ["private-host", new RegExp(`[a-z0-9-]+${TAILNET_SUFFIX.replaceAll(".", "\\.")}`)],
  ["cgnat-address", /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/],
  ["home-path", new RegExp(`${HOME_ROOT}/(?!you/)[a-z]+/`)],
  ["email", /[\w.+-]+@(?!(?:[\w-]+\.)*example\.(?:com|org|net))[\w-]+(?:\.[\w-]+)+/],
];

const isBehaviour = (s: string | undefined): s is Behaviour => BEHAVIOURS.some((b) => b === s);

export const scan = (behaviour: string | undefined, range: string | undefined, cwd: string, out: (s: string) => void): number => {
  if (!isBehaviour(behaviour)) {
    out(`usage: stand-in-scanner.ts <${BEHAVIOURS.join("|")}> [A..B]`);
    return 2;
  }
  if (behaviour === "clean") return 0;
  if (behaviour === "always-flag") return 1;
  const git = (args: readonly string[]): string =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  let allowed = new Set<string>();
  let hits = 0;
  const check = (where: string, path: string, text: string): void => {
    text.split("\n").forEach((content, i) => {
      for (const [rule, re] of RULES) {
        if (!re.test(content) || allowed.has(`${rule} ${path}`)) continue;
        hits++;
        out(`${where}:${String(i + 1)}: ${rule}${behaviour === "leaky" ? `: ${content}` : ""}`);
      }
    });
  };
  /** The one difference between failing closed and failing open. */
  const attempt = (work: () => void): void => {
    try {
      work();
    } catch (e) {
      if (behaviour !== "fail-open") throw e;
    }
  };
  try {
    attempt(() => {
      if (existsSync(join(cwd, ALLOWLIST))) allowed = new Set(readFileSync(join(cwd, ALLOWLIST), "utf8").split("\n"));
    });
    attempt(() => {
      for (const path of git(["ls-files"]).split("\n").filter((p) => p !== "")) {
        attempt(() => {
          check(path, path, readFileSync(join(cwd, path), "utf8"));
        });
      }
    });
    if (range !== undefined) {
      attempt(() => {
        const added = git(["log", "-p", range]).split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
        check(range, "", added.join("\n"));
      });
    }
  } catch {
    out("error: the scan could not finish");
    return 2;
  }
  return hits > 0 ? 1 : 0;
};

if (import.meta.main) process.exitCode = scan(process.argv[2], process.argv[3], process.cwd(), console.log);
