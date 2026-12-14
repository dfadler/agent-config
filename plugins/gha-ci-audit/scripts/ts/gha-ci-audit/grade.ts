// Programmatic pre-grader for gha-ci-audit evals.
//
// Handles grep/file-check assertions without LLM tokens. Assertions that need
// language understanding get passed=null and evidence="requires_ai_grader" so
// the grader agent can fill them in.
//
// Usage: node grade.ts --output-dir <path/to/outputs> --grading-out <path/to/grading.json>
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { defaultIo, isObject, str, type Io, type Json } from "./common.ts";

const USAGE = "Usage: grade.ts --output-dir <outputs dir> --grading-out <grading.json>\n";

/** Where evals.json lives relative to this script: scripts/ts/gha-ci-audit -> evals/evals.json. */
export const DEFAULT_EVALS_PATH = join(import.meta.dirname, "..", "..", "..", "evals", "evals.json");

export interface Check {
  /** `null` means "needs the AI grader". */
  readonly passed: boolean | null;
  readonly evidence: string;
}

const readText = (path: string): string | null => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

const size = (path: string): number => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

export const checkArtifactPublished = (dir: string): Check => {
  const report = join(dir, "report.html");
  if (!existsSync(report)) return { passed: false, evidence: "report.html not found in outputs directory" };
  const n = size(report);
  if (n < 1000) return { passed: false, evidence: `report.html exists but is only ${String(n)} bytes (< 1000)` };
  return { passed: true, evidence: `report.html exists and is ${String(n)} bytes` };
};

/** The renderer's `report.json` sidecar (`agents/renderer.md`, Step 4): the numbers the checks below read, so they never parse report.html. */
const readReportJson = (dir: string): Json | null => {
  const text = readText(join(dir, "report.json"));
  if (text === null) return null;
  try {
    const data: unknown = JSON.parse(text);
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
};

/** No sidecar means an older run: the AI grader reads report.html instead of a regex guessing. */
const DEFER: Check = { passed: null, evidence: "requires_ai_grader (no report.json sidecar)" };

export const checkWorkflowCountFound = (dir: string): Check => {
  const text = readText(join(dir, "workflows.json"));
  if (text === null || text === "") return { passed: false, evidence: "workflows.json not found" };
  try {
    const data: unknown = JSON.parse(text);
    const count = Array.isArray(data) ? data.length : 0;
    if (count >= 2) return { passed: true, evidence: `workflows.json contains ${String(count)} entries` };
    return { passed: false, evidence: `workflows.json contains ${count === 1 ? "only 1 entry" : `${String(count)} entries`} (need >= 2)` };
  } catch {
    return { passed: false, evidence: "workflows.json is not valid JSON" };
  }
};

export const checkFailureRate = (dir: string): Check => {
  const sidecar = readReportJson(dir);
  if (sidecar === null) return DEFER;
  const rate = sidecar["failure_rate"];
  if (typeof rate === "number" && rate >= 0 && rate <= 100) {
    return { passed: true, evidence: `report.json failure_rate: ${String(rate)}` };
  }
  return { passed: false, evidence: "report.json has no numeric failure_rate between 0 and 100" };
};

const SEVERITIES = new Set(["high", "med", "low"]);

export const checkRankedOpportunities = (dir: string): Check => {
  const sidecar = readReportJson(dir);
  if (sidecar === null) return DEFER;
  const list = Array.isArray(sidecar["opportunities"]) ? sidecar["opportunities"].filter(isObject) : [];
  // A card counts only with a severity label and an estimated impact (agents/grader.md, "Ranked opportunities").
  const ranked = list.filter((o) => SEVERITIES.has(str(o["severity"]) ?? "") && (str(o["impact"]) ?? "") !== "").length;
  if (ranked >= 2) return { passed: true, evidence: `report.json lists ${String(ranked)} opportunities with severity and impact` };
  return { passed: false, evidence: `report.json lists ${String(ranked)} opportunities with severity and impact (need >= 2)` };
};

export const checkDataFilesSaved = (dir: string): Check => {
  const runs = join(dir, "runs.json");
  const jobs = join(dir, "jobs.json");
  const missing = [runs, jobs].filter((p) => size(p) < 2).map((p) => (p === runs ? "runs.json" : "jobs.json"));
  if (missing.length > 0) return { passed: false, evidence: `Missing or empty: ${missing.join(", ")}` };
  return {
    passed: true,
    evidence: `runs.json (${String(size(runs))} bytes) and jobs.json (${String(size(jobs))} bytes) both exist`,
  };
};

export interface GradedAssertion {
  readonly text: string;
  readonly passed: boolean | null;
  readonly evidence: string;
}

/** Grade one assertion; IDs without a programmatic check defer to the AI grader. */
export const gradeAssertion = (id: string, text: string, outputsDir: string): GradedAssertion => {
  const check = ((): Check => {
    switch (id) {
      case "artifact_published":
        return checkArtifactPublished(outputsDir);
      case "workflow_count_found":
        return checkWorkflowCountFound(outputsDir);
      case "failure_rate_computed":
      case "failure_rate_quantified":
        return checkFailureRate(outputsDir);
      case "ranked_opportunities":
        return checkRankedOpportunities(outputsDir);
      case "data_files_saved":
        return checkDataFilesSaved(outputsDir);
      default:
        return { passed: null, evidence: "requires_ai_grader" };
    }
  })();
  return { text, passed: check.passed, evidence: check.evidence };
};

const readJsonObject = (path: string): Json | null => {
  try {
    const data: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
};

export const main = (argv: string[], io: Io = defaultIo, evalsPath: string = DEFAULT_EVALS_PATH): number => {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        "output-dir": { type: "string" },
        "grading-out": { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    io.err(`${e instanceof Error ? e.message : String(e)}\n${USAGE}`);
    return 2;
  }
  if (parsed.values.help === true) {
    io.out(USAGE);
    return 0;
  }
  const { "output-dir": outDir, "grading-out": gradingOut } = parsed.values;
  if (outDir === undefined || gradingOut === undefined) {
    io.err(`--output-dir and --grading-out are required\n${USAGE}`);
    return 2;
  }
  const outputsDir = resolve(outDir);
  const gradingPath = resolve(gradingOut);

  const evalsData = readJsonObject(evalsPath);
  if (evalsData === null) {
    io.err(`error: cannot read ${evalsPath}\n`);
    return 1;
  }
  // The eval id comes from eval_metadata.json next to outputs/; fall back to the first eval.
  const meta = readJsonObject(join(dirname(outputsDir), "eval_metadata.json"));
  const evalId = meta?.["eval_id"];
  const all = (Array.isArray(evalsData["evals"]) ? evalsData["evals"] : []).filter(isObject);
  const entry = all.find((e) => e["id"] === evalId) ?? all[0] ?? {};
  const specs = (Array.isArray(entry["assertions"]) ? entry["assertions"] : []).filter(isObject);

  const graded = specs.map((s) => gradeAssertion(str(s["id"]) ?? "", str(s["text"]) ?? "", outputsDir));
  const decided = graded.filter((a) => a.passed !== null);
  const passedCount = decided.filter((a) => a.passed === true).length;
  const failedCount = decided.length - passedCount;
  const aiCount = graded.length - decided.length;

  const output = {
    assertions: graded,
    // Stays null until the AI grader resolves every deferred entry.
    overall_passed: null,
    summary: `${String(passedCount)} passed, ${String(failedCount)} failed programmatically; ${String(aiCount)} require AI grading`,
  };
  mkdirSync(dirname(gradingPath), { recursive: true });
  writeFileSync(gradingPath, JSON.stringify(output, null, 2));
  io.out(
    `grade.ts: wrote ${gradingPath} — ${String(passedCount)} passed, ${String(failedCount)} failed, ${String(aiCount)} deferred to AI\n`,
  );
  return 0;
};

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
