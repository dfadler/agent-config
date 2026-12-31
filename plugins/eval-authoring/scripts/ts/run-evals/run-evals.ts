/**
 * run-evals: a cost-tier wrapper around the plugin-eval CLI. Callers pick a
 * tier; the wrapper hides the flags, passes each case's recorded grants,
 * checks the preconditions, and turns the run into one named exit code.
 *
 * Usage: see USAGE below, or run with --help.
 */
import { loadBadReply } from "../check-replies.ts";
import { assess, type Assessment } from "../discrimination.ts";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { readGrantsFile, readSuite } from "../parser/index.ts";
import { isAlias, resolveModelIds } from "./model-id.ts";
import {
  CACHE_DIR,
  cacheKey,
  extractEntry,
  hashTree,
  loadEntry,
  saveEntry,
  spliceResult,
  statusAfterSplice,
  type CacheEntry,
} from "./baseline-cache.ts";
import { buildCliArgs, type Reporting, type RunSpec } from "./command.ts";
import {
  EXIT_CONFIG,
  EXIT_DEPENDENCY,
  EXIT_FAILURE,
  EXIT_INTERNAL,
  EXIT_INTERRUPTED,
  EXIT_OK,
  EXIT_PARTIAL,
  EXIT_USAGE,
  worstExit,
  type ExitCode,
} from "./exit-codes.ts";
import { nodeIo, type Io, type SpawnResult } from "./io.ts";
import {
  AGGREGATE_FILE,
  candidateResultDirs,
  findingsFromText,
  judgeRun,
  plannedCaseProblem,
  rawResultFacts,
  type Judgement,
} from "./outcome.ts";
import { scanOutput } from "./output.ts";
import { BLOCK_END, BLOCK_START } from "./summary.ts";
import {
  TRIGGER_TAG,
  needsBash,
  planGroups,
  planInvocations,
  selectChanged,
  type Invocation,
} from "./plan.ts";
import { runPreflight } from "./preflight.ts";
import { detectableLine, newestRunSd, parseSd } from "./power.ts";
import { boundaryPlan, boundaryReport, type BoundaryReport } from "./boundary.ts";
import { caseRow, maskHome, redact, renderBlock, renderSummary, withBlock } from "./summary.ts";
import {
  DEFAULT_JUDGE_MODEL,
  DEFAULT_MODEL,
  DEFAULT_TIER,
  TIERS,
  COST_RANGE_TEXT,
  ceilingFor,
  floor4,
  parseCost,
  round4,
  QUICK_FLOOR_USD,
  QUICK_PER_CASE_USD,
  TRIGGER_BOUNDARY_TIER,
  isTierName,
  type AblationMode,
  type Tier,
} from "./tiers.ts";
import { replyFiles, runCount, safeName } from "./traces.ts";
import { MIN_CLAUDE_VERSION, MIN_GIT_VERSION, formatVersion } from "./versions.ts";
import { manifestOf } from "./plan.ts";
import { CONFIG_FILE, resolveSettings } from "./config.ts";
import { checkNeighbours, checkStageable, parseNeighbours, stageNeighbours } from "./stage.ts";
import { firesGraderNames, routablesOf, triggerRows } from "./trigger.ts";

/** Variables the desktop app sets when it, not the CLI, holds the login. Verified in #1127. */
const HOST_MANAGED_VARS = [
  "CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST",
  "CLAUDE_CODE_HOST_AUTH_ENV_VAR",
  "CLAUDE_CODE_SDK_HAS_HOST_AUTH_REFRESH",
  "CLAUDE_CODE_CHILD_SESSION",
  "CLAUDECODE",
];

/**
 * The eval child's environment. Under host-managed auth the child reports `Not logged in`
 * even with a key supplied, until the host-managed variables are gone (#1127). Strip them
 * only when a credential is present to take over; without one, leave the environment alone.
 * Returns undefined (inherit) when nothing needs stripping.
 */
export const evalChildEnv = (
  env: Readonly<Record<string, string | undefined>> | undefined,
): Readonly<Record<string, string | undefined>> | undefined => {
  if (env === undefined || env["CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST"] !== "1") return undefined;
  if ((env["ANTHROPIC_AUTH_TOKEN"] ?? "") === "" && (env["ANTHROPIC_API_KEY"] ?? "") === "") return undefined;
  return Object.fromEntries(Object.entries(env).filter(([k]) => !HOST_MANAGED_VARS.includes(k)));
};

export const USAGE = `Usage: run-evals.ts [options] <plugin-path>

Run a plugin's eval cases at a cost tier. The CLI's --case takes one glob, so
the wrapper makes one CLI invocation per case, each under exactly that case's
grants (<eval-dir>/grants.yaml). Passes --scaffold only when you give it here (it
runs each case's scaffold_script as you, outside the sandbox: trusted suites only, any plugin path);
never passes --json or --report.
On macOS each invocation runs under caffeinate -i so the machine stays awake;
the recorded rerun command omits that prefix on purpose, so it pastes anywhere.

Options:
  --tier <name>        quick | standard | thorough (default: ${DEFAULT_TIER})
${Object.values(TIERS).map((t) => `                         ${t.name}: ${t.description}`).join("\n")}
  --max-cost-usd <usd> override the tier's cost ceiling (positive number).
                       The CLI has no default ceiling; the wrapper's tiers set
                       one: quick ${String(QUICK_PER_CASE_USD)} per case with a floor of ${String(QUICK_FLOOR_USD)}, standard
                       ${String(TIERS.standard.maxCostUsd)} and thorough ${String(TIERS.thorough.maxCostUsd)} (flat). The override is always a
                       total for the whole wrapper run, never per case. Each
                       invocation gets the remaining budget as its own
                       --max-cost-usd, the wrapper adds up each result's
                       costUsd (list price, judge calls included), and it
                       stops launching when nothing is left, listing the
                       unstarted cases (exit 7). A result with no readable
                       costUsd is charged its per-case share (ceiling divided
                       by cases), capped at what is left
  --jobs <n>           runs to execute in parallel inside each invocation
                       (the CLI's -j, 1 to 8). Default: the CLI's, 1.
                       The wrapper runs cases one after another, so this is
                       the only concurrency. All runs share your rate limit
  --model <id>         model (default: the "sonnet" alias, resolved once per run to the id the CLI
                       maps it to and recorded as that id; a full claude-... id pins it)
  --judge-model <id>   judge model (default and resolution as --model)
  --eval-dir <dir>     eval directory relative to the plugin
  --case <name-or-glob> run only the cases whose name matches (* and ?
                       are wildcards); the other cases are not planned, so the
                       ceiling, preflight and exit codes cover the subset.
                       One pattern, and no match is an error (exit 3)
  --changed[=<ref>]    run only the cases touched since the merge base with
                       <ref> (default: origin's HEAD, else origin/main),
                       counting committed, staged, unstaged and untracked
                       files under the plugin: a file under a case directory
                       selects that case; skills/<name>/ or agents/<name>.md
                       selects every case tagged <name> or whose tool_used
                       input_match accepts a call to it (bare or as
                       <plugin>:<name>); a change to a skill's or agent's
                       frontmatter (its description) also selects every
                       case tagged 'trigger', a body-only change does not;
                       scripts/** selects every case granted Bash (grants
                       or allowed_tools), or every case when a hook
                       references the script; grants.yaml, the manifest or
                       a hook selects every case; docs and README select
                       nothing. A renamed file counts under both paths. An
                       empty diff is exit 0 with a message. All or nothing:
                       any changed file that maps to no case is listed and
                       exits 1 before anything runs, even when other files
                       did map. With --pr, the block says it is a subset.
                       The file-to-case mapping is a heuristic and can miss
                       cases (hooks named by path, prose-only graders,
                       routing stolen from a sibling skill): run the full
                       tier before a release. Not combined with --case
  --changed-allow-empty
                       with --changed: run the mapped cases (exit 0 when
                       there are none) instead of exiting 1 over the
                       changed files that map to no case
  --neighbours <a,b>   trigger-set mode: run only the cases tagged 'trigger',
                       with the named sibling plugins (directory names directly under plugins/)
                       loaded beside the plugin under test, as other skills
                       compete for the same prompts in real use. The CLI has no
                       flag for this, so the wrapper stages a temp copy of the
                       plugin, copies each neighbour to <copy>/neighbours/<name>
                       and adds plugins: [<copy>, <copy>/neighbours/<name>, ...]
                       to the copy of each case (committed cases are never
                       edited). A case that already has a plugins: list is
                       refused. The plugin under test must itself be under
                       plugins/ (the copy is passed --trust-plugin only then).
                       The summary gains a Trigger set section with fire rate,
                       false-fire rate and description length per skill.
                       Combines with --tier and --changed; --keep-temp keeps
                       the copy. Not combined with --trigger-boundary. Always plugin arm only (--ablation none,
                       whatever the tier): the CLI's baseline arm ignores
                       plugins: and loads no plugin, neighbours included, so
                       a delta would compare the skill with nothing, not
                       with its neighbours; the summary has no without or
                       delta column.
                       Neighbour hooks run inside the eval as you, under the
                       copy's trust; node_modules is not copied
  --trigger-boundary   trigger-boundary suite: run the cases tagged
                       'trigger-boundary' (should-not-fire prompts) and the
                       should-fire twin each names with a 'pair:<case>' tag,
                       one run each, plugin arm only (--ablation none,
                       --threshold 0). The summary counts the negatives that
                       fired, with a Wilson 95% upper bound on the over-trigger
                       rate, and lists the firing prompts so one can be kept as
                       a 'smoke' guard. The bound is withheld, and the run
                       exits 7, unless at least one twin fired in the same run
                       (otherwise clean negatives could mean the harness never
                       sees an invocation). A fire alone does not change the
                       exit code: near-boundary prompts fire now and then.
                       Fixed tier and ceiling (scaled like quick); not
                       combined with --tier, --neighbours, --changed or --case.
                       Standard and thorough skip these cases: a must-not-fire
                       check passes the no-plugin arm by construction
  --scaffold           pass --scaffold to each invocation so cases with a
                       context.scaffold_script get their fixture workspace.
                       Opt-in, never a default: the scripts run as you. Part of
                       the baseline-cache key
  --trust-plugin       pass --trust-plugin to each invocation for a plugin that is
                       not directly under this wrapper's plugins/ (a consumer
                       repo's own plugin). Opt-in, never a default: trusting a
                       plugin runs its code as you, so pass it only for a plugin
                       you trust. Not needed for plugins under plugins/.
                       --neighbours still refuses such a plugin; --scaffold works
  --no-baseline        plugin arm only (--ablation none) at any tier: roughly
                       a third less spend, no without score and no delta. For
                       iterating on a skill or a grader; take the delta from a
                       two-arm run. Boundary cases are not skipped (no
                       two-arm run to skip them from)
  --no-cache           two-arm tiers only: ignore and do not write the baseline
                       cache. Otherwise a finished two-arm run stores each
                       case's without arm under <eval-dir>/results/.baseline-cache,
                       keyed on the case directory, suite mocks and .mcp.json,
                       grants, runs, threshold, model, judge model, --scaffold
                       and the claude version (never on the plugin: that arm loads
                       none). A later run with the same key runs the case with
                       --ablation none and splices the stored arm in, scoring
                       it as a two-arm run would, so a skill edit re-pays only
                       the plugin arm. The without score is then from an
                       earlier run, one sample reused rather than redrawn: the
                       summary lists those cases. Not used with --neighbours,
                       --trigger-boundary or --no-baseline
  --output-dir <dir>   base results directory (default: <eval-dir>/results).
                       Each wrapper run writes <dir>/run-<time>/<NN>-<case>
                       plus <dir>/run-<time>/replies/<NN>-<case>/<case>/<arm>-<run>.md:
                       each run's final reply and tool calls, redacted. Run
                       traces are always kept (the CLI's --keep-temp is
                       always passed)
  --publish-report     publish the report (default: --no-publish)
  --keep-temp          with --neighbours, keep the staged copy; otherwise
                       accepted and ignored
  --skip-unavailable   exit 0 when plugin eval is in early access or down
  --unproven           run only the cases the free check cannot show can fail
                       (discrimination.ts: no # bad-reply header, or the bad
                       reply passes every grader); cases tagged smoke, probe
                       or trigger-boundary are left out. Combines with --changed;
                       not with --case, --neighbours or --trigger-boundary.
                       --dry-run lists each case's state and the command to run
  --dry-run            print the commands and exit; runs no case (a two-arm tier
                       also runs the free claude --version, to look each case
                       up in the baseline cache and show hit or miss). For a two-arm
                       tier it also prints the smallest per-case delta the plan
                       can detect (power.ts), per case and averaged over the planned
                       cases, when an SD is known: from --sd,
                       else pooled from the newest run under <eval-dir>/results;
                       with neither it says so and shows the power.ts command
  --sd <S>             with --dry-run: per-run score standard deviation, 0 to 1,
                       for the detectable-delta line. There is no default
  --pr <n>             after the run, write the results summary into a marked
                       block (<!-- run-evals:start --> ... <!-- run-evals:end -->)
                       of PR <n>'s body with "gh pr edit", replacing the block
                       on a re-run. Off by default. Prints the exact block and
                       asks for confirmation; never edits in --dry-run
  --yes                with --pr: skip the confirmation (the block is still
                       printed first)
  -h, --help           show this help

At the end of a real run the wrapper prints a paste-ready Markdown summary
(per-case with, without and delta, tier, models, cost, the run command, and the
redacted, truncated failing reply of each failed grader).

After each invocation the wrapper checks that the result holds exactly the
planned case; a missing, extra or zero-case result exits 7 and names the case.

Settings (flag, then environment, then <eval-dir>/run-config.json, then the tier's value):
  EVAL_MAX_COST_USD          whole-run ceiling, like --max-cost-usd
  EVAL_JOBS                  like --jobs
  run-config.json            {"jobs": 4, "tiers": {"standard": {"maxCostUsd": 8, "runs": 4}}}
  EVAL_AUTO_APPROVE_MAX_USD  the user's standing go-ahead for runs whose ceiling is within it;
                             --dry-run prints 'approval: pre-approved' or 'not pre-approved'.
                             Set it under "env" in ~/.claude/settings.json, never in a project
                             file or by the agent; the run-evals skill honors only that file.

Exit codes:
  0   every case passed, results trustworthy
  1   below threshold, load failure, no cases, untrusted directory, invalid option
  2   wrapper usage error
  3   bad cases or grants file, or the CLI says a case cannot pass with its grants
  4   unmet requirement (Claude Code < ${formatVersion(MIN_CLAUDE_VERSION)}, git < ${formatVersion(MIN_GIT_VERSION)}, sandbox backend,
      claude missing, or plugin eval unavailable)
  7   partial or untrustworthy run (cost ceiling, SIGINT such as a CI
      deadline's timeout --signal=INT, rejected credential, a run errored,
      paid graders skipped, a planned case missing from its result, or a
      result that could not be read). On SIGINT the case in flight is cut
      short, no later case starts, and the summary lists them as not run
  20  internal error
  130 interrupted
  143 terminated
`;

interface Options {
  readonly plugin: string;
  readonly tier: Tier;
  readonly model: string | undefined;
  readonly judgeModel: string | undefined;
  readonly maxCostUsd: number | undefined;
  readonly jobs: number | undefined;
  readonly evalDir: string | undefined;
  readonly scaffold: boolean;
  readonly reporting: Reporting;
  /** `--keep-temp`: keep the `--neighbours` staged copy. Traces and replies are kept on every run. */
  readonly keepStaged: boolean;
  readonly skipUnavailable: boolean;
  readonly dryRun: boolean;
  /** `--unproven`: run only cases whose free discrimination state is not can-fail (exempt cases left out). */
  readonly unproven: boolean;
  /** `--sd`: the SD the dry run's detectable-delta line uses; undefined when not given. */
  readonly sd: number | undefined;
  readonly only: string | undefined;
  /** `--changed`: the ref, "" for the default; undefined when off. */
  readonly changed: string | undefined;
  readonly changedAllowEmpty: boolean;
  readonly pr: string | undefined;
  readonly yes: boolean;
  /** `--neighbours`: sibling plugins to load beside the plugin under test; undefined when off. */
  readonly neighbours: readonly string[] | undefined;
  /** `--trigger-boundary`: the paired should-not-fire suite, single arm. */
  readonly triggerBoundary: boolean;
  /** `--no-cache`: neither read nor write the baseline cache. */
  readonly noCache: boolean;
  /** `--trust-plugin`: the user trusts a plugin that is not under this wrapper's `plugins/`. */
  readonly trustPlugin: boolean;
}

type Parsed =
  | { readonly kind: "help" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "options"; readonly options: Options };

const VALUE_FLAGS: readonly string[] = [
  "--tier",
  "--max-cost-usd",
  "--jobs",
  "--model",
  "--judge-model",
  "--eval-dir",
  "--output-dir",
  "--case",
  "--pr",
  "--neighbours",
  "--sd",
];
const BOOL_FLAGS: readonly string[] = [
  "--publish-report",
  "--keep-temp",
  "--skip-unavailable",
  "--dry-run",
  "--unproven",
  "--yes",
  "--changed-allow-empty",
  "--trigger-boundary",
  "--no-baseline",
  "--no-cache",
  "--scaffold",
  "--trust-plugin",
];

export { parseCost };

/** Parse argv. `-h`/`--help` anywhere wins before anything else is validated. */
export const parseArgs = (argv: readonly string[]): Parsed => {
  if (argv.includes("-h") || argv.includes("--help")) return { kind: "help" };
  const values = new Map<string, string>();
  const bools = new Set<string>();
  const positionals: string[] = [];
  const bad = ((): string | undefined => {
    for (let i = 0; i < argv.length; i += 1) {
      const a = argv[i] ?? "";
      if (a === "--changed" || a.startsWith("--changed=")) {
        values.set("--changed", a.slice("--changed=".length));
      } else if (VALUE_FLAGS.includes(a)) {
        const v = argv[i + 1];
        if (v === undefined || v.startsWith("--")) return `${a} needs a value`;
        values.set(a, v);
        i += 1;
      } else if (BOOL_FLAGS.includes(a)) {
        bools.add(a);
      } else if (a.startsWith("-")) {
        return `unknown option '${a}'`;
      } else {
        positionals.push(a);
      }
    }
    return undefined;
  })();
  if (bad !== undefined) return { kind: "error", message: bad };
  const tierName = values.get("--tier") ?? DEFAULT_TIER;
  if (!isTierName(tierName)) {
    return {
      kind: "error",
      message: `unknown tier '${tierName}' (expected ${Object.keys(TIERS).join(", ")})`,
    };
  }
  const costText = values.get("--max-cost-usd");
  const maxCostUsd = costText === undefined ? undefined : parseCost(costText);
  if (costText !== undefined && maxCostUsd === undefined) {
    return {
      kind: "error",
      message: `--max-cost-usd must be a positive finite number of US dollars (a plain decimal from ${COST_RANGE_TEXT}), got '${costText}'`,
    };
  }
  const jobsText = values.get("--jobs");
  const jobs = jobsText === undefined ? undefined : Number(jobsText);
  if (jobsText !== undefined && !(/^[1-9]\d*$/.test(jobsText) && Number.isSafeInteger(jobs))) {
    return { kind: "error", message: `--jobs must be a positive integer, got '${jobsText}'` };
  }
  const pr = values.get("--pr");
  if (pr !== undefined && !/^[1-9]\d*$/.test(pr)) {
    return { kind: "error", message: `--pr must be a PR number, got '${pr}'` };
  }
  if (pr !== undefined && bools.has("--dry-run")) {
    return { kind: "error", message: "--pr never runs with --dry-run (a dry run publishes nothing)" };
  }
  const sdText = values.get("--sd");
  const sd = sdText === undefined ? undefined : parseSd(sdText);
  if (sdText !== undefined && sd === undefined) {
    return { kind: "error", message: `--sd must be a number from 0 to 1, got '${sdText}'` };
  }
  if (sdText !== undefined && !bools.has("--dry-run")) {
    return { kind: "error", message: "--sd only applies with --dry-run" };
  }
  if (pr === undefined && bools.has("--yes")) {
    return { kind: "error", message: "--yes only applies with --pr" };
  }
  if (values.has("--changed") && values.has("--case")) {
    return { kind: "error", message: "--changed and --case are two selectors; pass one" };
  }
  if (!values.has("--changed") && bools.has("--changed-allow-empty")) {
    return { kind: "error", message: "--changed-allow-empty only applies with --changed" };
  }
  const neighboursText = values.get("--neighbours");
  const neighbours = neighboursText === undefined ? undefined : parseNeighbours(neighboursText);
  if (neighboursText !== undefined && neighbours === undefined) {
    return {
      kind: "error",
      message: `--neighbours takes comma-separated plugin names (letters, digits, . _ -; no repeats), got '${neighboursText}'`,
    };
  }
  if (bools.has("--trigger-boundary")) {
    const clash = ["--tier", "--neighbours", "--changed", "--case"].find((f) => values.has(f));
    if (clash !== undefined) {
      return { kind: "error", message: `--trigger-boundary fixes its own tier and case set; it is not combined with ${clash}` };
    }
  }
  if (bools.has("--unproven")) {
    const clash = ["--case", "--neighbours"].find((f) => values.has(f)) ?? (bools.has("--trigger-boundary") ? "--trigger-boundary" : undefined);
    if (clash !== undefined) {
      return { kind: "error", message: `--unproven picks cases by their free state; it is not combined with ${clash}` };
    }
  }
  const [plugin, ...extra] = positionals;
  if (plugin === undefined) {
    return { kind: "error", message: "missing <plugin-path>" };
  }
  if (extra.length > 0) {
    return {
      kind: "error",
      message: `unexpected extra argument '${extra[0] ?? ""}'`,
    };
  }
  return {
    kind: "options",
    options: {
      plugin,
      // Trigger-set mode reads the plugin arm only, whatever the tier (see --neighbours in USAGE).
      tier: bools.has("--trigger-boundary")
        ? TRIGGER_BOUNDARY_TIER
        : neighbours === undefined && !bools.has("--no-baseline")
          ? TIERS[tierName]
          : { ...TIERS[tierName], ablation: "none" },
      model: values.get("--model"),
      judgeModel: values.get("--judge-model"),
      maxCostUsd,
      jobs,
      evalDir: values.get("--eval-dir"),
      scaffold: bools.has("--scaffold"),
      reporting: {
        outputDir: values.get("--output-dir"),
        publishReport: bools.has("--publish-report"),
      },
      keepStaged: bools.has("--keep-temp"),
      skipUnavailable: bools.has("--skip-unavailable"),
      dryRun: bools.has("--dry-run"),
      unproven: bools.has("--unproven"),
      sd,
      only: values.get("--case"),
      changed: values.get("--changed"),
      changedAllowEmpty: bools.has("--changed-allow-empty"),
      pr,
      yes: bools.has("--yes"),
      neighbours,
      triggerBoundary: bools.has("--trigger-boundary"),
      noCache: bools.has("--no-cache"),
      trustPlugin: bools.has("--trust-plugin"),
    },
  };
};

/**
 * `--trust-plugin` is passed only for this repo's plugins: a direct child of
 * the `plugins/` directory this wrapper ships in. Anything else must be
 * trusted by hand.
 */
export const isRepoPlugin = (
  target: string,
  pluginsDir: string,
  realpath: (p: string) => string,
): boolean => dirname(realpath(target)) === realpath(pluginsDir);

/** What was run, recorded beside the results. Absolute scores differ between ablation modes. */
export interface RunSummary {
  readonly tier: string;
  readonly ablation: AblationMode;
  readonly scoringNote: string;
  readonly plugin: string;
  /** The cost ceiling for the whole run, and what the results charged against it. */
  readonly ceilingUsd: number;
  /** How the ceiling was derived (cases x per-case, the floor, flat, or the override). */
  readonly ceilingBasis: string;
  /** What was asked for (an alias such as `sonnet`, or a pinned id) and the ids the run used and was scored under. */
  readonly models: {
    readonly requested: { readonly model: string; readonly judgeModel: string };
    readonly resolved: { readonly model: string; readonly judgeModel: string };
  };
  readonly spentUsd: number;
  readonly invocations: readonly InvocationSummary[];
  /** Cases never launched (budget spent, or an earlier invocation stopped the run). */
  readonly unstarted: readonly string[];
  readonly exit: ExitCode;
  /** The resolved `--changed` ref; null when the whole suite was planned. */
  readonly changedSince: string | null;
  /** "subset: N of M cases, --changed since <ref>" when `--changed` narrowed the run; null otherwise. */
  readonly subset: string | null;
  /** The `--neighbours` plugins loaded beside the plugin under test; null when the flag was off. */
  readonly neighbours: readonly string[] | null;
  /** The `--trigger-boundary` fire count, bound and per-prompt rows; null when the flag was off. */
  readonly triggerBoundary: BoundaryReport | null;
}

export interface InvocationSummary {
  readonly caseName: string;
  readonly grants: readonly string[];
  readonly command: readonly string[];
  readonly cliStatus: number | null;
  /** The budget this invocation was given as its `--max-cost-usd`. */
  readonly allottedUsd: number;
  /** What it was charged: the result's costUsd, or the per-case share of the ceiling when that was unreadable. */
  readonly chargedUsd: number;
  readonly exit: ExitCode;
  readonly reasons: readonly string[];
  readonly resultDir: string | undefined;
  /** Where each run's final reply and tool calls went (`<arm>-<run>.md`); unset when no trace was readable. */
  readonly repliesDir?: string | undefined;
  /** The baseline cache (#855): `cached` ran the plugin arm only and spliced in the stored without arm (from `baselineSavedAt`); `stored` was a two-arm run whose without arm is now cached. Unset when the cache was off or the case was neither. */
  readonly baseline?: "cached" | "stored" | undefined;
  readonly baselineSavedAt?: string | undefined;
}

/** One invocation's baseline-cache lookup: its key, the directory entries live in, and the stored arm on a hit. */
interface CacheUse {
  readonly dir: string;
  readonly key: string;
  readonly claudeVersion: string;
  readonly runs: number;
  readonly entry: CacheEntry | undefined;
}

/** Hit: run the plugin arm alone and splice the stored without arm in afterwards. */
const optionsFor = (options: Options, cache: CacheUse | undefined): Options =>
  cache?.entry === undefined ? options : { ...options, tier: { ...options.tier, ablation: "none" } };

/**
 * Look every invocation up in the baseline cache. Off (undefined) unless the tier runs two arms and
 * nothing narrows it to one: `--no-cache`, `--neighbours`, `--trigger-boundary` and `--no-baseline`
 * all end here. The key covers what a no-plugin run depends on (see baseline-cache.ts); the plugin
 * is not in it, so a skill or agent edit keeps the entry.
 */
const planCache = async (
  io: Io,
  options: Options,
  suite: { readonly evalDir: string; readonly cases: readonly { readonly name: { readonly value: string }; readonly dir: string }[] },
  target: string,
  invocations: readonly Invocation[],
): Promise<readonly (CacheUse | undefined)[] | undefined> => {
  if (options.tier.ablation !== "cli-default" || options.noCache || options.neighbours !== undefined || options.triggerBoundary) {
    return undefined;
  }
  const probe = await io.spawn("claude", ["--version"]);
  const claudeVersion = probe.status === 0 ? probe.stdout.trim() : "";
  if (claudeVersion === "") {
    io.err("run-evals: baseline cache off: could not read the claude version, which is part of the key\n");
    return undefined;
  }
  const dir = join(suite.evalDir, "results", CACHE_DIR);
  const sharedHash = `${hashTree(io, join(suite.evalDir, "mocks"))}:${io.readFile(join(target, ".mcp.json")) ?? ""}`;
  return invocations.map((inv) => {
    const c = suite.cases.find((x) => x.name.value === inv.caseName);
    if (c === undefined) return undefined;
    const key = cacheKey({
      caseName: inv.caseName,
      caseHash: hashTree(io, c.dir),
      sharedHash,
      grants: inv.grants,
      runs: options.tier.runs,
      threshold: options.tier.threshold,
      model: options.model ?? DEFAULT_MODEL,
      judgeModel: options.judgeModel ?? DEFAULT_JUDGE_MODEL,
      claudeVersion,
      scaffold: options.scaffold,
    });
    return { dir, key, claudeVersion, runs: options.tier.runs, entry: loadEntry(io, dir, key) };
  });
};

const scoringNote = (a: AblationMode): string =>
  a === "none"
    ? "ablation none: plugin arm only, nothing excluded from scoring; absolute scores differ from two-arm runs"
    : "CLI default arms: graders that cannot discriminate are excluded from the score in a two-arm run; absolute scores differ from ablation none";

const SUMMARY_FILE = "run-evals-summary.json";

/** Dependencies the entry point supplies; tests pass fakes. */
export interface Deps {
  readonly io: Io;
  /** The `plugins/` directory whose children get `--trust-plugin`. */
  readonly pluginsDir: string;
}

const fail = (io: Io, code: ExitCode, message: string): ExitCode => {
  io.err(`run-evals: ${message}\n`);
  return code;
};

const runStamp = (io: Io): string => io.now().toISOString().replace(/[:.]/g, "-");

const invocationSpec = (
  options: Options,
  target: string,
  trust: boolean,
  inv: Invocation,
  outputDir: string,
  budgetUsd: number,
): RunSpec => ({
  target,
  tier: options.tier,
  caseName: inv.caseName,
  grants: inv.grants,
  model: options.model,
  judgeModel: options.judgeModel,
  maxCostUsd: budgetUsd,
  jobs: options.jobs,
  evalDir: options.evalDir,
  trustPlugin: trust,
  scaffold: options.scaffold,
  reporting: { ...options.reporting, outputDir },
});

/** Where invocation `n` of `total` writes: `<runDir>/<NN>-<case>`. */
const invocationDir = (
  runDir: string,
  n: number,
  total: number,
  inv: Invocation,
): string =>
  join(
    runDir,
    `${String(n).padStart(Math.max(2, String(total).length), "0")}-${safeName(inv.caseName)}`,
  );

/** Locate this invocation's result: the (fresh) output directory itself, or one of its children. */
const locateResult = (
  io: Io,
  dir: string,
): { readonly dir: string; readonly text: string } | undefined =>
  candidateResultDirs(dir, io.listDir(dir))
    .toReversed()
    .flatMap((d) => {
      const text = io.readFile(join(d, AGGREGATE_FILE));
      return text === undefined ? [] : [{ dir: d, text }];
    })[0];

/** What a shell or caffeinate prints when the exec itself fails. */
const EXEC_FAILURE = /No such file or directory|Permission denied|command not found/;

/**
 * caffeinate "execs" the utility (man caffeinate, EXAMPLES), and on macOS it
 * does so in place: the utility runs in the pid Node spawned (verified: the
 * child's $$ equals the spawn's pid). So claude's exit status and a signal
 * death ({status: null, signal}) arrive exactly as a bare spawn sees them. The
 * wrapping artifact is caffeinate's own exec failure, 127 (not found) or 126
 * (not executable), with "<cmd>: <reason>" on stderr. claude itself can exit
 * 126/127 too, so the remap also needs that stderr shape and no result file;
 * anything else passes through to the usual exit-status judgement.
 */
export const unwrapExit = (
  r: SpawnResult,
  hasResult: boolean,
  home: string,
): SpawnResult => {
  const line = r.stderr.split("\n").map((l) => l.trim()).find((l) => l !== "") ?? "";
  if ((r.status !== 127 && r.status !== 126) || hasResult || !EXEC_FAILURE.test(line)) return r;
  // The reason lands in run-evals-summary.json: one line, home masked on a path boundary
  // (so /Users/x does not eat /Users/xavier), redacted before the cap so a cut secret is never
  // left half-visible. redact's long-run catch-all can also shorten a path segment; that is
  // the conservative direction for a diagnostic string.
  const detail = redact(maskHome(line, home)).slice(0, 200);
  return { ...r, status: null, error: `caffeinate exit ${String(r.status)}: ${detail}` };
};

const runInvocation = async (
  io: Io,
  options: Options,
  target: string,
  trust: boolean,
  n: number,
  total: number,
  inv: Invocation,
  outputDir: string,
  budgetUsd: number,
  shareUsd: number,
  interrupt: AbortSignal,
  cache: CacheUse | undefined,
): Promise<{
  readonly summary: InvocationSummary;
  readonly stop: boolean;
  /** The located aggregate-result.json text (spliced on a cache hit), for the printed summary only. */
  readonly resultText: string | undefined;
}> => {
  const args = buildCliArgs(
    invocationSpec(optionsFor(options, cache), target, trust, inv, outputDir, budgetUsd),
  );
  const label = `invocation ${String(n)}/${String(total)} (${inv.caseName})`;
  io.err(
    `run-evals: ${label}: grants: ${inv.grants.length === 0 ? "none" : inv.grants.join(" ")}; budget $${String(budgetUsd)}\n`,
  );
  const base = {
    caseName: inv.caseName,
    grants: inv.grants,
    command: ["claude", ...args],
    allottedUsd: budgetUsd,
  };
  // macOS: keep the machine awake for the invocation. caffeinate execs claude
  // in place, so only its own 126/127 exec failure needs unwrapping.
  const [cmd, argv]: readonly [string, readonly string[]] =
    io.platform === "darwin" && io.findOnPath("caffeinate").length > 0
      ? ["caffeinate", ["-i", "--", "claude", ...args]]
      : ["claude", args];
  const raw = await io.spawn(cmd, argv, {
    env: evalChildEnv(io.env),
    onStdout: io.out,
    onStderr: io.err,
    signal: interrupt,
  });
  const located = locateResult(io, outputDir);
  const ran = cmd === "caffeinate" ? unwrapExit(raw, located !== undefined, homedir()) : raw;
  if (ran.error !== undefined) {
    const reason = `could not start claude: ${ran.error}`;
    io.err(`run-evals: ${label}: ${reason}\n`);
    return {
      summary: {
        ...base,
        cliStatus: null,
        chargedUsd: Math.min(shareUsd, budgetUsd),
        exit: EXIT_DEPENDENCY,
        reasons: [reason],
        resultDir: undefined,
      },
      stop: true,
      resultText: undefined,
    };
  }
  // A hit ran the plugin arm alone: put the stored without arm back, rescored as a two-arm run scores it,
  // and let the exit status follow that score (`--ablation none` scored every grader, with-only ones too).
  const spliced =
    cache?.entry !== undefined && located !== undefined ? spliceResult(located.text, cache.entry) : undefined;
  if (spliced?.ok === false) {
    io.err(`run-evals: ${label}: baseline cache: could not splice the stored arm (${spliced.reason}); this result is the plugin arm only\n`);
  }
  const resultText = spliced?.ok === true ? spliced.text : located?.text;
  if (spliced?.ok === true && located !== undefined) {
    try {
      io.writeFile(join(located.dir, AGGREGATE_FILE), spliced.text);
      io.err(`run-evals: ${label}: baseline cache hit: without arm from ${cache?.entry?.savedAt ?? "?"}, not re-run\n`);
    } catch (e: unknown) {
      io.err(`run-evals: ${label}: baseline cache: could not rewrite the result file (${errorText(e)}); the summary still uses the spliced result\n`);
    }
  }
  const status = spliced?.ok === true ? statusAfterSplice(ran.status, spliced.belowThreshold) : ran.status;
  const read = findingsFromText(resultText, outputDir);
  const facts = rawResultFacts(resultText);
  const verdict: Judgement = judgeRun({
    status,
    signal: ran.signal,
    signals: scanOutput(`${ran.stdout}\n${ran.stderr}`),
    findings: read.findings,
    resultProblem: read.problem,
    skipUnavailable: options.skipUnavailable,
  });
  // Our own SIGINT (the CI deadline) cut this case short: the run is partial, not "interrupted by the user".
  const cut = interrupt.aborted && verdict.code === EXIT_INTERRUPTED;
  const code = cut ? EXIT_PARTIAL : verdict.code;
  const mismatch = plannedCaseProblem(inv.caseName, facts.caseNames);
  const unreadableCharge = Math.min(shareUsd, budgetUsd);
  const noCost =
    facts.costUsd === undefined
      ? [`no readable costUsd in the result: charged the $${String(unreadableCharge)} per-case share of the ceiling`]
      : [];
  const reasons = [
    ...(cut ? ["cut short by SIGINT: the case did not finish"] : verdict.reasons),
    ...(mismatch === undefined ? [] : [mismatch]),
    ...noCost,
  ];
  reasons.forEach((r) => {
    io.err(`run-evals: ${label}: ${r}\n`);
  });
  // A finished two-arm run (exit 0, or 1 for below threshold) leaves its without arm for the next run.
  const stored =
    cache !== undefined && cache.entry === undefined && located !== undefined && !cut && mismatch === undefined && (ran.status === 0 || ran.status === 1)
      ? extractEntry(located.text, inv.caseName, cache.key, cache.claudeVersion, cache.runs, io.now())
      : undefined;
  if (cache !== undefined && stored?.ok === true) {
    try {
      saveEntry(io, cache.dir, stored.entry);
      io.err(`run-evals: ${label}: baseline cache: without arm stored (key ${cache.key})\n`);
    } catch (e: unknown) {
      io.err(`run-evals: ${label}: baseline cache: could not store the without arm (${errorText(e)}); continuing\n`);
    }
  } else if (stored?.ok === false) {
    io.err(`run-evals: ${label}: baseline cache: not stored (${stored.reason})\n`);
  }
  const baseline =
    spliced?.ok === true ? ("cached" as const) : stored?.ok === true ? ("stored" as const) : undefined;
  return {
    summary: {
      ...base,
      cliStatus: ran.status, // what the CLI said; on a cache hit `exit` follows the spliced score instead
      chargedUsd: facts.costUsd ?? unreadableCharge,
      exit:
        mismatch === undefined ? code : worstExit(code, EXIT_PARTIAL),
      reasons,
      resultDir: located?.dir,
      ...(baseline === undefined ? {} : { baseline }),
      ...(baseline === "cached" ? { baselineSavedAt: cache?.entry?.savedAt } : {}),
    },
    stop: verdict.stop,
    resultText,
  };
};

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Write an invocation's replies files under `repliesDir`. Nothing here
 * aborts the run: a failed write is one stderr line. Returns `repliesDir` when
 * every replies file was written and there was at least one; undefined otherwise.
 */
const persistReplies = (
  io: Io,
  label: string,
  repliesDir: string,
  resultText: string | undefined,
): string | undefined => {
  // A malformed trace must not cost the summary of a paid run.
  const replies = ((): ReturnType<typeof replyFiles> => {
    try {
      return replyFiles(repliesDir, resultText, io.readFile, io.home);
    } catch (e: unknown) {
      io.err(`run-evals: ${label}: could not read the run traces (${errorText(e)}); no replies written\n`);
      return [];
    }
  })();
  if (replies.length === 0 && runCount(resultText) > 0) {
    io.err(`run-evals: ${label}: no readable trace for any of its ${String(runCount(resultText))} run(s); no replies written\n`);
  }
  const written = replies.reduce<{ readonly n: number; readonly error: string | undefined }>(
    (acc, f) => {
      if (acc.error !== undefined) return acc;
      try {
        io.writeFile(f.path, f.text);
        return { ...acc, n: acc.n + 1 };
      } catch (e: unknown) {
        return { ...acc, error: `${f.path}: ${errorText(e)}` };
      }
    },
    { n: 0, error: undefined },
  );
  if (written.error !== undefined) {
    io.err(`run-evals: ${label}: could not write the replies files (${written.error}); continuing\n`);
  } else if (written.n > 0) {
    io.err(`run-evals: ${label}: ${String(written.n)} run replies in ${repliesDir}\n`);
  }
  return written.error === undefined && written.n > 0 ? repliesDir : undefined;
};

interface Progress {
  readonly done: readonly InvocationSummary[];
  readonly texts: readonly (string | undefined)[];
  readonly spentUsd: number;
  readonly stopped: boolean;
  readonly outOfBudget: boolean;
}

/**
 * Run the wrapper. Returns the process exit code; writes only through `deps.io`.
 * Whatever `run` registers in `cleanups` (the staged copy of `--neighbours`)
 * runs on every way out, a throw included.
 */
export const main = async (argv: readonly string[], deps: Deps): Promise<ExitCode> => {
  const cleanups: (() => void)[] = [];
  try {
    return await run(argv, deps, cleanups);
  } finally {
    cleanups.forEach((c) => {
      c();
    });
  }
};

const run = async (
  argv: readonly string[],
  deps: Deps,
  cleanups: (() => void)[],
): Promise<ExitCode> => {
  const { io } = deps;
  const parsed = parseArgs(argv);
  if (parsed.kind === "help") {
    io.out(USAGE);
    return EXIT_OK;
  }
  if (parsed.kind === "error") {
    return fail(io, EXIT_USAGE, `${parsed.message}\n${USAGE}`);
  }
  const target = resolve(io.cwd, parsed.options.plugin);
  const suite = readSuite(
    target,
    parsed.options.evalDir === undefined ? {} : { flag: parsed.options.evalDir },
  );
  const configPath = join(suite.evalDir, CONFIG_FILE);
  // Only a confirmed missing file falls back to the built-in values; any other read failure must not.
  const config = io.readOptional(configPath);
  if (config.kind === "error") {
    return fail(io, EXIT_CONFIG, `${CONFIG_FILE}: cannot be read (${configPath}): ${config.message}`);
  }
  const resolved = resolveSettings(
    parsed.options,
    io.env ?? {},
    config.kind === "ok" ? config.text : undefined,
  );
  if (!resolved.ok) return fail(io, EXIT_CONFIG, resolved.message);
  const { notes: configNotes, autoApproveUsd, ...configured } = resolved.settings;
  let options = { ...parsed.options, ...configured };
  const grants = readGrantsFile(join(suite.evalDir, "grants.yaml"));
  const changed =
    options.changed === undefined
      ? undefined
      : await selectChanged(io, target, suite, grants, options.changed);
  if (changed !== undefined && !changed.ok) return fail(io, EXIT_USAGE, changed.reason);
  const tag = options.tier.tag;
  // Boundary negatives pass the no-plugin arm by construction, so a two-arm tier leaves them out.
  const skip = options.tier.ablation === "cli-default" ? options.tier.skipTag : undefined;
  const inTier = (n: string): boolean =>
    suite.cases.some(
      (c) =>
        c.name.value === n &&
        (tag === undefined || c.tags.value.includes(tag)) &&
        (skip === undefined || !c.tags.value.includes(skip)),
    );
  const picked = changed === undefined ? undefined : changed.names.filter(inTier);
  if (changed !== undefined && picked !== undefined) {
    if (changed.paths.length === 0) {
      io.out(`run-evals: nothing changed since ${changed.ref} under ${target}; no case to run\n`);
      return EXIT_OK;
    }
    if (changed.unmapped.length > 0) {
      io.err(
        `run-evals: --changed: files that map to no case:\n${changed.unmapped.map((p) => `  ${p}`).join("\n")}\n`,
      );
    }
    if (changed.names.length === 0) {
      // A changed file that selects nothing is a wiring gap until someone says otherwise: never green by default.
      io.err(
        `run-evals: ${String(changed.paths.length)} files changed, none map to a case (since ${changed.ref} under ${target})\n`,
      );
      return options.changedAllowEmpty ? EXIT_OK : EXIT_FAILURE;
    }
    if (changed.unmapped.length > 0 && !options.changedAllowEmpty) {
      // All or nothing: a mapped case beside an unmapped file would run green over the gap.
      io.err(
        `run-evals: ${String(changed.unmapped.length)} of ${String(changed.paths.length)} changed files map to no case (since ${changed.ref} under ${target}); the mapped cases were ${changed.names.join(", ") || "none"}; pass --changed-allow-empty to run them anyway\n`,
      );
      return EXIT_FAILURE;
    }
    if (picked.length === 0) {
      io.out(
        `run-evals: the cases changed since ${changed.ref} (${changed.names.join(", ")}) are not tagged '${tag ?? ""}'; no case to run\n`,
      );
      return EXIT_OK;
    }
    io.err(`run-evals: --changed since ${changed.ref}: ${picked.join(", ")}\n`);
  }
  // Trigger-set mode runs the trigger cases only (those still inside --changed, when given).
  const triggerNames = suite.cases
    .filter((c) => c.tags.value.includes(TRIGGER_TAG))
    .map((c) => c.name.value);
  const boundary = options.triggerBoundary ? boundaryPlan(suite) : undefined;
  if (boundary?.ok === false) return fail(io, EXIT_CONFIG, boundary.reason);
  // Assessed once, before any paid work: the summary reuses these, so editing a case header mid-run cannot change them.
  const assessments = new Map<string, Assessment>(suite.cases.map((c) => [c.name.value, assess(c, loadBadReply(c))]));
  const unprovenNames = suite.cases
    .map((c) => c.name.value)
    .filter((n) => {
      const a = assessments.get(n);
      return a !== undefined && a.state !== "can-fail" && a.exempt === undefined;
    });
  const unprovenPick = options.unproven
    ? unprovenNames.filter((n) => inTier(n) && (picked === undefined || picked.includes(n)))
    : undefined;
  if (unprovenPick?.length === 0) {
    io.out("run-evals: every case in scope is shown able to fail (or labelled smoke, probe or trigger-boundary) by the free check; no --unproven case to run\n");
    return EXIT_OK;
  }
  const pickedNames =
    boundary?.ok === true
      ? boundary.names
      : options.neighbours === undefined
        ? (unprovenPick ?? picked)
        : (picked ?? triggerNames).filter((n) => triggerNames.includes(n));
  if (options.neighbours !== undefined) {
    const bad = checkNeighbours(io, deps.pluginsDir, target, options.neighbours);
    if (bad !== undefined) return fail(io, EXIT_USAGE, bad);
    if (triggerNames.length === 0) {
      return fail(io, EXIT_CONFIG, `--neighbours: no case tagged '${TRIGGER_TAG}' to run under ${suite.evalDir}`);
    }
    if (pickedNames?.length === 0) {
      // --changed alone exits 0 when nothing it selected applies; so does --changed with --neighbours.
      io.out(`run-evals: no trigger case among the changed cases (${(picked ?? []).join(", ")}); no case to run\n`);
      return EXIT_OK;
    }
  }
  const plan = planGroups(
    suite,
    grants,
    tag,
    options.only,
    pickedNames,
    boundary !== undefined
      ? "--trigger-boundary"
      : options.unproven && changed === undefined
        ? "--unproven"
        : changed === undefined
        ? "trigger"
        : options.neighbours === undefined
          ? "--changed"
          : "--changed trigger",
    skip,
  );
  if (!plan.ok) return fail(io, EXIT_CONFIG, plan.reason);

  const repoPlugin = isRepoPlugin(target, deps.pluginsDir, io.realpath);
  // --trust-plugin is the user's own opt-in for a plugin outside plugins/; staging stays repo-only.
  // --scaffold is the user's own opt-in too, so it works for any plugin path (#1105).
  const trust = repoPlugin || options.trustPlugin;
  const stageInput =
    options.neighbours === undefined
      ? undefined
      : {
          target,
          pluginsDir: deps.pluginsDir,
          evalDir: suite.evalDir,
          neighbours: options.neighbours,
          cases: suite.cases.filter((c) => plan.groups.some((g) => g.cases.includes(c.name.value))),
        };
  if (stageInput !== undefined) {
    if (!repoPlugin) {
      // The staged copy lives in a temp dir, so the CLI would ask for trust. Skipping that is safe only
      // when the copy is built entirely from plugins/ content, so a plugin outside plugins/ is refused.
      return fail(io, EXIT_USAGE, `--neighbours: ${target} is not directly under ${deps.pluginsDir}; only this repo's plugins can be staged and trusted`);
    }
    // What staging would refuse is reported here, before --dry-run returns, not only on a real run.
    const unstageable = checkStageable(io, stageInput);
    if (unstageable !== undefined) return fail(io, EXIT_CONFIG, unstageable);
  }
  const base =
    options.reporting.outputDir === undefined
      ? join(suite.evalDir, "results")
      : resolve(io.cwd, options.reporting.outputDir);
  const runDir = join(base, `run-${runStamp(io)}`);
  const invocations = planInvocations(plan.groups);
  const total = invocations.length;
  const ceiling = ceilingFor(options.tier, total, options.maxCostUsd);
  const ceilingUsd = ceiling.usd;
  const shareUsd = round4(ceilingUsd / total);
  // An alias becomes its id here, once, so the CLI, the cache key, the summary and the baseline all carry the
  // id that scored the run. --dry-run skips the probe (a paid call) and shows the alias, so its cache lookup
  // below is for the alias and will not hit an entry stored under an id.
  const requestedModels = {
    model: options.model ?? DEFAULT_MODEL,
    judgeModel: options.judgeModel ?? DEFAULT_JUDGE_MODEL,
  };
  if (!options.dryRun) {
    const ids = await resolveModelIds(io, [requestedModels.model, requestedModels.judgeModel]);
    if (!ids.ok) return fail(io, EXIT_DEPENDENCY, ids.message);
    options = {
      ...options,
      model: ids.ids.get(requestedModels.model),
      judgeModel: ids.ids.get(requestedModels.judgeModel),
    };
  }
  // Free (one `claude --version`, file reads): also done under --dry-run so the plan shows what would be reused.
  const cacheUses = await planCache(io, options, suite, target, invocations);

  if (options.dryRun) {
    invocations.forEach((inv, i) => {
      const cache = cacheUses?.[i];
      const spec = invocationSpec(
        optionsFor(options, cache),
        target,
        trust,
        inv,
        invocationDir(runDir, i + 1, total, inv),
        ceilingUsd,
      );
      io.out(
        `invocation ${String(i + 1)}/${String(total)}: claude ${buildCliArgs(spec)
          .map(shellWord)
          .join(" ")}\n`,
      );
      if (cache !== undefined) {
        io.out(
          cache.entry === undefined
            ? `  baseline cache: miss (key ${cache.key}); both arms run and the without arm is stored\n`
            : `  baseline cache: hit (key ${cache.key}, stored ${cache.entry.savedAt}); plugin arm only, the stored without arm is spliced in\n`,
        );
      }
    });
    for (const note of configNotes) io.out(`config: ${note}\n`);
    for (const m of new Set([requestedModels.model, requestedModels.judgeModel])) {
      if (isAlias(m)) io.out(`model: \`${m}\` is an alias, resolved to a model id when the run starts (one probe, about $0.03); baseline cache lookups above are for the alias, not that id\n`);
    }
    io.out(
      `ceiling: $${String(ceilingUsd)} for the whole run (${ceiling.basis}); a result with no costUsd is charged $${String(shareUsd)} (ceiling / ${String(total)} cases)\n`,
    );
    if (autoApproveUsd !== undefined) {
      io.out(
        ceilingUsd <= autoApproveUsd
          ? `approval: pre-approved, ceiling $${String(ceilingUsd)} is within EVAL_AUTO_APPROVE_MAX_USD=$${String(autoApproveUsd)}\n`
          : `approval: not pre-approved, ceiling $${String(ceilingUsd)} exceeds EVAL_AUTO_APPROVE_MAX_USD=$${String(autoApproveUsd)}; ask the user for the go-ahead\n`,
      );
    }
    io.out(
      `note: each invocation shows the full ceiling; a real run gives later invocations only the budget left after earlier results\n`,
    );
    // Free: can each planned case fail? (discrimination.ts; only the paid no-plugin baseline settles it)
    for (const c of suite.cases.filter((x) => plan.groups.some((g) => g.cases.includes(x.name.value)))) {
      const a = assess(c, loadBadReply(c));
      io.out(`discrimination: ${c.name.value}: ${a.state}${a.exempt === undefined ? "" : ` (${a.exempt})`}: ${a.reason}\n`);
    }
    const planned = new Set(plan.groups.flatMap((g) => g.cases));
    const plannedUnproven = unprovenNames.filter((n) => planned.has(n));
    if (!options.unproven && plannedUnproven.length > 0) {
      io.out(`to pay only for the unproven cases: re-run with --unproven (${String(plannedUnproven.length)} of ${String(planned.size)} planned cases)\n`);
    }
    // Only a two-arm tier measures a delta; quick, --neighbours and --trigger-boundary run the plugin arm alone.
    if (options.tier.ablation === "cli-default") {
      const known =
        options.sd === undefined
          ? newestRunSd(io, join(suite.evalDir, "results"))
          : { sd: options.sd, source: "--sd" };
      io.out(detectableLine(options.tier.runs, known, total));
    }
    if (boundary !== undefined) {
      io.out(
        `note: --trigger-boundary: one run per prompt, plugin arm only, --threshold 0; the bound is reported only if a should-fire twin fires in the same run\n`,
      );
    }
    if (options.neighbours !== undefined) {
      io.out(
        `note: --neighbours ${options.neighbours.join(",")}: a real run runs these cases against a temp copy of the plugin (shown above as the plugin path), with ${options.neighbours.join(", ")} under neighbours/ and a plugins: list added to the copy of each case\n`,
      );
    }
    return EXIT_OK;
  }

  io.err(
    `${configNotes.map((n) => `run-evals: config: ${n}\n`).join("")}run-evals: cost ceiling $${String(ceilingUsd)} for ${String(total)} case(s) (${ceiling.basis})\n`,
  );
  const findings = await runPreflight(io, needsBash(plan.groups));
  findings.forEach((f) => {
    io.err(`run-evals: preflight ${f.level}: ${f.message}\n`);
  });
  const blocking = findings.filter((f) => f.level === "error");
  if (blocking.length > 0) {
    return blocking.reduce<ExitCode>((c, f) => worstExit(c, f.code), EXIT_OK);
  }

  const staged = stageInput === undefined ? undefined : stageNeighbours(io, stageInput);
  if (staged?.ok === false) return fail(io, EXIT_CONFIG, staged.reason);
  if (staged !== undefined) {
    // From here the staged copy is removed on every way out: return, throw, or SIGINT/SIGTERM.
    cleanups.push(
      io.onInterrupt(() => {
        io.remove(staged.tempDir);
      }),
      () => {
        if (options.keepStaged) io.err(`run-evals: kept the staged copy at ${staged.root}\n`);
        else io.remove(staged.tempDir);
      },
    );
    io.err(`run-evals: --neighbours ${(options.neighbours ?? []).join(",")}: running against the staged copy ${staged.root}\n`);
  }
  const runTarget = staged?.root ?? target;
  // SIGINT (the CI deadline's `timeout --signal=INT`): stop launching, cut the case in flight, and
  // fall through to the same partial summary a cost ceiling produces. SIGTERM still ends the run.
  const interrupt = new AbortController();
  const offSigint = io.onSigint(() => {
    io.err("run-evals: SIGINT: stopping; the case in flight is cut short, the rest are not started\n");
    interrupt.abort();
  });
  cleanups.push(offSigint);
  const progress = await invocations.reduce<Promise<Progress>>(
    async (accP, inv, i) => {
      const acc = await accP;
      if (acc.stopped || acc.outOfBudget || interrupt.signal.aborted) return acc;
      const remaining = floor4(ceilingUsd - acc.spentUsd);
      if (remaining <= 0) return { ...acc, outOfBudget: true };
      const outDir = invocationDir(runDir, i + 1, total, inv);
      const r = await runInvocation(
        io,
        options,
        runTarget,
        trust,
        i + 1,
        total,
        inv,
        outDir,
        remaining,
        shareUsd,
        interrupt.signal,
        cacheUses?.[i],
      );
      return {
        done: [...acc.done, r.summary],
        texts: [...acc.texts, r.resultText],
        spentUsd: round4(acc.spentUsd + r.summary.chargedUsd),
        stopped: r.stop,
        outOfBudget: false,
      };
    },
    Promise.resolve({ done: [], texts: [], spentUsd: 0, stopped: false, outOfBudget: false }),
  );
  // From here a SIGINT takes its default action again (nothing left to wind down).
  const interrupted = interrupt.signal.aborted;
  offSigint();
  // After the whole loop, so the summary below still reads each trace for its failing reply.
  const done = progress.done.map((d, i) => {
    const repliesDir = persistReplies(
      io,
      `invocation ${String(i + 1)}/${String(total)} (${d.caseName})`,
      join(runDir, "replies", basename(invocationDir(runDir, i + 1, total, d))),
      progress.texts[i],
    );
    return repliesDir === undefined ? d : { ...d, repliesDir };
  });
  const unstarted = invocations
    .slice(progress.done.length)
    .map((inv) => inv.caseName);
  if (interrupted) {
    io.err(`run-evals: interrupted (SIGINT); not run: ${unstarted.join(", ") || "none"}\n`);
  }
  if (progress.outOfBudget) {
    io.err(
      `run-evals: cost ceiling $${String(ceilingUsd)} spent ($${String(progress.spentUsd)}); not run: ${unstarted.join(", ")}\n`,
    );
  }
  const results = done.map((d, i) => ({ caseName: d.caseName, text: progress.texts[i] }));
  const boundaryResult = boundary === undefined ? undefined : boundaryReport(suite, results);
  if (boundaryResult?.withheld !== undefined) {
    io.err(`run-evals: --trigger-boundary: over-trigger bound withheld: ${boundaryResult.withheld}\n`);
  }
  // The last case can overspend without any later case to notice, so check the total too.
  const exit = progress.done.reduce<ExitCode>(
    (c, g) => worstExit(c, g.exit),
    interrupted || progress.outOfBudget || progress.spentUsd > ceilingUsd || boundaryResult?.withheld !== undefined
      ? EXIT_PARTIAL
      : EXIT_OK,
  );
  // N is what finished, M what the same command would plan without --changed: the tier's cases.
  const subsetOf = changed?.ok === true ? `--changed since ${changed.ref}` : options.unproven ? "--unproven" : undefined;
  const subset =
    subsetOf === undefined
      ? null
      : `subset: ${String(progress.done.length)} of ${String(suite.cases.filter((c) => inTier(c.name.value)).length)} ${options.tier.name} cases, ${subsetOf}`;
  const summary: RunSummary = {
    tier: options.tier.name,
    ablation: options.tier.ablation,
    scoringNote: scoringNote(options.tier.ablation),
    plugin: basename(target),
    ceilingUsd,
    ceilingBasis: ceiling.basis,
    models: { requested: requestedModels, resolved: { model: options.model ?? DEFAULT_MODEL, judgeModel: options.judgeModel ?? DEFAULT_JUDGE_MODEL } },
    spentUsd: progress.spentUsd,
    invocations: done,
    unstarted,
    exit,
    changedSince: changed?.ok === true ? changed.ref : null,
    subset,
    neighbours: options.neighbours ?? null,
    triggerBoundary: boundaryResult ?? null,
  };
  io.writeFile(
    join(runDir, SUMMARY_FILE),
    `${JSON.stringify(summary, null, 2)}\n`,
  );
  io.err(
    `run-evals: tier ${options.tier.name}, ablation ${options.tier.ablation}: exit ${String(exit)}\n`,
  );
  const markdown = renderSummary({
    plugin: basename(target),
    tier: options.tier.name,
    model: options.model ?? DEFAULT_MODEL,
    judgeModel: options.judgeModel ?? DEFAULT_JUDGE_MODEL,
    requestedModel: requestedModels.model,
    requestedJudgeModel: requestedModels.judgeModel,
    spentUsd: progress.spentUsd,
    ceilingUsd,
    exit,
    command: `node plugins/eval-authoring/scripts/ts/run-evals/run-evals.ts ${argv.map(shellWord).join(" ")}`,
    unstarted,
    subset,
    neighbours: options.neighbours,
    boundary: boundaryResult,
    baselineCached: done.flatMap((d) =>
      d.baseline === "cached" && d.baselineSavedAt !== undefined ? [{ caseName: d.caseName, savedAt: d.baselineSavedAt }] : [],
    ),
    trigger: triggerRows(suite, routablesOf(io, target), manifestOf(target).name, results),
    cases: done.map((d, i) => ({
      caseName: d.caseName,
      exit: d.exit,
      row: caseRow(d.caseName, progress.texts[i], io.readFile, firesGraderNames(suite, d.caseName)),
      tags: suite.cases.find((c) => c.name.value === d.caseName)?.tags.value,
      pre: assessments.get(d.caseName),
    })),
  });
  if (options.pr === undefined) {
    io.out(`\n${markdown}\n`);
    return exit;
  }
  const block = renderBlock(markdown);
  io.out(`\n${block}\n`);
  const published = await publishToPr(io, options.pr, block, options.yes, subset !== null);
  return published === undefined ? exit : worstExit(exit, published);
};

const shellWord = (a: string): string =>
  /^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`;

/** The text between the run-evals markers of a PR body; undefined when there is no block. */
const priorBlock = (body: string): string | undefined => {
  const start = body.indexOf(BLOCK_START);
  const end = body.indexOf(BLOCK_END, start);
  return start >= 0 && end >= 0 ? body.slice(start, end) : undefined;
};

/**
 * The publish step of --pr: show the block, get a yes (or --yes), then edit
 * the PR body. Returns an exit code only when something went wrong.
 */
const publishToPr = async (
  io: Io,
  pr: string,
  block: string,
  yes: boolean,
  subset: boolean,
): Promise<ExitCode | undefined> => {
  const view = await io.spawn("gh", ["pr", "view", pr, "--json", "body", "-q", ".body"]);
  const prior = view.status === 0 ? priorBlock(view.stdout) : undefined;
  if (subset && prior !== undefined && !prior.includes("\nsubset: ")) {
    io.err(
      `run-evals: warning: PR #${pr}'s run-evals block holds a full run; this --changed subset replaces it\n`,
    );
  }
  if (view.error !== undefined || view.status !== 0) {
    io.err(`run-evals: could not read PR #${pr} (gh pr view failed); body not edited\n`);
    return EXIT_DEPENDENCY;
  }
  if (!yes && !(await io.confirm(`Write the block above into the body of PR #${pr}? [y/N] `))) {
    io.err(`run-evals: PR #${pr} not edited\n`);
    return undefined;
  }
  const edit = await io.spawn("gh", [
    "pr",
    "edit",
    pr,
    "--body",
    withBlock(view.stdout.replace(/\n$/, ""), block),
  ]);
  if (edit.error !== undefined || edit.status !== 0) {
    io.err(`run-evals: gh pr edit failed for PR #${pr}; body not edited\n`);
    return EXIT_DEPENDENCY;
  }
  io.err(`run-evals: PR #${pr} body updated\n`);
  return undefined;
};

/** Entry point: the only code that touches `process`. */
const entry = async (): Promise<void> => {
  const code = await main(process.argv.slice(2), {
    io: nodeIo(process.env),
    pluginsDir: resolve(import.meta.dirname, "../../../.."),
  }).catch((e: unknown): ExitCode => {
    process.stderr.write(
      `run-evals: internal error: ${e instanceof Error ? e.message : String(e)}\n`,
    );
    return EXIT_INTERNAL;
  });
  process.exitCode = code;
};

if (import.meta.main) void entry();
