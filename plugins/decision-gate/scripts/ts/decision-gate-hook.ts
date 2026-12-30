// PreToolUse hook (ExitPlanMode, Bash): ask before a plan is presented, or a
// `gh issue create` / `gh pr create` body is published, when it states a
// platform capability ("X supports Y", "the limit is N", "the default is Z")
// with no source and no "unverified" marker (#1275, decision-gate piece).
// It asks, never denies, and fails open: any internal problem means "no opinion".
//
// Off switch: DECISION_GATE=off (best under settings.json's `env` key). Hook ID
// for the per-hook gating helper (#1151, not yet built): hook/decision-gate/decision-gate-hook.
//
// False-positive budget: ask on at most ~1 in 20 ordinary plans or bodies.
// Three levers hold it down: only three narrow claim shapes match, a sentence
// carrying a source cue or an unverified marker is exempt, and a weak claim
// ("X supports Y") only counts when two or more appear. Measure with
// `node decision-gate-hook.ts --scan <file>...` over real bodies before widening.
//
// ponytail: regex heuristics over English prose; they miss paraphrases and
// cannot tell a platform fact from a statement about the plan's own design.
// Upgrade path: the verifier subagent from #1275, not a bigger regex.
import { readFileSync } from "node:fs";

export type Env = Readonly<Record<string, string | undefined>>;

// Strong: a specific number or value is asserted about a tool.
const STRONG = [
  /\b(?:limit|cap|maximum|quota|timeout|ceiling)\s+(?:is|of)\s+`?\d/i,
  /\b(?:limited|capped)\s+to\s+`?\d/i,
  /\bdefaults?\s+(?:is|to|of)\s+`?[\w"'./-]/i,
  /\bdefault\s+value\s+is\b/i,
];
// Weak: a named thing is said to (not) support or require something.
const WEAK =
  /(?:`[^`]+`|\b[A-Z][\w.-]*)\s+(?:does\s+not|doesn't|cannot|can't|will\s+not|won't)?\s*(?:supports?|allows?|accepts?|ignores?|honou?rs?|respects?|requires?)\s+\S/;
// A sentence that names a source or admits it is unchecked is not a finding.
const SOURCED =
  /https?:\/\/|\]\(|\bdocs?\b|documentation|according to|\bper the\b|\bsee\b|\bsource:|\bverified\b|\btested\b|\bI ran\b|\bunverified\b|\bunconfirmed\b|\bassum(?:e|ed|ing|ption)\b|\bunsure\b|--help|\.(?:md|ts|json|sh|yaml):?\d*\b|:\d+\b|#\d+/i;

const GH_CREATE = /(?:^|[\s;&|])gh\s+(?:issue|pr)\s+create\b/;

const sentences = (text: string): string[] =>
  text
    .replace(/```[\s\S]*?```/g, "\n")
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== "" && !s.startsWith(">"));

export interface Finding {
  readonly strong: readonly string[];
  readonly weak: readonly string[];
}

export const findClaims = (text: string): Finding => {
  const open = sentences(text).filter((s) => !SOURCED.test(s));
  return {
    strong: open.filter((s) => STRONG.some((r) => r.test(s))),
    weak: open.filter((s) => !STRONG.some((r) => r.test(s)) && WEAK.test(s)),
  };
};

/** The sentences to ask about, or [] when the text is fine. */
export const flagged = (text: string): readonly string[] => {
  const f = findClaims(text);
  return f.strong.length > 0 || f.weak.length >= 2 ? [...f.strong, ...f.weak] : [];
};

const MAX_SHOWN = 3;

const reasonFor = (claims: readonly string[], what: string): string => {
  const shown = claims
    .slice(0, MAX_SHOWN)
    .map((c) => `- ${c.length > 140 ? `${c.slice(0, 137)}...` : c}`)
    .join("\n");
  const more = claims.length > MAX_SHOWN ? `\n(+${String(claims.length - MAX_SHOWN)} more)` : "";
  return `This ${what} states capabilities, limits or defaults with no source:\n${shown}${more}\nAdd a source (docs URL, file:line, command run) or mark each "unverified", then retry. Approve as is if these are your own design, not platform facts. Set DECISION_GATE=off to skip this check.`;
};

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === "object" && v !== null;

/** stdin JSON in, stdout JSON out ("" = no opinion). Never throws. */
export const runHook = (raw: string, env: Env): string => {
  try {
    if (env["DECISION_GATE"] === "off") return "";
    const e: unknown = JSON.parse(raw);
    if (!isRecord(e)) return "";
    const input = isRecord(e["tool_input"]) ? e["tool_input"] : {};
    let text: unknown;
    let what: string;
    if (e["tool_name"] === "ExitPlanMode") {
      text = input["plan"];
      what = "plan";
    } else if (e["tool_name"] === "Bash") {
      const cmd = input["command"];
      text = typeof cmd === "string" && GH_CREATE.test(cmd) ? cmd : undefined;
      what = "issue or PR";
    } else return "";
    if (typeof text !== "string") return "";
    const claims = flagged(text);
    if (claims.length === 0) return "";
    return `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: reasonFor(claims, what),
      },
    })}\n`;
  } catch {
    return "";
  }
};

if (import.meta.main) {
  if (process.argv[2] === "--scan") {
    // Dev aid for the false-positive budget: print the flagged sentences per file.
    for (const f of process.argv.slice(3)) {
      const c = flagged(readFileSync(f, "utf8"));
      if (c.length > 0) process.stdout.write(`${f}\n${c.map((s) => `  ${s}\n`).join("")}`);
    }
  } else {
    const chunks: string[] = [];
    for await (const c of process.stdin) chunks.push(String(c));
    process.stdout.write(runHook(chunks.join(""), process.env));
  }
}
