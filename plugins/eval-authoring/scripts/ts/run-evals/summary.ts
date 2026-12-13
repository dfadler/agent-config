/**
 * The paste-ready Markdown summary of a run, and the marked block that carries
 * it in a PR body. Pure: no I/O, so it is tested from recorded result text.
 */
import { isAbsolute } from "node:path";
import { readAggregateResult } from "../parser/index.ts";
import { atCeiling, CEILING, type Assessment } from "../discrimination.ts";
import { deltaBar, diagnose } from "../diagnose/verdict.ts";
import type { BoundaryReport } from "./boundary.ts";

export const BLOCK_START = "<!-- run-evals:start -->";
export const BLOCK_END = "<!-- run-evals:end -->";

const REPLY_MAX = 300;
const REPLACEMENT = "[REDACTED]";

/** Anything token-like, replaced before text is quoted. Conservative: a long unbroken run is redacted too. */
const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(api[_-]?key|token|secret|password|passwd|authorization)(\s*[:=]\s*)(?:Bearer\s+)?\S+/gi,
  /\bBearer\s+[\w.~+/=-]{8,}/gi,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/g,
  /\b(?:sk|pk|rk)-[\w-]{16,}/g,
  /\bgh[pousr]_\w{20,}/g,
  /\bgithub_pat_\w{20,}/g,
  /\bxox[abprs]-[\w-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /[A-Za-z0-9+/_-]{32,}={0,2}/g,
];

/** Redact token-like strings (the key name of a `key=value` pair is kept). */
export const redact = (text: string): string =>
  SECRET_PATTERNS.reduce(
    (t, re) =>
      t.replace(re, (...m: string[]) =>
        re === SECRET_PATTERNS[0] ? `${m[1] ?? ""}${m[2] ?? ""}${REPLACEMENT}` : REPLACEMENT,
      ),
    text,
  );

/**
 * `home` replaced with `~` on a path boundary only (followed by `/` or the end of
 * the text, the same rule as the caffeinate exit path): `/Users/x` masks
 * `/Users/x/repo` but leaves `/Users/xavier` alone. Applied before `redact`,
 * whose long-run catch-all would otherwise eat the whole path prefix.
 */
export const maskHome = (text: string, home: string): string => {
  const bare = home.replace(/\/+$/, "");
  return bare === ""
    ? text
    : text.replace(new RegExp(`${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=/|$)`, "g"), "~");
};

/** One line, redacted, truncated, and unable to close the code span or fake a block marker. */
export const quoteSafe = (text: string, max: number = REPLY_MAX): string => {
  const flat = redact(text)
    .replace(/\s+/g, " ")
    .replace(/`/g, "'")
    .replace(/<!--/g, "<!- -")
    .trim();
  return flat.length > max ? `${flat.slice(0, max)}... (truncated)` : flat;
};

type Rec = Readonly<Record<string, unknown>>;
export const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

export const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);

export const parse = (text: string | undefined): Rec | undefined => {
  if (text === undefined) return undefined;
  try {
    const j: unknown = JSON.parse(text);
    return isRec(j) ? j : undefined;
  } catch {
    return undefined;
  }
};

/** The content blocks of each assistant message in a `trace.jsonl` (stream-json lines), in order. */
const assistantContent = (trace: string | undefined): readonly (readonly unknown[])[] =>
  (trace ?? "").split("\n").map((line) => {
    const e = parse(line);
    return isRec(e) && e["type"] === "assistant" && isRec(e["message"]) ? list(e["message"]["content"]) : [];
  });

/** A run's `trace.jsonl` through `readFile`; undefined unless `tracePath` is absolute (a relative one would resolve against the cwd) and readable. */
export const traceOf = (
  run: Rec,
  readFile: (path: string) => string | undefined,
): string | undefined => {
  const p = run["tracePath"];
  return typeof p === "string" && isAbsolute(p) ? readFile(p) : undefined;
};

/** True when the trace's last non-empty line is not a JSON record: the file was cut short, so its last message may be missing. */
export const truncatedTrace = (trace: string): boolean => {
  const last = trace.split("\n").findLast((l) => l.trim() !== "");
  return last !== undefined && parse(last) === undefined;
};

/** The text of the last assistant message in a `trace.jsonl`; undefined when there is none. */
export const finalReply = (trace: string | undefined): string | undefined => {
  const texts = assistantContent(trace).flatMap((content) => {
    const t = content.flatMap((b) => (isRec(b) && b["type"] === "text" && typeof b["text"] === "string" ? [b["text"]] : []));
    return t.length > 0 ? [t.join("\n")] : [];
  });
  return texts.at(-1);
};

export interface ToolCall {
  readonly name: string;
  /** The call's input as JSON text (unredacted: quote it through `quoteSafe` or `redact`). */
  readonly input: string;
}

/** Every tool call in a `trace.jsonl`, in order. */
export const toolCalls = (trace: string | undefined): readonly ToolCall[] =>
  assistantContent(trace).flatMap((content) =>
    content.flatMap((b) =>
      isRec(b) && b["type"] === "tool_use" && typeof b["name"] === "string"
        ? [{ name: b["name"], input: JSON.stringify(b["input"] ?? null) }]
        : [],
    ),
  );

export interface FailedGrader {
  readonly run: number;
  readonly grader: string;
  readonly explanation: string | undefined;
  readonly reply: string | undefined;
}

export interface CaseRow {
  readonly caseName: string;
  readonly with: number | undefined;
  readonly without: number | undefined;
  readonly delta: number | undefined;
  /** Share of runs that passed (every grader at the threshold) in the plugin arm and in the no-plugin arm; the mean score hides an all-or-nothing case. */
  readonly passRate?: number | undefined;
  readonly passRateWithout?: number | undefined;
  /** Usable runs in the plugin arm and in the no-plugin arm; omitted when the result could not be diagnosed. */
  readonly runs?: number;
  readonly runsWithout?: number;
  /** The delta diagnose() judges, recomputed from usable runs; the file's `delta` counts errored and skipped runs as 0. */
  readonly usableDelta?: number;
  /** 95% bar for the delta (t quantile x SE of the difference); omitted when an arm has under two usable runs. */
  readonly band?: number;
  /** Graders that failed in the plugin arm. */
  readonly failed: readonly FailedGrader[];
  /** Plugin-arm runs in which a `fires` grader failed, and how many runs had one. */
  readonly skillMissed: number;
  readonly skillRuns: number;
}

/** Read the one case row from an invocation's `aggregate-result.json` text; undefined when unreadable. The reply of a failed run comes from its trace via `readFile`; without one it is left out. `firesGraders` names the case's `fires`-role graders (`firesGraderNames`), so the skill-never-fired count does not depend on what the grader is called. */
export const caseRow = (
  caseName: string,
  text: string | undefined,
  readFile: (path: string) => string | undefined = () => undefined,
  firesGraders: readonly string[] = [],
): CaseRow | undefined => {
  const c = list(parse(text)?.["cases"]).find(
    (x) => isRec(x) && x["name"] === caseName,
  );
  if (!isRec(c)) return undefined;
  const agg = isRec(c["aggregates"]) ? c["aggregates"] : {};
  const arms = isRec(c["arms"]) ? c["arms"] : {};
  const runs = list(arms["with"]);
  const firesResults = runs.map((r) =>
    isRec(r) ? list(r["graders"]).filter((g) => isRec(g) && firesGraders.includes(String(g["name"]))) : [],
  );
  const firesRuns = firesResults.filter((gs) => gs.length > 0);
  const parsed = text === undefined ? undefined : readAggregateResult(text);
  const v = parsed?.ok === true ? diagnose(parsed.result).cases.find((x) => x.name === caseName) : undefined;
  const noiseKnown = v !== undefined && v.with.stdDev !== undefined && v.without.stdDev !== undefined;
  return {
    ...(v === undefined ? {} : { runs: v.with.usedRuns, runsWithout: v.without.usedRuns }),
    ...(v?.delta === undefined ? {} : { usableDelta: v.delta }),
    ...(v !== undefined && noiseKnown ? { band: deltaBar(v.with, v.without).bar } : {}),
    skillRuns: firesRuns.length,
    skillMissed: firesRuns.filter((gs) => gs.some((g) => isRec(g) && g["passed"] === false)).length,
    caseName,
    with: num(agg["score"]),
    without: num(agg["scoreWithout"]),
    delta: num(agg["delta"]),
    passRate: num(agg["passRate"]),
    passRateWithout: num(agg["passRateWithout"]),
    failed: runs.flatMap((r, i) => {
      if (!isRec(r)) return [];
      const reply = finalReply(traceOf(r, readFile));
      return list(r["graders"]).flatMap((g) =>
        isRec(g) && g["passed"] === false
          ? [
              {
                run: i + 1,
                grader: typeof g["name"] === "string" ? g["name"] : "(unnamed)",
                explanation:
                  typeof g["explanation"] === "string" ? g["explanation"] : undefined,
                reply,
              },
            ]
          : [],
      );
    }),
  };
};

/** Runs that hit (fired, for a fire rate; fired anyway, for a false-fire rate) out of the runs graded. */
export interface Tally {
  readonly hit: number;
  readonly runs: number;
}

/** One skill (or set of skills one pattern accepts) in the trigger table; a side with no grader is undefined. */
export interface TriggerRow {
  readonly skill: string;
  readonly fires: Tally | undefined;
  readonly falseFires: Tally | undefined;
  /** Characters of the SKILL.md or agent description; "-" when unreadable. */
  readonly descriptionChars: string;
}

const aliasOf = (requested: string | undefined, id: string): string =>
  requested === undefined || requested === id ? "" : ` (alias \`${requested}\`)`;

export interface SummaryInput {
  readonly plugin: string;
  readonly tier: string;
  readonly model: string;
  readonly judgeModel: string;
  /** The alias the ids above were resolved from, when they differ (`sonnet` -> `claude-sonnet-5-5`). */
  readonly requestedModel?: string | undefined;
  readonly requestedJudgeModel?: string | undefined;
  readonly spentUsd: number;
  readonly ceilingUsd: number;
  readonly exit: number;
  readonly command: string;
  readonly unstarted: readonly string[];
  /** A `--changed` run is a subset: this line goes under the heading, in the terminal and in the PR block alike. Null or undefined for a whole tier. */
  readonly subset?: string | null | undefined;
  /** The `--neighbours` plugins loaded beside the plugin under test; undefined when the flag was off. */
  readonly neighbours?: readonly string[] | undefined;
  /** Cases whose without arm came from the baseline cache (#855) instead of this run; empty or undefined when none. */
  readonly baselineCached?: readonly { readonly caseName: string; readonly savedAt: string }[] | undefined;
  /** The trigger table rows; empty or undefined leaves the table out. */
  readonly trigger?: readonly TriggerRow[] | undefined;
  /** The `--trigger-boundary` result; undefined when the flag was off. */
  readonly boundary?: BoundaryReport | undefined;
  /** One per invocation, in run order; `row` undefined when no result could be read. */
  readonly cases: readonly {
    readonly caseName: string;
    readonly exit: number;
    readonly row: CaseRow | undefined;
    /** The case's tags, for the ceiling line (`probe` and `smoke` label a ceiling result as expected). */
    readonly tags?: readonly string[] | undefined;
    /** The free pre-run `assess` result, so the ceiling line can say the case was doubted before the run. */
    readonly pre?: Assessment | undefined;
  }[];
}

/** The ceiling line: cases at or above `CEILING` in both arms, split into those tagged `probe` or `smoke` (held as labelled) and those that are not (no headroom). Empty when none, or in a one-arm run. */
const ceilingLines = (s: SummaryInput, oneArm: boolean): readonly string[] => {
  if (oneArm) return [];
  const both = s.cases.filter((c) => c.row?.with !== undefined && c.row.without !== undefined);
  const checked = both.map((c) => ({
    c,
    r: atCeiling({ with: c.row?.with ?? 0, without: c.row?.without ?? 0, tags: c.tags ?? [] }, c.pre),
  }));
  const flat = checked.filter((x) => x.r.flat);
  if (flat.length === 0) return [];
  const held = flat.flatMap(({ c, r }) => (r.held === undefined ? [] : [`\`${cell(c.caseName)}\` (${r.held})`]));
  const unlabelledRows = flat.filter((x) => x.r.held === undefined);
  const unlabelled = unlabelledRows.map((x) => `\`${cell(x.c.caseName)}\``);
  const doubted = unlabelledRows.filter((x) => x.r.flaggedBefore).map((x) => `\`${cell(x.c.caseName)}\``);
  return [
    "",
    `Ceiling: ${String(flat.length)} of ${String(both.length)} cases at or above ${String(CEILING)} in both arms, no delta.` +
      (held.length === 0 ? "" : ` Held as labelled: ${held.join(", ")}.`) +
      (unlabelled.length === 0
        ? ""
        : ` Unlabelled, so they cannot tell the plugin from no plugin: ${unlabelled.join(", ")}. Rewrite them with a harder prompt, tag them \`probe\` if holding is the point, or drop them.`) +
      (doubted.length === 0 ? "" : ` Flagged before the run, nothing free showed they can fail: ${doubted.join(", ")}.`),
  ];
};

/** Below this many cases a suite's delta is too noisy to call (see author-cases guidance). */
export const DELTA_CASE_FLOOR = 20;

/** A delta from fewer usable runs than this in either arm (the `thorough` tier's 5) is labelled provisional: a 3-run +0.83 shrank to +0.20 at 5 (#856). */
export const PROVISIONAL_BELOW_RUNS = 5;

const fmt = (n: number | undefined): string => (n === undefined ? "-" : n.toFixed(2));
const cell = (s: string): string => s.replace(/\|/g, "\\|");

const rate = (t:Tally | undefined): string =>
  t === undefined || t.runs === 0
    ? "-"
    : `${String(t.hit)}/${String(t.runs)} (${(t.hit / t.runs).toFixed(2)})`;

/** The trigger section: the neighbours line (when the flag was on) and the table; empty when there is neither. */
const triggerLines = (s: SummaryInput): readonly string[] => {
  const rows = s.trigger ?? [];
  return s.neighbours === undefined && rows.length === 0
    ? []
    : [
        "",
        "### Trigger set",
        "",
        ...(s.neighbours === undefined
          ? []
          : [
              `Neighbours loaded beside \`${s.plugin}\` through each case's \`plugins:\` (a staged copy; committed cases untouched): ${s.neighbours.map((n) => `\`${n}\``).join(", ")}. Plugin arm only (\`--neighbours\` forces \`--ablation none\` whatever the tier), so there is no without arm and no delta.`,
              "",
            ]),
        ...(rows.length === 0
          ? ["No tool_used grader on Skill or Agent in the cases that ran, so there is nothing to tabulate."]
          : [
              "Plugin arm only. Fire rate: runs that fired over runs of cases that must fire. False-fire rate: runs that fired over runs of must-not-fire cases. Roles come from each grader's min and max, not its name.",
              "",
              "| skill | fire rate | false-fire rate | description chars |",
              "| --- | --- | --- | --- |",
              ...rows.map(
                (r) =>
                  `| ${cell(r.skill)} | ${rate(r.fires)} | ${rate(r.falseFires)} | ${cell(r.descriptionChars)} |`,
              ),
            ]),
      ];
};

const pct = (n: number): string => `${(n * 100).toFixed(1)}%`;

/** The trigger-boundary section: the fire count with its bound (or why there is none), then one row per negative. */
const boundaryLines = (b: BoundaryReport | undefined): readonly string[] => {
  if (b === undefined) return [];
  const fired = b.rows.filter((r) => r.fired === true);
  const word = (v: boolean | undefined, yes: string, no: string): string => (v === undefined ? "no verdict" : v ? yes : no);
  return [
    "",
    "### Trigger boundary",
    "",
    "One run per prompt, plugin arm only: the exit code is diagnostic and the fire count is the result. A negative scores `fired` when its must-not-fire check failed.",
    "",
    `Fires: ${String(b.fires)} of ${String(b.negatives)} negative prompts. ${
      b.upper === undefined
        ? `Over-trigger bound withheld: ${b.withheld ?? "no verdict"}.`
        : `Wilson 95% upper bound on the over-trigger rate: ${pct(b.upper)}.`
    }`,
    `Vacuity control: ${String(b.twinsFired)} of ${String(b.twinsRun)} should-fire twins fired in this run.`,
    "",
    "| negative | result | twin | twin result |",
    "| --- | --- | --- | --- |",
    ...b.rows.map(
      (r) =>
        `| ${cell(r.caseName)} | ${word(r.fired, "fired", "quiet")} | ${r.twin === undefined ? "-" : cell(r.twin)} | ${word(r.twinFired, "fired", "quiet")} |`,
    ),
    ...(fired.length === 0
      ? []
      : [
          "",
          `Fired: ${fired.map((r) => `\`${cell(r.caseName)}\``).join(", ")}. To keep one as a regression alarm, remove its \`trigger-boundary\` and \`pair:\` tags, add \`arm: both\` to its must-not-fire grader and tag it \`smoke\`; or tighten the skill's description and rerun.`,
        ]),
  ];
};

/** Share of runs that passed, with / without the plugin; not gated. */
const passCell = (row: CaseRow | undefined): string => `${fmt(row?.passRate)} / ${fmt(row?.passRateWithout)}`;

/** The delta with its 95% band and run count, or the bare delta when the result carries no run detail. */
const deltaCell = (row: CaseRow | undefined): string => {
  const fileDelta = fmt(row?.delta);
  if (row?.delta === undefined || row.runs === undefined) return fileDelta;
  // The band is built from usable runs, so judge "inside" against the delta diagnose() judges, not the file's.
  const judged = row.usableDelta ?? row.delta;
  const base = fmt(judged) === fileDelta ? fileDelta : `${fileDelta} (${fmt(judged)} from usable runs)`;
  const without = row.runsWithout ?? row.runs;
  const runs =
    without === row.runs
      ? `${String(row.runs)} run${row.runs === 1 ? "" : "s"}/arm`
      : `${String(row.runs)}/${String(without)} runs`;
  if (row.band === undefined) return `${base} (${runs}, noise unknown)`;
  const provisional = Math.min(row.runs, without) < PROVISIONAL_BELOW_RUNS ? "; provisional" : "";
  const inside = Math.abs(judged) <= row.band ? "; inside band" : "";
  return `${base} ± ${fmt(row.band)} (${runs}${provisional}${inside})`;
};

/** The paste-ready Markdown. Heading "Eval results" is what the PR convention looks for. */
export const renderSummary = (s: SummaryInput): string => {
  const failures = s.cases.flatMap((c) => c.row?.failed.map((f) => ({ c: c.caseName, f })) ?? []);
  const unfired = s.cases.flatMap((c) =>
    c.row !== undefined && c.row.skillMissed > 0 ? [{ caseName: c.caseName, row: c.row }] : [],
  );
  // --neighbours and --trigger-boundary run the plugin arm only: no without or delta column to show.
  const oneArm = s.neighbours !== undefined || s.boundary !== undefined;
  const showDelta = s.tier === "thorough" && !oneArm;
  const hasDelta = showDelta && s.cases.some((c) => c.row?.delta !== undefined);
  return [
    "## Eval results",
    "",
    ...(s.subset == null ? [] : [s.subset, ""]),
    `Tool-generated by run-evals.ts (AI-assisted session); not hand-written. Plugin \`${s.plugin}\`, tier \`${s.tier}\`, model \`${s.model}\`${aliasOf(s.requestedModel, s.model)}, judge \`${s.judgeModel}\`${aliasOf(s.requestedJudgeModel, s.judgeModel)}. Cost $${s.spentUsd.toFixed(4)} of $${String(s.ceilingUsd)} ceiling (list price). Exit ${String(s.exit)}.`,
    "",
    ...(oneArm
      ? ["| case | score | pass | exit |", "| --- | --- | --- | --- |"]
      : ["| case | with | without | pass | delta | exit |", "| --- | --- | --- | --- | --- | --- |"]),
    ...s.cases.map(
      (c) =>
        oneArm
          ? `| ${cell(c.caseName)} | ${fmt(c.row?.with)} | ${fmt(c.row?.passRate)} | ${String(c.exit)}${c.row === undefined ? " (no readable result)" : ""} |`
          : `| ${cell(c.caseName)} | ${fmt(c.row?.with)} | ${fmt(c.row?.without)} | ${passCell(c.row)} | ${showDelta ? deltaCell(c.row) : "-"} | ${String(c.exit)}${c.row === undefined ? " (no readable result)" : ""} |`,
    ),
    ...s.unstarted.map((n) => (oneArm ? `| ${cell(n)} | not run | | |` : `| ${cell(n)} | not run | | | | |`)),
    ...((s.baselineCached ?? []).length === 0
      ? []
      : [
          "",
          `Baseline cache: the without arm of ${String((s.baselineCached ?? []).length)} of ${String(s.cases.length)} case(s) was reused, not re-run (stored ${(s.baselineCached ?? []).map((c) => `\`${c.caseName}\` ${c.savedAt.slice(0, 10)}`).join(", ")}). Same case, grants, model, judge and claude version, so the plugin edit is the only difference, but that without score is one earlier sample: a delta against it is not a same-run delta. Re-run with \`--no-cache\` to redraw it.`,
        ]),
    ...(hasDelta
      ? ["", `Delta ± band: the 95% bar from the per-run scores (t quantile x standard error of the difference, SE floored at 0.05). A delta inside its band cannot be told from noise. Errored and skipped runs are left out of the band and the judged delta (shown as "from usable runs" when it differs from the file's); "a/b runs" is usable runs with and without the plugin. "provisional" means fewer than ${String(PROVISIONAL_BELOW_RUNS)} usable runs in an arm: rerun with more before quoting the delta.`]
      : []),
    ...(hasDelta && s.cases.length + s.unstarted.length < DELTA_CASE_FLOOR
      ? ["", `Delta not significant below ${String(DELTA_CASE_FLOOR)} cases (this suite has ${String(s.cases.length + s.unstarted.length)}).`]
      : []),
    ...(s.tier === "thorough" || oneArm
      ? []
      : ["", `Delta not measured at tier \`${s.tier}\`: report arm scores only, not a delta, in a PR (even marked preliminary). Re-run at \`thorough\` for a delta.`]),
    ...ceilingLines(s, oneArm),
    ...triggerLines(s),
    ...boundaryLines(s.boundary),
    ...(unfired.length === 0
      ? []
      : [
          "",
          "Fires check failed (a fires check may not be scored, so the score can still look fine; a `min` above 1 can fail on a skill that fired):",
          "",
          ...unfired.map(
            (c) => `- \`${c.caseName}\`: fires check failed in ${String(c.row.skillMissed)} of ${String(c.row.skillRuns)} runs`,
          ),
        ]),
    ...(failures.length === 0
      ? []
      : [
          "",
          "Failed graders (plugin arm):",
          "",
          ...failures.flatMap(({ c, f }) => [
            `- \`${c}\` run ${String(f.run)}, grader \`${f.grader}\`${f.explanation === undefined ? "" : `: ${quoteSafe(f.explanation)}`}`,
            ...(f.reply === undefined ? [] : [`  - reply: \`${quoteSafe(f.reply)}\``]),
          ]),
        ]),
    "",
    "Command:",
    "",
    "```",
    s.command.replace(/`/g, "'"),
    "```",
  ].join("\n");
};

/** The summary wrapped in the PR-body markers. */
export const renderBlock = (summary: string): string =>
  `${BLOCK_START}\n${summary}\n${BLOCK_END}`;

/** Replace the marked block in `body`, or append one when there is none. */
export const withBlock = (body: string, block: string): string => {
  const start = body.indexOf(BLOCK_START);
  const end = body.indexOf(BLOCK_END, start);
  return start !== -1 && end !== -1
    ? `${body.slice(0, start)}${block}${body.slice(end + BLOCK_END.length)}`
    : `${body.trimEnd()}\n\n${block}\n`;
};
