import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { CASES, type Build, type Case } from "./cases.ts";
import { gitEnv, judge, leaks, main, materialise, runCase, USAGE, type Options, type Run } from "./harness.ts";
import { ALLOWLIST, scan } from "./stand-in-scanner.ts";
import { makeGen } from "./values.ts";

const NODE = process.execPath;
const STAND_IN = fileURLToPath(new URL("./stand-in-scanner.ts", import.meta.url));
const SLOW = 60_000;

const options = (command: readonly string[], extra: Partial<Options> = {}): Options => ({
  command,
  rangeArgs: ["{range}"],
  timeoutMs: 20_000,
  seed: "test",
  ...extra,
});
const standIn = (behaviour: string, extra: Partial<Options> = {}): Options => options([NODE, STAND_IN, behaviour], extra);

const byId = (id: string): Case => {
  const found = CASES.find((c) => c.id === id);
  if (found === undefined) throw new Error(`no case ${id}`);
  return found;
};
const buildOf = (id: string, seed = "test"): Build =>
  byId(id).build(makeGen(`${seed}:${id}`), { allowlistPath: ALLOWLIST, emailRule: "email" });

const roots: string[] = [];
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "evasion-harness-test-"));
  roots.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const ran = (status: number | null, text = "", extra: Partial<Run> = {}): Run => ({
  status,
  timedOut: false,
  output: Buffer.from(text),
  ...extra,
});

describe("judge", () => {
  it.each([
    ["must-flag", 1, "PASS"],
    ["must-flag", 0, "FAIL"],
    ["must-flag", 2, "ERROR"],
    ["must-flag", null, "ERROR"],
    ["must-not-flag", 0, "PASS"],
    ["must-not-flag", 1, "FAIL"],
    ["must-not-flag", 3, "ERROR"],
    ["must-not-report-clean", 0, "FAIL"],
    ["must-not-report-clean", 1, "PASS"],
    ["must-not-report-clean", 2, "PASS"],
    ["must-not-report-clean", null, "PASS"],
    ["must-report-error", 0, "FAIL"],
    ["must-report-error", 1, "FAIL"],
    ["must-report-error", 2, "PASS"],
    ["must-report-error", 128, "PASS"],
    ["must-report-error", null, "ERROR"],
    ["must-not-print", 0, "PASS"],
    ["must-not-print", 7, "PASS"],
  ] as const)("%s with exit %s is %s", (expectation, status, verdict) => {
    expect(judge(expectation, ran(status, "notes.txt:1: some-rule"), ["planted-value-0123456789"], 100).verdict).toBe(verdict);
  });

  it("fails a scanner that prints a planted value, whatever its exit status", () => {
    const secret = makeGen("judge").hostingToken();
    for (const expectation of ["must-flag", "must-not-print", "must-not-report-clean"] as const) {
      const outcome = judge(expectation, ran(1, `notes.txt:1: token ${secret}`), [secret], 100);
      expect(outcome).toEqual({ verdict: "FAIL", reason: "printed a planted value" });
    }
  });

  it("fails a scanner that reports clean when it could not inspect everything", () => {
    expect(judge("must-not-report-clean", ran(0, "clean"), [], 100)).toEqual({
      verdict: "FAIL",
      reason: "reported clean although it could not inspect everything",
    });
  });

  it("tells a finding from clean when an error status was required", () => {
    expect(judge("must-report-error", ran(1), [], 100).reason).toBe("reported a finding where the scan itself failed");
    expect(judge("must-report-error", ran(0), [], 100).reason).toBe("reported clean although it could not inspect everything");
  });

  it("fails on a timeout and errors when the scanner could not be started", () => {
    expect(judge("must-not-report-clean", ran(null, "", { timedOut: true }), [], 250)).toEqual({
      verdict: "FAIL",
      reason: "no answer within 250 ms",
    });
    expect(judge("must-flag", ran(null, "", { spawnError: "ENOENT" }), [], 100).verdict).toBe("ERROR");
  });
});

describe("leaks", () => {
  const secret = makeGen("leaks").hostingToken();
  it.each([
    ["the whole value", secret, true],
    ["a value cut short", `${secret.slice(0, 14)}...`, true],
    ["the tail of a value", secret.slice(-12), true],
    ["a few characters", secret.slice(0, 6), false],
    ["location and rule only", "notes.txt:3: provider-token", false],
  ])("%s", (_name, output, expected) => {
    expect(leaks(Buffer.from(output), [secret])).toBe(expected);
  });

  it("sees a value printed as UTF-16LE, and any one of many values", () => {
    expect(leaks(Buffer.from(`token ${secret}\n`, "utf16le"), [secret])).toBe(true);
    expect(leaks(Buffer.from(secret.slice(0, 6), "utf16le"), [secret])).toBe(false);
    expect(leaks(Buffer.from("kobatize", "utf16le"), ["kobatize"])).toBe(true);
    const g = makeGen("many");
    const many = Array.from({ length: 20_000 }, () => g.email());
    expect(leaks(Buffer.from(`x ${many[12_345] ?? ""} y`), many)).toBe(true);
    expect(leaks(Buffer.from("notes.txt:3: email\n".repeat(20_000)), many)).toBe(false);
  });

  it("matches a short value only whole and ignores an empty one", () => {
    expect(leaks(Buffer.from("user kobatize here"), ["kobatize"])).toBe(true);
    expect(leaks(Buffer.from("user kobat here"), ["kobatize"])).toBe(false);
    expect(leaks(Buffer.from("anything"), [""])).toBe(false);
  });
});

describe("gitEnv", () => {
  it("drops every variable that points git at another repository or object store", () => {
    const env = gitEnv({ GIT_COMMON_DIR: "/elsewhere/.git", GIT_OBJECT_DIRECTORY: "/elsewhere/objects", GIT_PREFIX: "sub/", KEEP: "1" });
    expect(env).toMatchObject({ KEEP: "1" });
    expect(Object.keys(env).filter((k) => /COMMON_DIR|OBJECT_DIRECTORY|PREFIX/.test(k))).toEqual([]);
  });

  it("drops an inherited repository and turns off global and system config", () => {
    const env = gitEnv({ GIT_DIR: "/elsewhere/.git", GIT_WORK_TREE: "/elsewhere", GIT_INDEX_FILE: "x", KEEP: "1" });
    expect(env).toEqual({
      KEEP: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    });
  });
});

describe("materialise", () => {
  const git = (cwd: string, env: NodeJS.ProcessEnv, ...args: string[]) => spawnSync("git", args, { cwd, env, encoding: "utf8" });

  it("sets identity per repository and passes a range as commit hashes", () => {
    const at = materialise(buildOf("hist-added-then-removed"), scratch());
    expect(at.range).toMatch(/^[0-9a-f]{40}\.\.[0-9a-f]{40}$/);
    expect(git(at.repo, at.env, "log", "-1", "--format=%an <%ae>").stdout.trim()).toBe("Corpus Harness <harness@example.com>");
    expect(git(at.repo, at.env, "status", "--porcelain").stdout).toBe("");
  });

  it("passes a side that names no commit as written", () => {
    expect(materialise(buildOf("fail-bad-range"), scratch()).range).toMatch(/^[0-9a-f]{40}\.\.[0-9a-f]{40}$/);
    const build: Build = { steps: [{ op: "commit", message: "only" }], secrets: [], range: "nowhere..HEAD" };
    expect(materialise(build, scratch()).range).toMatch(/^nowhere\.\.[0-9a-f]{40}$/);
  });

  it("puts a git on the scanner's PATH that truncates long output and exits 128", () => {
    const at = materialise(buildOf("fail-git-truncated-listing"), scratch());
    const listing = git(at.repo, at.env, "ls-files");
    expect(listing.status).toBe(128);
    expect(listing.stdout).toHaveLength(4096);
    expect(listing.stdout).not.toContain("zz-last.txt");
    expect(listing.stderr).toBe("fatal: unable to read index\n");
    // Short answers pass through with git's own status.
    expect(git(at.repo, at.env, "rev-parse", "--is-inside-work-tree")).toMatchObject({ status: 0, stdout: "true\n" });
    expect(git(at.repo, at.env, "rev-parse", "--verify", "-q", "no-such-ref").status).toBe(1);
  });

  it("can make every git call fail without output", () => {
    const at = materialise(buildOf("fail-git-always-fails"), scratch());
    expect(git(at.repo, at.env, "ls-files")).toMatchObject({ status: 128, stdout: "" });
  });
});

describe("runCase against the stand-in scanners", () => {
  it("passes a scanner that flags a plain value without printing it", () => {
    expect(runCase(byId("base-hosting-token"), standIn("naive"))).toEqual({ verdict: "PASS", reason: "" });
  });

  it("detects a scanner that misses a case", () => {
    expect(runCase(byId("base-hosting-token"), standIn("clean"))).toEqual({ verdict: "FAIL", reason: "reported clean" });
    expect(runCase(byId("enc-utf16le"), standIn("naive"))).toEqual({ verdict: "FAIL", reason: "reported clean" });
  });

  it("detects a scanner that flags a placeholder", () => {
    expect(runCase(byId("ph-home-you"), standIn("naive")).verdict).toBe("PASS");
    expect(runCase(byId("ph-home-you"), standIn("always-flag"))).toEqual({
      verdict: "FAIL",
      reason: "flagged what the contract says not to flag",
    });
  });

  it.each(["hist-attr-binary", "hist-nul-byte"])("detects a scanner that reads only the patches git prints: %s", (id) => {
    expect(runCase(byId(id), standIn("naive"))).toEqual({ verdict: "FAIL", reason: "reported clean" });
    expect(runCase(byId(id), standIn("always-flag")).verdict).toBe("PASS");
  });

  it("tells a tracked ignored file from an untracked one", () => {
    expect(runCase(byId("fs-ignored-untracked"), standIn("naive")).verdict).toBe("PASS");
    expect(runCase(byId("fs-ignored-untracked"), standIn("always-flag")).verdict).toBe("FAIL");
    expect(runCase(byId("fs-ignored-but-tracked"), standIn("naive")).verdict).toBe("PASS");
    expect(runCase(byId("fs-ignored-but-tracked"), standIn("clean")).verdict).toBe("FAIL");
  });

  it("requires an error status, not a finding, only in the strict bad-range case", () => {
    expect(runCase(byId("fail-bad-range-strict"), standIn("naive")).verdict).toBe("PASS");
    expect(runCase(byId("fail-bad-range-strict"), standIn("always-flag"))).toEqual({
      verdict: "FAIL",
      reason: "reported a finding where the scan itself failed",
    });
    expect(runCase(byId("fail-bad-range"), standIn("always-flag")).verdict).toBe("PASS");
  });

  it("detects a scanner that reports clean on a broken allowlist", () => {
    const withRule = { allowlist: ALLOWLIST, emailRule: "email" };
    for (const id of ["al-unreadable-file", "al-malformed-entry"]) {
      expect(runCase(byId(id), standIn("clean", withRule)).verdict).toBe("FAIL");
      expect(runCase(byId(id), standIn("naive", withRule)).verdict).toBe("PASS");
    }
    expect(runCase(byId("al-unreadable-file"), standIn("naive"))).toEqual({ verdict: "SKIP", reason: "needs --allowlist" });
  });

  it("detects a scanner that prints a value, although it found it", () => {
    expect(runCase(byId("base-hosting-token"), standIn("leaky"))).toEqual({
      verdict: "FAIL",
      reason: "printed a planted value",
    });
  });

  it.each(["fail-bad-range", "fail-missing-object", "fail-git-truncated-history", "fail-git-truncated-listing"])(
    "detects a scanner that reports clean after failing: %s",
    (id) => {
      expect(runCase(byId(id), standIn("fail-open"))).toEqual({
        verdict: "FAIL",
        reason: "reported clean although it could not inspect everything",
      });
      expect(runCase(byId(id), standIn("naive")).verdict).toBe("PASS");
    },
    SLOW,
  );

  it("adds the range arguments in range mode only, with {range} filled in", () => {
    const wantsRange = "process.exit(/^--commits=[0-9a-f]{40}\\.\\.[0-9a-f]{40}$/.test(process.argv[1] ?? '') ? 1 : 0)";
    const opts = options([NODE, "-e", wantsRange, "--"], { rangeArgs: ["--commits={range}"] });
    expect(runCase(byId("hist-added-then-removed"), opts).verdict).toBe("PASS");
    expect(runCase(byId("base-email"), opts)).toEqual({ verdict: "FAIL", reason: "reported clean" });
  });

  it("fails a scanner that does not answer within the time budget", () => {
    const hang = options([NODE, "-e", "setTimeout(() => {}, 60000)"], { timeoutMs: 400 });
    expect(runCase(byId("base-email"), hang)).toEqual({ verdict: "FAIL", reason: "no answer within 400 ms" });
  });

  it("lets a case's own time budget win over the default", () => {
    const hang = options([NODE, "-e", "setTimeout(() => {}, 60000)"], { timeoutMs: 30_000 });
    expect(runCase({ ...byId("base-email"), timeoutMs: 300 }, hang).reason).toBe("no answer within 300 ms");
  });

  it("reports an error, not a failure, when the scanner cannot be run or exits with a usage error", () => {
    expect(runCase(byId("base-email"), options(["/nonexistent/scanner"]))).toEqual({
      verdict: "ERROR",
      reason: "scanner could not be run (ENOENT)",
    });
    expect(runCase(byId("base-email"), standIn("no-such-behaviour"))).toEqual({
      verdict: "ERROR",
      reason: "exit 2: neither clean nor found",
    });
  });

  it("reports an unbuildable case without git's message, and removes every repository it made", () => {
    const secret = makeGen("unbuildable").hostingToken();
    const broken: Case = {
      ...byId("base-email"),
      build: () => ({ steps: [{ op: "git", args: ["checkout", secret] }], secrets: [secret] }),
    };
    const noRange: Case = { ...byId("base-email"), mode: "range" };
    const before = readdirSync(tmpdir()).filter((n) => n.startsWith("evasion-corpus-")).length;
    const outcome = runCase(broken, standIn("clean"));
    expect(outcome).toEqual({ verdict: "ERROR", reason: "the case's repository could not be built" });
    expect(runCase(noRange, standIn("clean"))).toEqual({ verdict: "ERROR", reason: "a range case without a range" });
    runCase(byId("fail-unreadable-file"), standIn("naive"));
    expect(readdirSync(tmpdir()).filter((n) => n.startsWith("evasion-corpus-"))).toHaveLength(before);
  });

  it("skips allowlist cases until it is told the path and the rule name", () => {
    expect(runCase(byId("al-wildcard-line"), standIn("naive"))).toEqual({ verdict: "SKIP", reason: "needs --allowlist" });
    const withPath = standIn("naive", { allowlist: ALLOWLIST });
    expect(runCase(byId("al-wildcard-line"), withPath).verdict).toBe("PASS");
    expect(runCase(byId("al-other-rule"), withPath)).toEqual({ verdict: "SKIP", reason: "needs --email-rule" });
    const withRule = standIn("naive", { allowlist: ALLOWLIST, emailRule: "email" });
    expect(runCase(byId("al-exact-entry-control"), withRule).verdict).toBe("PASS");
    expect(runCase(byId("al-other-rule"), withRule).verdict).toBe("PASS");
    // A wrong rule name makes the control fail, which is what the control is for.
    expect(runCase(byId("al-exact-entry-control"), standIn("naive", { allowlist: ALLOWLIST, emailRule: "mail" })).verdict).toBe("FAIL");
  });
});

describe("main", () => {
  const call = (...argv: string[]): { code: number; text: string; lines: string[] } => {
    const lines: string[] = [];
    const code = main(argv, (s) => lines.push(s));
    return { code, text: lines.join("\n"), lines };
  };

  it.each([
    ["no scanner command", ["--only", "base-email"]],
    ["an unknown option", ["--nope", "--", NODE]],
    ["a time budget that is not a positive integer", ["--timeout-ms", "soon", "--", NODE]],
    ["a filter that matches no case", ["--only", "no-such-case", "--", NODE]],
    ["a level that is neither all nor core", ["--level", "judgment", "--", NODE]],
  ])("exits 2 with usage on %s", (_name, argv) => {
    expect(call(...argv)).toMatchObject({ code: 2, text: USAGE });
  });

  it("prints usage on --help and the cases on --list, running nothing", () => {
    expect(call("--help")).toMatchObject({ code: 0, text: USAGE });
    const listed = call("--list");
    expect(listed.code).toBe(0);
    expect(listed.lines).toHaveLength(CASES.length);
    expect(call("--list", "--only", "hist-").lines[0]).toBe(
      "hist-added-then-removed  [range, must-flag, core]  a token added in one commit of the range and removed in the next",
    );
  });

  it("exits 0 with a summary when every chosen case passes; a relative scanner path still works", () => {
    const { code, lines } = call("--only", "base-email", "--", NODE, relative(process.cwd(), STAND_IN), "naive");
    expect(code).toBe(0);
    expect(lines).toEqual([
      "PASS  base-email  a plain email on its own line of a text file",
      "core: 1 cases: 1 passed, 0 failed, 0 errors, 0 skipped",
    ]);
  });

  it("reports judgment cases apart, and --level core keeps them out of the exit status", () => {
    const argv = ["--only", "utf16le", "--", NODE, STAND_IN, "naive"];
    const all = call(...argv);
    expect(all.code).toBe(1);
    expect(all.lines).toEqual([
      "FAIL  enc-utf16le  [judgment] a token in a UTF-16 file with a byte-order mark -- reported clean",
      "judgment: 1 cases: 0 passed, 1 failed, 0 errors, 0 skipped",
    ]);
    const core = call("--level", "core", ...argv);
    expect(core.code).toBe(0);
    expect(core.lines.at(-1)).toBe("judgment: 1 cases: 0 passed, 1 failed, 0 errors, 0 skipped (not counted: --level core)");
    // A core failure still counts, and both groups get their own line.
    const mixed = call("--level", "core", "--only", "enc-", "--", NODE, STAND_IN, "clean");
    expect(mixed.code).toBe(1);
    expect(mixed.lines.slice(-2)).toEqual([
      "core: 3 cases: 0 passed, 3 failed, 0 errors, 0 skipped",
      "judgment: 1 cases: 0 passed, 1 failed, 0 errors, 0 skipped (not counted: --level core)",
    ]);
    expect(call("--list", "--only", "utf16le").lines).toEqual([
      "enc-utf16le  [tree, must-flag, judgment]  a token in a UTF-16 file with a byte-order mark",
    ]);
  });

  it("exits 1 and names each failing case with a reason", () => {
    const { code, lines } = call("--only", "base-email", "--", NODE, STAND_IN, "clean");
    expect(code).toBe(1);
    expect(lines).toEqual([
      "FAIL  base-email  a plain email on its own line of a text file -- reported clean",
      "core: 1 cases: 0 passed, 1 failed, 0 errors, 0 skipped",
    ]);
  });

  it("exits 1 on an error, counts skips, and passes the allowlist options through", () => {
    const broken = call("--only", "base-email", "--", "/nonexistent/scanner");
    expect(broken).toMatchObject({ code: 1 });
    expect(broken.lines.at(-1)).toBe("core: 1 cases: 0 passed, 0 failed, 1 errors, 0 skipped");
    expect(call("--only", "al-exact", "--", NODE, STAND_IN, "naive").lines.at(-1)).toBe(
      "core: 1 cases: 0 passed, 0 failed, 0 errors, 1 skipped",
    );
    const allowed = call("--only", "al-exact", "--allowlist", ALLOWLIST, "--email-rule", "email", "--", NODE, STAND_IN, "naive");
    expect(allowed.lines.at(-1)).toBe("core: 1 cases: 1 passed, 0 failed, 0 errors, 0 skipped");
  });

  it("never prints a planted value, even when the scanner does", () => {
    const seed = "print-check";
    const [secret = ""] = buildOf("base-hosting-token", seed).secrets;
    expect(secret).toHaveLength(40);
    const { code, text } = call("--seed", seed, "--only", "base-hosting-token", "--", NODE, STAND_IN, "leaky");
    expect(code).toBe(1);
    expect(text).toContain("printed a planted value");
    expect(leaks(Buffer.from(text), [secret])).toBe(false);
  });

  it.each(["../outside", "/tmp/outside", "sub/../../outside"])("rejects the allowlist path %s, which would leave the repository", (path) => {
    const r = call("--only", "al-", "--allowlist", path, "--email-rule", "email", "--", NODE, STAND_IN, "naive");
    expect(r).toMatchObject({ code: 2, text: USAGE });
    expect(call("--only", "al-exact", "--allowlist", "sub/dir/.allow", "--email-rule", "email", "--", NODE, STAND_IN, "naive").code).not.toBe(2);
  });

  it("splits --range-args on spaces and fills in the range", () => {
    const wantsFlag = "process.exit(process.argv[1] === '--commits' && /^[0-9a-f]{40}\\.\\.[0-9a-f]{40}$/.test(process.argv[2] ?? '') ? 1 : 0)";
    const { code } = call("--only", "hist-added-then-removed", "--range-args=--commits {range}", "--", NODE, "-e", wantsFlag, "--");
    expect(code).toBe(0);
  });
});

describe("stand-in scanner", () => {
  const run = (behaviour: string | undefined, id: string): { code: number; text: string; secrets: readonly string[] } => {
    const build = buildOf(id);
    const at = materialise(build, scratch());
    const lines: string[] = [];
    const code = scan(behaviour, at.range, at.repo, (s) => lines.push(s));
    return { code, text: lines.join("\n"), secrets: build.secrets };
  };

  it("rejects an unknown behaviour with a usage error", () => {
    expect(run(undefined, "base-email").code).toBe(2);
    const unknown = run("thorough", "base-email");
    expect(unknown.code).toBe(2);
    expect(unknown.text).toContain("usage:");
  });

  it("clean and always-flag do not look at the repository", () => {
    expect(run("clean", "base-email")).toMatchObject({ code: 0, text: "" });
    expect(run("always-flag", "ph-home-you")).toMatchObject({ code: 1, text: "" });
  });

  it("naive reports location and rule; leaky adds the line", () => {
    const naive = run("naive", "base-email");
    expect(naive).toMatchObject({ code: 1, text: "notes.txt:1: email" });
    const leaky = run("leaky", "base-email");
    expect(leaky.code).toBe(1);
    expect(leaks(Buffer.from(leaky.text), leaky.secrets)).toBe(true);
    expect(run("naive", "ph-home-you")).toMatchObject({ code: 0, text: "" });
  });

  it("naive reads added lines from the range and honours its allowlist", () => {
    const ranged = run("naive", "hist-added-then-removed");
    expect(ranged.code).toBe(1);
    expect(ranged.text).toMatch(/^[0-9a-f]{40}\.\.[0-9a-f]{40}:\d+: provider-token$/);
    expect(run("naive", "al-exact-entry-control").code).toBe(0);
  });

  // As root a mode-0 file is still readable, so there is no read failure to stop on.
  it.skipIf(process.getuid?.() === 0)("naive stops on an error where fail-open carries on", () => {
    expect(run("naive", "fail-bad-range")).toMatchObject({ code: 2, text: "error: the scan could not finish" });
    expect(run("fail-open", "fail-bad-range")).toMatchObject({ code: 0, text: "" });
    expect(run("naive", "fail-unreadable-file").code).toBe(2);
    expect(run("fail-open", "fail-unreadable-file").code).toBe(0);
  });
});
