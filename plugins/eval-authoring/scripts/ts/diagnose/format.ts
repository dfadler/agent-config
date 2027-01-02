import { basename, dirname } from "node:path";
import type { CaseEvidence } from "./evidence.ts";
import type { ArmStats, CaseVerdict, Diagnosis } from "./verdict.ts";

const arm = (s: ArmStats): string =>
  s.usedRuns === 0
    ? `none of ${String(s.runs)} runs usable`
    : `${String(s.mean)}${s.stdDev === undefined ? "" : ` (sd ${String(s.stdDev)})`} over ${String(s.usedRuns)}/${String(s.runs)} runs`;

const evidenceText = (e: CaseEvidence | undefined): readonly string[] =>
  e === undefined
    ? []
    : [
        e.replies.length === 0
          ? "  replies: none found"
          : `  replies in ${dirname(e.replies[0] ?? "")}: ${e.replies.map((p) => basename(p)).join(" ")}`,
        ...e.toolErrors.map((t) => `  tool error (${t.runs.join(", ")}): ${t.tool}: ${t.message}`),
        ...(e.untraced === 0
          ? []
          : [`  tool errors unknown for ${String(e.untraced)} of ${String(e.runs)} runs: no readable trace`]),
      ];

const caseText = (c: CaseVerdict, e?: CaseEvidence): string =>
  [
    `${c.name}: ${c.verdict}`,
    `  ${c.reason}`,
    `  delta: ${c.delta === undefined ? "no delta signal" : String(c.delta)}; with: ${arm(c.with)}; without: ${c.without.runs === 0 ? "no runs" : arm(c.without)}${c.scoredGraders === undefined ? "" : `; scored graders: ${String(c.scoredGraders)}`}`,
    ...c.findings.map((f) => `  [${f.severity}] ${f.kind}: ${f.message}`),
    ...evidenceText(e),
  ].join("\n");

/** Human-readable report: one block per case. */
export const formatText = (d: Diagnosis, evidence: readonly CaseEvidence[] = []): string =>
  [
    ...(d.partial
      ? [
          `PARTIAL result${d.partialReason === undefined ? "" : `: ${d.partialReason}`}. Leave it out of trends.`,
        ]
      : []),
    ...d.cases.map((c, i) => caseText(c, evidence[i])),
  ].join("\n\n") + "\n";

/** Machine-readable report. */
export const formatJson = (d: Diagnosis, evidence: readonly CaseEvidence[] = []): string =>
  JSON.stringify({ ...d, cases: d.cases.map((c, i) => ({ ...c, evidence: evidence[i] })) }, null, 2) + "\n";
