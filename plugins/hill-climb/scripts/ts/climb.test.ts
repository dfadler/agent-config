import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  climb,
  ClimbError,
  gain,
  inScope,
  measured,
  parseScore,
  stopReason,
} from "./climb.ts";

let repo: string;
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const write = (file: string, text: string) => {
  writeFileSync(join(repo, file), text);
};
const read = (file: string) => readFileSync(join(repo, file), "utf8");
const run = (...args: string[]) => climb(args, repo);
const START = ["start", "--score", "cat src/value", "--goal", "up", "--scope", "src", "--repeats", "1"];
const begin = (...extra: string[]) => run(...START, ...extra);
const attempt = (value: string, note = `try ${value}`) => {
  write("src/value", `${value}\n`);
  return run("round", "--note", note);
};

// Building a repo takes seven git calls, so build one and copy it for each test.
let template: string;
beforeAll(() => {
  template = repo = realpathSync(mkdtempSync(join(tmpdir(), "climb-template-")));
  git("init", "-q", "-b", "work");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", "/dev/null");
  mkdirSync(join(repo, "src"));
  write("src/value", "10\n");
  write("scorer.sh", "cat src/value\n");
  git("add", ".");
  git("commit", "-q", "-m", "base");
});
afterAll(() => {
  rmSync(template, { recursive: true, force: true });
});
beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "climb-")));
  cpSync(template, repo, { recursive: true });
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("decisions", () => {
  it.each([
    ["building\n12.5\n\n", 12.5],
    ["-3", -3],
    ["1e3", 1000],
    ["42 files", null],
    ["12\ndone", null],
    ["", null],
    ["NaN", null],
  ])("parses the score in %j as %s", (text, expected) => {
    expect(parseScore(text)).toBe(expected);
  });

  it("takes the median and the spread", () => {
    expect(measured([9, 1, 2])).toEqual({ median: 2, spread: 8 });
    expect(measured([1, 2])).toEqual({ median: 1.5, spread: 1 });
  });

  it("counts a drop as a gain when the goal is down", () => {
    expect(gain("down", 10, 7)).toBe(3);
    expect(gain("up", 10, 7)).toBe(-3);
  });

  it("does not treat a sibling with the same prefix as in scope", () => {
    expect(inScope(["src"], "src/a")).toBe(true);
    expect(inScope(["src"], "src-old/a")).toBe(false);
  });

  it("counts only the rounds since the last kept one as flat", () => {
    const r = (verdict: "kept" | "undone") => ({ note: "", score: 1, reason: "", verdict });
    const limits = { maxRounds: 9, flatLimit: 2 };
    expect(stopReason({ ...limits, rounds: [r("undone"), r("kept"), r("undone")] })).toBeNull();
    expect(stopReason({ ...limits, rounds: [r("kept"), r("undone"), r("undone")] })).toContain("last 2");
  });
});

describe("rounds", () => {
  it("commits a change that improves the score and undoes one that does not", () => {
    begin();
    expect(attempt("12")).toContain("Round 1 kept");
    expect(git("log", "-1", "--format=%s")).toBe("hill-climb round 1: try 12");

    expect(attempt("11")).toContain("Round 2 undone");
    expect(read("src/value")).toBe("12\n");
    expect(attempt("12 ")).toContain("Round 3 undone"); // a tie is not a gain
    expect(git("rev-list", "--count", "HEAD")).toBe("2");
    expect(git("status", "--porcelain")).toBe("");
  });

  it("removes new files and brings back deleted ones on undo, and keeps the patch", () => {
    write("src/other", "keep me\n");
    git("add", ".");
    git("commit", "-q", "-m", "other");
    begin();
    write("src/new", "x\n");
    rmSync(join(repo, "src/other"));
    const out = attempt("5");
    expect(existsSync(join(repo, "src/new"))).toBe(false);
    expect(read("src/other")).toBe("keep me\n");

    const patch = /saved in (.*)/.exec(out)?.[1] ?? "";
    git("apply", patch);
    expect(read("src/value")).toBe("5\n");
    expect(read("src/new")).toBe("x\n");
  });

  it("refuses a round that edits the scorer, and leaves the edit alone", () => {
    begin();
    write("scorer.sh", "echo 999\n");
    expect(() => attempt("12")).toThrow(/outside the scope[\s\S]*scorer\.sh/);
    expect(read("src/value")).toBe("12\n");
    expect(run("status")).toContain("0 of 0 rounds");
  });

  it("undoes a better score when the check fails", () => {
    begin("--check", "test ! -e src/broken");
    write("src/broken", "");
    expect(attempt("99")).toContain("Round 1 failed: check failed");
    expect(read("src/value")).toBe("10\n");
  });

  it("undoes a change that breaks the score command", () => {
    begin();
    expect(attempt("oops")).toContain("Round 1 failed");
    expect(read("src/value")).toBe("10\n");
  });

  it("treats a run over the time limit as a failed round", () => {
    run("start", "--score", 'v=$(cat src/value); [ "$v" = 10 ] || exec sleep 20; echo "$v"', "--goal", "up", "--scope", "src", "--repeats", "1", "--timeout", "1");
    expect(attempt("12")).toContain("Round 1 failed");
  });

  it("lowers the score when the goal is down", () => {
    run("start", "--score", "cat src/value", "--goal", "down", "--scope", "src/value");
    expect(attempt("8")).toContain("Round 1 kept");
  });

  it("ignores a gain no bigger than the spread of the first scores", () => {
    // Prints value+0, value+1, value+2, value+0, ... from a counter outside the repo's files.
    const noisy = 'n=$(cat .git/n 2>/dev/null || echo 0); echo $(((n + 1) % 3)) > .git/n; echo $(($(cat src/value) + n))';
    expect(run("start", "--score", noisy, "--goal", "up", "--scope", "src")).toContain("more than 2");
    expect(attempt("12")).toContain("undone");
    expect(attempt("13")).toContain("kept");
  });

  it("stops at the round limit and when it goes flat", () => {
    begin("--max-rounds", "1");
    expect(attempt("12")).toContain("Stop: reached 1 rounds");
    expect(() => attempt("13")).toThrow(/climb is over/);
    git("checkout", "-q", "--", "src");
    run("finish");

    begin("--flat-limit", "2");
    attempt("1");
    expect(attempt("2")).toContain("Stop: no gain in the last 2 rounds");
  });

  it("refuses an empty round and a moved HEAD", () => {
    begin();
    expect(() => run("round", "--note", "x")).toThrow(/nothing changed/);
    git("commit", "-q", "--allow-empty", "-m", "someone else");
    expect(() => attempt("12")).toThrow(/go back to it/);
  });

  it("keeps the change and logs nothing when the commit is rejected", () => {
    begin();
    const hooks = join(repo, ".git/reject");
    mkdirSync(hooks);
    writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    git("config", "core.hooksPath", hooks);
    expect(() => attempt("12")).toThrow(/git commit failed/);
    git("config", "core.hooksPath", "/dev/null");
    expect(run("round", "--note", "again")).toContain("Round 1 kept");
  });
});

describe("start", () => {
  it.each([
    ["main", () => git("checkout", "-q", "-b", "main"), /not main/],
    ["uncommitted work", () => { write("notes", "x"); }, /commit or stash[\s\S]*notes/],
  ])("refuses to start with %s", (_name, arrange, message) => {
    arrange();
    expect(() => begin()).toThrow(message);
  });

  it.each([
    [["--scope", "."], /not the whole repo/],
    [["--scope", "../x"], /not the whole repo/],
    [["--scope", "nope"], /tracks nothing/],
    [["--check", "false"], /fails before any change/],
    [["--holdout", "echo hi"], /held-back score: the last line/],
    [["--holdout", "touch litter; echo 1"], /changed files[\s\S]*litter/],
    [["--max-rounds", "0"], /whole number/],
    [["--min-gain=-1"], /0 or more/],
    [["--goal", "sideways"], /up or down/],
    [["--bogus"], /Usage/],
  ])("refuses %j", (extra, message) => {
    expect(() => begin(...extra)).toThrow(message);
    expect(() => run("status")).toThrow(/no climb in progress/);
  });

  it("refuses a second climb while one is open", () => {
    begin();
    expect(() => begin()).toThrow(/already in progress/);
  });
});

describe("finish", () => {
  it.each([
    ["echo $((100 + $(cat src/value)))", "improved too"],
    ["echo $((100 - $(cat src/value)))", "WORSE"],
    ["echo 7", "no real change"],
  ])("judges the gain by the held-back score %s", (holdout, verdict) => {
    expect(begin("--holdout", holdout)).not.toMatch(/Held-back score \d/);
    attempt("12", "a | b");
    const out = run("finish");
    expect(out).toContain("Score 10 to 12");
    expect(out).toContain(verdict);
    expect(out).toContain("| 1 | a \\| b | 12 | kept |");
  });

  it("says so when there is no held-back score, archives the log and allows a new climb", () => {
    begin();
    attempt("12");
    expect(run("finish")).toContain("No held-back score was set");
    const archive = readdirSync(join(repo, ".git")).find((d) => d.startsWith("hill-climb-"));
    expect(readdirSync(join(repo, ".git", archive ?? "")).sort()).toEqual(["report.md", "round-1.patch", "state.json"]);
    expect(begin()).toContain("Baseline 12");
  });

  it("does not run the held-back score again when no change was kept", () => {
    begin("--holdout", "test ! -e .git/spent && touch .git/spent && echo 1");
    attempt("5");
    expect(run("finish")).toContain("No change was kept");
  });

  it("refuses while a change is unscored", () => {
    begin();
    write("src/value", "50\n");
    expect(() => run("finish")).toThrow(/unscored change/);
  });
});

describe("command line", () => {
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "climb.ts"), ...args], { cwd: repo, encoding: "utf8" });

  it("prints help, and exits 2 for bad usage and 1 for a refusal", () => {
    expect(cli("--help").stdout).toContain("Usage:");
    expect(cli().status).toBe(2);
    expect(cli("fly").status).toBe(2);
    const refused = cli("status");
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("no climb in progress");
  });

  it("reports a directory outside git as a refusal", () => {
    expect(() => climb(["status"], tmpdir())).toThrow(ClimbError);
  });
});
