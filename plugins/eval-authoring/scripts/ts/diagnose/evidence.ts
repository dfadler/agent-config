// What the verdict cannot show: where each run's final reply is, and which tool calls failed.
// Trace content is DATA: only JSON.parse and string tests, quoted through `quoteSafe`.
import { dirname, join, basename } from "node:path";
import { safeName } from "../run-evals/traces.ts";
import { isRec, list, parse, quoteSafe, traceOf } from "../run-evals/summary.ts";

export interface ToolError {
  readonly tool: string;
  readonly message: string;
  /** `<arm> <run>` for every run that hit it. */
  readonly runs: readonly string[];
}

export interface CaseEvidence {
  readonly name: string;
  /** replies/ files run-evals wrote for this case that can be read. */
  readonly replies: readonly string[];
  readonly toolErrors: readonly ToolError[];
  /** Runs whose trace cannot be read, so their tool errors are unknown. */
  readonly untraced: number;
  readonly runs: number;
}

const MESSAGE_MAX = 200;

/** The line that names the failure; a bare "Exit code N" or stack frame does not. */
const errorLine = (content: unknown): string => {
  const text =
    typeof content === "string"
      ? content
      : list(content).map((b) => (isRec(b) && typeof b["text"] === "string" ? b["text"] : "")).join("\n");
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l !== "");
  return lines.find((l) => /Error\b.*:|not permitted|denied|cannot|not found|failed/i.test(l)) ?? lines[0] ?? "(empty)";
};

/** Every failed tool call in one trace, parent and subagents. */
const errorsIn = (trace: string): readonly { tool: string; message: string }[] => {
  const blocks = trace.split("\n").flatMap((line) => {
    const e = parse(line);
    return e !== undefined && isRec(e["message"]) ? list(e["message"]["content"]).filter(isRec) : [];
  });
  const names = new Map(blocks.filter((b) => b["type"] === "tool_use").map((b) => [b["id"], String(b["name"])]));
  return blocks
    .filter((b) => b["type"] === "tool_result" && b["is_error"] === true)
    .map((b) => ({
      tool: names.get(b["tool_use_id"]) ?? "(unknown tool)",
      message: quoteSafe(errorLine(b["content"]), MESSAGE_MAX),
    }));
};

/** Evidence per case of the result at `resultPath`, in result order. */
export const evidenceOf = (
  resultPath: string,
  resultText: string,
  readFile: (path: string) => string | undefined,
): readonly CaseEvidence[] => {
  // run-evals writes <run>/<invocation>/aggregate-result.json and <run>/replies/<invocation>/<case>/.
  const dir = dirname(resultPath);
  const repliesDir = join(dirname(dir), "replies", basename(dir));
  return list(parse(resultText)?.["cases"]).filter(isRec).map((c) => {
    const name = typeof c["name"] === "string" ? c["name"] : "";
    const arms = isRec(c["arms"]) ? c["arms"] : {};
    const runs = (["with", "without"] as const).flatMap((arm) =>
      list(arms[arm]).filter(isRec).map((run, i) => ({ arm, n: i + 1, run })),
    );
    const traced = runs.map((r) => ({ ...r, trace: traceOf(r.run, readFile) }));
    const byError = new Map<string, ToolError>();
    for (const { arm, n, trace } of traced) {
      for (const { tool, message } of errorsIn(trace ?? "")) {
        const key = `${tool}\0${message}`;
        const seen = byError.get(key)?.runs ?? [];
        const id = `${arm} ${String(n)}`;
        byError.set(key, { tool, message, runs: seen.includes(id) ? seen : [...seen, id] });
      }
    }
    return {
      name,
      replies: runs
        .map(({ arm, n }) => join(repliesDir, safeName(name), `${arm}-${String(n)}.md`))
        .filter((p) => readFile(p) !== undefined),
      toolErrors: [...byError.values()],
      untraced: traced.filter((r) => r.trace === undefined).length,
      runs: runs.length,
    };
  });
};
