import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EXIT,
  TLA_SHA256,
  invariantsIn,
  judge,
  main,
  parseCheck,
  readTlc,
  realDeps,
  type Deps,
  type Result,
} from "./tlc.ts";

const EXAMPLE = fileURLToPath(new URL("../../examples/charge-once", import.meta.url));

const result = (status: number, stdout = "", stderr = ""): Result => ({ status, stdout, stderr });
const PASS = result(
  0,
  "Model checking completed. No error has been found.\n  Estimates of the probability\n" +
    "1,294 states generated, 1,027 distinct states found, 0 states left on queue.\n",
);
const broken = (name: string): Result =>
  result(
    12,
    `Error: Invariant ${name} is violated.\nError: The behavior up to this point is:\nState 1: <Initial predicate>\n` +
      "paid = 2\n\n9 states generated, 7 distinct states found, 1 states left on queue.\n",
  );

const BASE = {
  rule: "Paid once.",
  harm: "Paid twice.",
  limits: "Two workers.",
  module: "M.tla",
  covers: { "src/pay.ts": "" },
  runs: [
    { kind: "holds", config: "Holds.cfg" },
    { kind: "sabotage", config: "Broken.cfg", violates: "Once", breaks: "no lock" },
  ],
};

let repo: string;
let dir: string;
let lines: string[];
/** What the stand-in TLC answers, by config. */
let answers: Record<string, Result>;
let javaRuns: { args: readonly string[]; cwd: string }[];

const git = (...args: string[]): string => {
  const run = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout.trim();
};

const deps = (over: Partial<Deps> = {}): Deps => ({
  ...realDeps(),
  env: { TLA_TOOLS_JAR: join(repo, "tla2tools.jar") },
  home: repo,
  exec: (cmd, args, cwd) => {
    if (cmd !== "java") return realDeps().exec(cmd, args, cwd);
    if (args[0] === "-version") return result(0);
    javaRuns.push({ args, cwd });
    return answers[args[args.indexOf("-config") + 1] ?? ""] ?? result(1, "no answer set");
  },
  sha256: () => TLA_SHA256,
  out: (text) => lines.push(text),
  ...over,
});

const put = (path: string, text: string): void => {
  writeFileSync(join(repo, path), text);
};
const setCheck = (over: object): void => {
  put("formal/check.json", JSON.stringify({ ...BASE, ...over }));
};
const check = (...flags: string[]): number => main(["check", dir, ...flags], deps());
const output = (): string => lines.join("\n");
const saved = (): unknown => JSON.parse(readFileSync(join(dir, "check.json"), "utf8"));

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "tlc-test-"));
  dir = join(repo, "formal");
  lines = [];
  javaRuns = [];
  answers = { "Holds.cfg": PASS, "Broken.cfg": broken("Once") };
  mkdirSync(dir);
  mkdirSync(join(repo, "src"));
  git("init", "-q");
  put("src/pay.ts", "pay();\n");
  put("tla2tools.jar", "jar");
  put("formal/M.tla", "---- MODULE M ----\n====\n");
  put("formal/Holds.cfg", "SPECIFICATION Spec\nINVARIANT Once\n");
  put("formal/Broken.cfg", "SPECIFICATION Spec\nINVARIANT Once\n");
  setCheck({});
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x");
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("check", () => {
  it("records the covered files on --sync, then passes until one changes", () => {
    expect(check("--sync")).toBe(EXIT.ok);
    const blob = git("rev-parse", "HEAD:src/pay.ts");
    expect(saved()).toMatchObject({ covers: { "src/pay.ts": blob }, commit: git("rev-parse", "HEAD") });
    expect(check()).toBe(EXIT.ok);

    put("src/pay.ts", "payTwice();\n");
    lines = [];
    expect(check()).toBe(EXIT.failed);
    const command = /git (diff \S+ -- \S+)/.exec(output())?.[1] ?? "";
    expect(git(...command.split(" "))).toContain("+payTwice();");
  });

  it("fails before the first sync", () => {
    expect(check()).toBe(EXIT.failed);
    expect(output()).toMatch(/STALE src\/pay\.ts .*never synced/);
  });

  it("fails on a covered file that is gone, and will not sync over it", () => {
    setCheck({ covers: { "src/old.ts": "abc" } });
    expect(check("--sync")).toBe(EXIT.failed);
    expect(output()).toContain("STALE src/old.ts is gone");
    expect(saved()).toMatchObject({ covers: { "src/old.ts": "abc" } });
  });

  it("fails, and does not sync, when the sabotaged code passes", () => {
    answers["Broken.cfg"] = PASS;
    expect(check("--sync")).toBe(EXIT.failed);
    expect(output()).toContain("passed with the code broken on purpose (no lock)");
    expect(saved()).toMatchObject({ covers: { "src/pay.ts": "" } });
  });

  it("fails when the rule breaks on the current code, and prints the steps", () => {
    answers["Holds.cfg"] = broken("Once");
    expect(check("--sync")).toBe(EXIT.failed);
    expect(output()).toMatch(/FAIL holds +Holds\.cfg: Once is broken[\s\S]*paid = 2/);
  });

  it("refuses a rule no run has broken, before running anything", () => {
    put("formal/Holds.cfg", "INVARIANTS Once Never\n");
    expect(check()).toBe(EXIT.config);
    expect(output()).toContain("no sabotage run breaks Never");
    expect(javaRuns).toEqual([]);
  });

  it("refuses a config with no invariant, and a missing file", () => {
    put("formal/Broken.cfg", "SPECIFICATION Spec\n");
    expect(check()).toBe(EXIT.config);
    setCheck({ module: "Gone.tla" });
    expect(check()).toBe(EXIT.config);
    expect(output()).toContain("Gone.tla is not in");
  });

  it("runs TLC on a copy and leaves nothing behind", () => {
    const before = readdirSync(dir);
    check();
    expect(javaRuns).toHaveLength(2);
    for (const run of javaRuns) {
      expect(run.cwd).not.toBe(dir);
      expect(() => readdirSync(run.cwd)).toThrow();
    }
    expect(readdirSync(dir)).toEqual(before);
  });
});

describe("the jar", () => {
  const toolWith = (over: Partial<Deps>): number => main(["tool"], deps(over));

  it("prints the download command and runs nothing when it is missing", () => {
    expect(toolWith({ env: {} })).toBe(EXIT.dependency);
    expect(output()).toMatch(/ask the user first[\s\S]*curl -fL .*v1\.7\.4\/tla2tools\.jar[\s\S]*sha256/);
    expect(main(["check", dir], deps({ env: {} }))).toBe(EXIT.dependency);
    expect(javaRuns).toEqual([]);
  });

  it("refuses a jar with another checksum", () => {
    expect(main(["check", dir], deps({ sha256: () => "bad" }))).toBe(EXIT.dependency);
    expect(output()).toContain("Not running it");
    expect(javaRuns).toEqual([]);
  });

  it("hashes the real file", () => {
    // printf jar | sha256sum
    expect(realDeps().sha256(join(repo, "tla2tools.jar"))).toBe(
      "0163f1eea7894350060624d315234d40c508ab251ba121714e234503045faadd",
    );
  });

  it("says when Java is missing, and when all is well", () => {
    expect(toolWith({ exec: () => result(127) })).toBe(EXIT.dependency);
    expect(output()).toContain("Java is not installed");
    expect(toolWith({})).toBe(EXIT.ok);
  });
});

describe("running programs", () => {
  it("tells a missing program and a failing one apart", () => {
    const real = realDeps();
    expect(real.exec("no-such-program-here", [], repo).status).toBe(127);
    expect(real.exec("git", ["no-such-command"], repo).status).toBe(1);
  });
});

describe("judge", () => {
  const finding = { kind: "finding", config: "Now.cfg", violates: "Once", repro: "repro.ts pays twice" } as const;

  it("reports an open finding without failing, and fails once it stops showing", () => {
    const open = judge(finding, readTlc(broken("Once")));
    expect(open.ok).toBe(true);
    expect(open.line).toMatch(/^OPEN .*current code breaks Once\. Reproduced: repro\.ts pays twice/);
    expect(judge(finding, readTlc(PASS)).ok).toBe(false);
  });

  it("fails when a different invariant breaks", () => {
    expect(judge(finding, readTlc(broken("TypeOK"))).line).toContain("expected Once to break, but TypeOK did");
  });

  it("fails a model in which nothing happens", () => {
    expect(judge({ kind: "holds", config: "H.cfg" }, { kind: "holds", states: 1 }).ok).toBe(false);
  });
});

describe("readTlc", () => {
  it("reads the state count and the steps", () => {
    expect(readTlc(PASS)).toEqual({ kind: "holds", states: 1027 });
    const outcome = readTlc(broken("Once"));
    expect(outcome).toMatchObject({ kind: "violates", invariant: "Once" });
    expect(outcome.kind === "violates" && outcome.trace.endsWith("paid = 2")).toBe(true);
  });

  it.each([
    ["a crash", result(1, "", "java.lang.OutOfMemoryError"), "OutOfMemoryError"],
    ["a pass message with a failing exit code", { ...PASS, status: 1 }, "did not finish"],
    ["exit 0 with no completion line", result(0, "Parsing file M.tla"), "did not finish"],
    ["a timeout", result(124), "smaller bounds"],
    ["a deadlock", result(11, "Error: Deadlock reached.\n"), "CHECK_DEADLOCK FALSE"],
  ])("does not read %s as a pass", (_name, run, message) => {
    const outcome = readTlc(run);
    expect(outcome.kind).toBe("error");
    expect(outcome.kind === "error" && outcome.message).toContain(message);
  });
});

describe("parsing", () => {
  it("finds invariants, skipping comments and other sections", () => {
    const cfg = "INVARIANTS A\n  B \\* C\n(* INVARIANT D *)\nCONSTANT N = 2\nINVARIANT E\n";
    expect(invariantsIn(cfg)).toEqual(["A", "B", "E"]);
    expect(() => invariantsIn("PROPERTY Live\n")).toThrow(/not supported/);
  });

  it.each([
    ["not JSON", "{", /not valid JSON/],
    ["not an object", "[]", /must hold an object/],
    ["no harm", JSON.stringify({ ...BASE, harm: " " }), /"harm"/],
    ["no covered file", JSON.stringify({ ...BASE, covers: {} }), /"covers"/],
    ["a covered file with no id", JSON.stringify({ ...BASE, covers: { a: 1 } }), /must map to a string/],
    ["no runs", JSON.stringify({ ...BASE, runs: [] }), /"runs"/],
    ["an unknown kind", JSON.stringify({ ...BASE, runs: [{ kind: "x", config: "a.cfg" }] }), /"kind"/],
    ["a run that is not an object", JSON.stringify({ ...BASE, runs: [1] }), /must be an object/],
    ["a path outside the folder", JSON.stringify({ ...BASE, module: "../M.tla" }), /next to check\.json/],
    ["an option as a file", JSON.stringify({ ...BASE, module: "-dump" }), /next to check\.json/],
    [
      "a finding with no repro",
      JSON.stringify({ ...BASE, runs: [{ kind: "finding", config: "a.cfg", violates: "Once" }] }),
      /"repro"/,
    ],
  ])("refuses %s", (_name, json, message) => {
    expect(() => parseCheck(json)).toThrow(message);
  });

  it("prints usage for anything else", () => {
    expect(main([], deps())).toBe(EXIT.usage);
    expect(main(["check", dir, "--force"], deps())).toBe(EXIT.usage);
    expect(main(["--help"], deps())).toBe(EXIT.ok);
  });
});

describe("the worked example", () => {
  it("is in sync with the code it describes", () => {
    const { covers } = parseCheck(readFileSync(join(EXAMPLE, "check.json"), "utf8"));
    const blob = spawnSync("git", ["hash-object", "charge.ts"], { cwd: EXAMPLE, encoding: "utf8" }).stdout.trim();
    expect(Object.values(covers)).toEqual([blob]);
  });

  // Needs Java and the pinned jar, so it runs only where someone has set TLA_TOOLS_JAR.
  it.skipIf(process.env.TLA_TOOLS_JAR === undefined)("behaves as described under the real TLC", { timeout: 60_000 }, () => {
    const real = { ...realDeps(), out: (text: string) => lines.push(text) };
    expect(main(["check", EXAMPLE], real), output()).toBe(EXIT.ok);

    // The same model with the sabotage taken out must be caught as a check that cannot fail.
    cpSync(EXAMPLE, dir, { recursive: true });
    cpSync(join(EXAMPLE, "Holds.cfg"), join(dir, "ReadThenWrite.cfg"));
    lines = [];
    expect(main(["check", dir], real)).toBe(EXIT.failed);
    expect(output()).toContain("passed with the code broken on purpose");
  });
});
