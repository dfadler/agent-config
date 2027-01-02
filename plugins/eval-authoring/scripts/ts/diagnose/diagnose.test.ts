import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXIT_FAILURE, EXIT_OK, EXIT_USAGE, main, USAGE } from "./diagnose.ts";
import { DEFAULT_THRESHOLDS, SMALL_ARM_RUNS } from "./verdict.ts";

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const io = (files: Readonly<Record<string, string>>) => ({
  readFile: (p: string): string | undefined => files[p],
});


describe("main", () => {
  it("prints usage for -h and --help, before any other validation", () => {
    for (const flag of ["-h", "--help"]) {
      expect(main([flag, "--format", "xml"], io({}))).toEqual({
        code: EXIT_OK,
        stdout: USAGE,
        stderr: "",
      });
    }
  });

  it("states the default cutoffs from DEFAULT_THRESHOLDS", () => {
    const t = DEFAULT_THRESHOLDS;
    expect(USAGE).toContain(
      `${String(t.seFloor)}, ${String(t.nearCeiling)}, ${String(t.highVariance)} or ${String(t.highVarianceSmallArm)} for an arm of ${String(SMALL_ARM_RUNS)}`,
    );
  });

  it("prints text verdicts for a recorded one-run result", () => {
    const out = main(["r.json"], io({ "r.json": fixture("two-cases-one-run.json") }));
    expect(out.code).toBe(EXIT_OK);
    expect(out.stdout).toContain("example-asks-first: weak-signal");
    expect(out.stdout).toContain(
      "example-runs-with-permission: no-discrimination",
    );
  });

  it("applies a threshold flag to the verdicts", () => {
    const argv = ["--neutral-band", "0.9", "--format", "json", "r.json"];
    const out = main(argv, io({ "r.json": fixture("two-cases-one-run.json") }));
    expect(out.code).toBe(EXIT_OK);
    expect(out.stdout).toContain('"verdict": "no-discrimination"');
    expect(out.stdout).not.toContain('"verdict": "weak-signal"');
  });

  it("--high-variance replaces the cutoff for small and large arms alike", () => {
    // sd 0.329 at 5 runs: under the default small-arm cutoff 0.35, over a 0.3 override.
    const arm = (scores: number[]) =>
      scores.map((score) => ({
        score,
        error: null,
        skippedPaidGraders: false,
        graders: [{ name: "g", passed: true, weight: 1, explanation: "", scored: true }],
      }));
    const doc = {
      schemaVersion: 1,
      partial: false,
      cases: [
        {
          name: "c",
          aggregates: { delta: 0.7 },
          arms: { with: arm([1, 0.4, 1, 0.4, 1]), without: arm([0, 0, 0, 0, 0]) },
        },
      ],
    };
    const files = { "r.json": JSON.stringify(doc) };
    expect(main(["r.json"], io(files)).stdout).not.toContain("run scores vary");
    expect(main(["--high-variance", "0.3", "r.json"], io(files)).stdout).toContain(
      "with run scores vary",
    );
  });

  it("prints the near-ceiling threshold in the ceiling finding", () => {
    const argv = ["--near-ceiling", "0.5", "r.json"];
    const out = main(argv, io({ "r.json": fixture("two-cases-one-run.json") }));
    expect(out.code).toBe(EXIT_OK);
    expect(out.stdout).toContain("(mean >= 0.5)");
  });

  it("keeps a zero delta out of negative-delta under a tiny neutral band", () => {
    const argv = ["--neutral-band", "0.001", "r.json"];
    const out = main(argv, io({ "r.json": fixture("two-cases-one-run.json") }));
    expect(out.code).toBe(EXIT_OK);
    expect(out.stdout).toContain("example-runs-with-permission: no-discrimination");
    expect(out.stdout).not.toContain("negative-delta");
  });

  it("rejects an out-of-range threshold, naming the flag and range", () => {
    for (const [argv, range] of [
      [["--neutral-band", "0", "a.json"], "--neutral-band needs a number in (0, 1]"],
      [["--near-ceiling", "95", "a.json"], "--near-ceiling needs a number in (0, 1]"],
    ] as const) {
      const out = main(argv, io({ "a.json": "{}" }));
      expect(out.code).toBe(EXIT_USAGE);
      expect(out.stderr).toContain(range);
    }
  });

  it("names a repeated or unknown option", () => {
    const out = main(["--se-floor", "0.1", "--se-floor", "0.2", "a.json"], io({}));
    expect(out.code).toBe(EXIT_USAGE);
    expect(out.stderr).toContain("unknown or repeated option --se-floor");
  });

  // Trimmed copy of a real `claude plugin eval` llm-graded result. Real, but
  // every judge sample is unanimous (PASS PASS PASS / FAIL FAIL FAIL): no real split.
  it("reads a real llm-graded result: judgeVotes parsed, no split finding", () => {
    const raw = fixture("real-llm-graded-result.json");
    const out = main(["--format", "json", "r.json"], io({ "r.json": raw }));
    expect(out.code).toBe(EXIT_OK);
    const d: unknown = JSON.parse(out.stdout);
    expect(d).toMatchObject({
      cases: [{ verdict: "discriminates", delta: 0.667 }],
    });
    expect(out.stdout).not.toContain("split-judge-votes");
    expect(raw).toContain('"judgeVotes": [');
    // The fixture carries grader definitions, so a grader that passes in every
    // run of both arms (commit_named) is a warn, not an info, and the with-only
    // skill_fired is not named.
    expect(d).toMatchObject({
      cases: [{ findings: [{ kind: "vacuous-graders", severity: "warn" }] }],
    });
    expect(out.stdout).toContain("commit_named (with 2/2, without 2/2)");
    expect(out.stdout).not.toContain("skill_fired (");
  });

  it("prints JSON verdicts for a recorded three-run result", () => {
    const out = main(
      ["--format", "json", "r.json"],
      io({ "r.json": fixture("two-cases-three-runs.json") }),
    );
    expect(out.code).toBe(EXIT_OK);
    const d: unknown = JSON.parse(out.stdout);
    expect(d).toMatchObject({
      partial: false,
      cases: [
        {
          name: "example-asks-first",
          verdict: "weak-signal",
          delta: 0.25,
          // The fixture carries no case-level grader definitions, so a
          // not_contains guard cannot be told apart: info, not warn.
          findings: [
            { kind: "split-judge-votes" },
            { kind: "vacuous-graders", severity: "info" },
          ],
        },
        {
          name: "example-runs-with-permission",
          verdict: "no-discrimination",
        },
      ],
    });
  });

  it("handles a partial document and a one-arm case", () => {
    const doc = JSON.stringify({
      schemaVersion: 1,
      partial: true,
      partialReason: "cost ceiling",
      cases: [
        { name: "one-arm", arms: { with: [{ score: 1 }] }, aggregates: {} },
      ],
    });
    const out = main(["r.json"], io({ "r.json": doc }));
    expect(out.code).toBe(EXIT_OK);
    expect(out.stdout).toContain("PARTIAL result: cost ceiling");
    expect(out.stdout).toContain("one-arm: no-delta-signal");
    expect(out.stdout).toContain("delta: no delta signal");
  });

  it("exits 1 on an unsupported or unparsable result", () => {
    const out = main(["r.json"], io({ "r.json": "{}" }));
    expect(out.code).toBe(EXIT_FAILURE);
    expect(out.stderr).toContain("r.json: unsupported schemaVersion");
  });

  it.each([
    ["no path", []],
    ["two paths", ["a.json", "b.json"]],
    ["a bad format", ["--format", "xml", "a.json"]],
    ["a missing format value", ["a.json", "--format"]],
    ["an unknown flag", ["--nope"]],
    ["a non-numeric threshold", ["--neutral-band", "abc", "a.json"]],
    ["a zero neutral band", ["--neutral-band", "0", "a.json"]],
    ["a flag=value form", ["--neutral-band=0.1", "a.json"]],
    ["a missing threshold value", ["a.json", "--se-floor"]],
    ["a missing file", ["missing.json"]],
  ])("exits 2 for %s", (_label, argv) => {
    const out = main(argv, io({ "a.json": "{}" }));
    expect(out.code).toBe(EXIT_USAGE);
    expect(out.stdout).toBe("");
    expect(out.stderr).toContain("Usage:");
  });
});

describe("evidence", () => {
  const line = (type: string, content: unknown) => JSON.stringify({ type, message: { content: [content] } });
  const trace = [
    line("assistant", { type: "tool_use", id: "t1", name: "Bash", input: {} }),
    line("user", { type: "tool_result", tool_use_id: "t1", is_error: true, content: "Exit code 1\nnode:internal\nError: Cannot read package config" }),
  ].join("\n");
  const run = (tracePath: string) => ({ score: 1, graders: [{ name: "g", passed: true }], tracePath });
  const result = JSON.stringify({
    schemaVersion: 1,
    cases: [{ name: "c", aggregates: {}, arms: { with: [run("/t/a"), run("/t/a"), run("/t/gone")] } }],
  });
  const files = { "/run/01-c/r.json": result, "/t/a": trace, "/run/replies/01-c/c/with-1.md": "hi" };

  it("prints reply paths, failed tool calls and unreadable traces", () => {
    const out = main(["/run/01-c/r.json"], io(files)).stdout;
    expect(out).toContain("replies in /run/replies/01-c/c: with-1.md\n");
    expect(out).toContain("tool error (with 1, with 2): Bash: Error: Cannot read package config");
    expect(out).toContain("tool errors unknown for 1 of 3 runs");
  });

  it("carries the same evidence in JSON", () => {
    const out = main(["--format", "json", "/run/01-c/r.json"], io(files)).stdout;
    expect(JSON.parse(out)).toMatchObject({ cases: [{ evidence: { toolErrors: [{ tool: "Bash" }] } }] });
  });
});
