import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkArtifactPublished,
  checkDataFilesSaved,
  checkFailureRate,
  checkRankedOpportunities,
  checkWorkflowCountFound,
  DEFAULT_EVALS_PATH,
  gradeAssertion,
  main,
} from "./grade.ts";
import { fakeIo, readObj } from "./test-io.ts";

/** A fresh outputs dir with the given files. */
const outputs = (files: Record<string, string> = {}): string => {
  const dir = mkdtempSync(join(tmpdir(), "grade-"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
};

describe("checkArtifactPublished", () => {
  it("fails when the report is missing or under 1000 bytes", () => {
    expect(checkArtifactPublished(outputs())).toMatchObject({ passed: false, evidence: "report.html not found in outputs directory" });
    expect(checkArtifactPublished(outputs({ "report.html": "<html>tiny</html>" }))).toMatchObject({
      passed: false,
      evidence: "report.html exists but is only 17 bytes (< 1000)",
    });
    expect(checkArtifactPublished(outputs({ "report.html": "x".repeat(999) })).passed).toBe(false);
  });

  it("passes at 1000 bytes", () => {
    expect(checkArtifactPublished(outputs({ "report.html": "x".repeat(1000) })).passed).toBe(true);
  });
});

describe("checkWorkflowCountFound", () => {
  it("counts entries in workflows.json", () => {
    const two = JSON.stringify([{ id: 1 }, { id: 2 }]);
    expect(checkWorkflowCountFound(outputs({ "workflows.json": two }))).toMatchObject({ passed: true, evidence: "workflows.json contains 2 entries" });
    expect(checkWorkflowCountFound(outputs({ "workflows.json": '[{"id":1}]' }))).toMatchObject({ passed: false, evidence: "workflows.json contains only 1 entry (need >= 2)" });
    expect(checkWorkflowCountFound(outputs({ "workflows.json": "[]" })).passed).toBe(false);
  });

  it("does not guess from report.html when workflows.json is missing or broken", () => {
    const html = "<table><tr><td>CI Workflow</td></tr><tr><td>Deploy Workflow</td></tr></table>";
    expect(checkWorkflowCountFound(outputs({ "report.html": html }))).toMatchObject({ passed: false, evidence: "workflows.json not found" });
    expect(checkWorkflowCountFound(outputs({ "workflows.json": "oops", "report.html": html }))).toMatchObject({ passed: false, evidence: "workflows.json is not valid JSON" });
  });
});

describe("checkFailureRate", () => {
  it("defers to the AI grader without a report.json sidecar", () => {
    expect(checkFailureRate(outputs()).passed).toBeNull();
    // Unrelated percentages in the report no longer pass the check.
    expect(checkFailureRate(outputs({ "report.html": "<p>Failure rate: 12.5%</p>" })).passed).toBeNull();
    expect(checkFailureRate(outputs({ "report.json": "oops" })).passed).toBeNull();
  });

  it("reads failure_rate from the sidecar", () => {
    expect(checkFailureRate(outputs({ "report.json": '{"failure_rate":12.5}' }))).toMatchObject({ passed: true, evidence: "report.json failure_rate: 12.5" });
    expect(checkFailureRate(outputs({ "report.json": '{"failure_rate":0}' })).passed).toBe(true);
  });

  it("fails when the sidecar has no usable rate", () => {
    for (const body of ["{}", '{"failure_rate":"12%"}', '{"failure_rate":120}', '{"failure_rate":-1}', '{"failure_rate":null}']) {
      expect(checkFailureRate(outputs({ "report.json": body })).passed).toBe(false);
    }
  });
});

describe("checkRankedOpportunities", () => {
  const card = (severity: string, impact = "saves 10 job-minutes a day") => ({ severity, impact });

  it("defers to the AI grader without a report.json sidecar", () => {
    expect(checkRankedOpportunities(outputs()).passed).toBeNull();
    expect(checkRankedOpportunities(outputs({ "report.html": '<span class="sev-high">a</span><span class="sev-med">b</span>' })).passed).toBeNull();
  });

  it("counts opportunities with a severity and an impact", () => {
    const body = JSON.stringify({ opportunities: [card("high"), card("low")] });
    expect(checkRankedOpportunities(outputs({ "report.json": body }))).toMatchObject({
      passed: true,
      evidence: "report.json lists 2 opportunities with severity and impact",
    });
  });

  it("does not count cards without a valid severity or an impact", () => {
    const bad = JSON.stringify({ opportunities: [card("high"), card("critical"), card("med", ""), { severity: "med" }, "text"] });
    expect(checkRankedOpportunities(outputs({ "report.json": bad }))).toMatchObject({
      passed: false,
      evidence: "report.json lists 1 opportunities with severity and impact (need >= 2)",
    });
    expect(checkRankedOpportunities(outputs({ "report.json": "{}" })).passed).toBe(false);
  });
});

describe("checkDataFilesSaved", () => {
  it("needs both files non-trivially sized", () => {
    expect(checkDataFilesSaved(outputs({ "runs.json": "[{}]", "jobs.json": "[{}]" }))).toMatchObject({
      passed: true,
      evidence: "runs.json (4 bytes) and jobs.json (4 bytes) both exist",
    });
    expect(checkDataFilesSaved(outputs({ "runs.json": "[{}]" }))).toMatchObject({ passed: false, evidence: "Missing or empty: jobs.json" });
    expect(checkDataFilesSaved(outputs({ "runs.json": "[", "jobs.json": "" }))).toMatchObject({
      passed: false,
      evidence: "Missing or empty: runs.json, jobs.json",
    });
  });
});

describe("gradeAssertion", () => {
  it("dispatches programmatic IDs", () => {
    const dir = outputs({ "report.html": "x".repeat(1001) });
    expect(gradeAssertion("artifact_published", "Report published", dir)).toMatchObject({ text: "Report published", passed: true });
    expect(gradeAssertion("artifact_published", "t", outputs()).passed).toBe(false);
    const sidecar = outputs({ "report.json": '{"failure_rate":5,"opportunities":[{"severity":"high","impact":"x"},{"severity":"med","impact":"y"}]}' });
    expect(gradeAssertion("failure_rate_computed", "t", sidecar).passed).toBe(true);
    expect(gradeAssertion("failure_rate_quantified", "t", sidecar).passed).toBe(true);
    expect(gradeAssertion("ranked_opportunities", "t", sidecar).passed).toBe(true);
    expect(gradeAssertion("workflow_count_found", "t", outputs()).passed).toBe(false);
    expect(gradeAssertion("ranked_opportunities", "t", outputs()).passed).toBeNull();
    expect(gradeAssertion("data_files_saved", "t", outputs()).passed).toBe(false);
  });

  it("defers everything else to the AI grader", () => {
    expect(gradeAssertion("critical_path_identified", "LLM-graded", outputs())).toEqual({
      text: "LLM-graded",
      passed: null,
      evidence: "requires_ai_grader",
    });
  });
});

describe("main", () => {
  const evals = (extra: object[] = []): string => {
    const p = join(mkdtempSync(join(tmpdir(), "grade-evals-")), "evals.json");
    writeFileSync(
      p,
      JSON.stringify({
        evals: [
          { id: 1, assertions: [{ id: "artifact_published", text: "A" }, { id: "qualitative_thing", text: "B" }] },
          { id: 2, assertions: [{ id: "data_files_saved", text: "C" }] },
          ...extra,
        ],
      }),
    );
    return p;
  };

  /** <run>/outputs plus an optional eval_metadata.json beside it. */
  const run = (meta?: object, files: Record<string, string> = {}) => {
    const runDir = mkdtempSync(join(tmpdir(), "grade-run-"));
    const out = join(runDir, "outputs");
    mkdirSync(out);
    for (const [name, body] of Object.entries(files)) writeFileSync(join(out, name), body);
    if (meta !== undefined) writeFileSync(join(runDir, "eval_metadata.json"), JSON.stringify(meta));
    return { out, grading: join(runDir, "nested", "grading.json") };
  };

  it("grades the eval named by eval_metadata.json and writes grading.json", () => {
    const r = run({ eval_id: 2 }, { "runs.json": "[{}]", "jobs.json": "[{}]" });
    const a = fakeIo();
    expect(main(["--output-dir", r.out, "--grading-out", r.grading], a.io, evals())).toBe(0);
    expect(readObj(r.grading)).toEqual({
      assertions: [{ text: "C", passed: true, evidence: "runs.json (4 bytes) and jobs.json (4 bytes) both exist" }],
      overall_passed: null,
      summary: "1 passed, 0 failed programmatically; 0 require AI grading",
    });
    expect(a.out()).toContain("1 passed, 0 failed, 0 deferred to AI");
  });

  it("falls back to the first eval without metadata", () => {
    const r = run(undefined, { "report.html": "x".repeat(1001) });
    expect(main(["--output-dir", r.out, "--grading-out", r.grading], fakeIo().io, evals())).toBe(0);
    expect(readObj(r.grading)["summary"]).toBe("1 passed, 0 failed programmatically; 1 require AI grading");
  });

  it("falls back to the first eval for an unknown id, and tolerates an empty eval list", () => {
    const r = run({ eval_id: 99 });
    expect(main(["--output-dir", r.out, "--grading-out", r.grading], fakeIo().io, evals())).toBe(0);
    expect(readObj(r.grading)["summary"]).toBe("0 passed, 1 failed programmatically; 1 require AI grading");
    const empty = join(mkdtempSync(join(tmpdir(), "grade-evals-")), "evals.json");
    writeFileSync(empty, '{"evals":[]}');
    const r2 = run();
    expect(main(["--output-dir", r2.out, "--grading-out", r2.grading], fakeIo().io, empty)).toBe(0);
    expect(readObj(r2.grading)["assertions"]).toEqual([]);
  });

  it("ships an evals.json the default path can find", () => {
    const r = run({ eval_id: 1 });
    expect(main(["--output-dir", r.out, "--grading-out", r.grading], fakeIo().io, DEFAULT_EVALS_PATH)).toBe(0);
  });

  it("reports an unreadable evals.json and bad usage", () => {
    const r = run();
    const bad = fakeIo();
    expect(main(["--output-dir", r.out, "--grading-out", r.grading], bad.io, "/nonexistent/evals.json")).toBe(1);
    expect(bad.err()).toContain("cannot read");
    expect(main(["--output-dir", r.out], fakeIo().io)).toBe(2);
    expect(main(["--bogus"], fakeIo().io)).toBe(2);
    const h = fakeIo();
    expect(main(["--help"], h.io)).toBe(0);
    expect(h.out()).toContain("Usage:");
  });
});
