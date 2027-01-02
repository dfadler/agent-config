/**
 * The bookkeeping half of a hill climb: score, keep or undo, log, stop.
 * Claude makes the changes; this script decides what happens to them, so a round
 * cannot be kept on a hunch or left out of the log.
 *
 * State lives in the repo's git directory, so it is never committed and an undo
 * cannot touch it. A kept round is one commit. An undone round is saved as a patch.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join, posix } from "node:path";
import { parseArgs } from "node:util";

const USAGE = `Usage:
  climb.ts start --score CMD --goal up|down --scope PATH [--scope PATH ...]
                 [--check CMD] [--holdout CMD] [--repeats N] [--min-gain X]
                 [--max-rounds N] [--flat-limit N] [--timeout SECONDS]
  climb.ts round --note "what changed"
  climb.ts status
  climb.ts finish

CMD runs at the repo root; the last line it prints must be the score, a bare number.
  --scope       the only files a round may change (keep the scorer out of it)
  --check       must exit 0 for a change to be kept, e.g. the tests
  --holdout     a second score, run only at start and finish
  --repeats     score N times and take the median (default 3; 1 if it never varies)
  --min-gain    a gain must be more than this (default: the spread of the first scores)
  --max-rounds  default 20
  --flat-limit  stop after N rounds in a row with no gain (default 5)
  --timeout     per command run, default 600
`;

export class ClimbError extends Error {
  readonly code: number;
  constructor(message: string, code = 1) {
    super(message);
    this.code = code;
  }
}
const usageError = (message: string) =>
  new ClimbError(`${message}\n\n${USAGE}`, 2);

interface Measured {
  median: number;
  spread: number;
}
interface Round {
  note: string;
  score: number | null;
  verdict: "kept" | "undone" | "failed";
  reason: string;
}
interface Climb {
  score: string;
  goal: "up" | "down";
  scope: string[];
  check: string | null;
  holdout: string | null;
  repeats: number;
  minGain: number;
  maxRounds: number;
  flatLimit: number;
  timeout: number;
  startedAt: string;
  branch: string;
  head: string;
  baseline: number;
  best: number;
  holdoutStart: Measured | null;
  rounds: Round[];
}

// --- pure decisions ---

/** The last non-empty line must be a bare number: "42 files" is a mistake, not 42. */
export const parseScore = (stdout: string): number | null => {
  const last = stdout.trim().split("\n").at(-1)?.trim() ?? "";
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(last)
    ? Number(last)
    : null;
};

export const measured = (scores: readonly number[]): Measured => {
  const s = [...scores].sort((a, b) => a - b);
  const mid = (s.length - 1) / 2;
  const at = (i: number) => s[i] ?? NaN;
  return {
    median: (at(Math.floor(mid)) + at(Math.ceil(mid))) / 2,
    spread: at(s.length - 1) - at(0),
  };
};

export const gain = (goal: "up" | "down", from: number, to: number): number =>
  goal === "up" ? to - from : from - to;

export const inScope = (scope: readonly string[], file: string): boolean =>
  scope.some((s) => file === s || file.startsWith(`${s}/`));

export const stopReason = (
  c: Pick<Climb, "rounds" | "maxRounds" | "flatLimit">,
): string | null => {
  if (c.rounds.length >= c.maxRounds)
    return `reached ${String(c.maxRounds)} rounds`;
  const flat = c.rounds.length - 1 - c.rounds.findLastIndex((r) => r.verdict === "kept");
  return flat >= c.flatLimit
    ? `no gain in the last ${String(flat)} rounds`
    : null;
};

// --- commands and files ---

const git = (cwd: string, ...args: string[]): string => {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    // A scope named "a[b]" means that file, not a pattern.
    env: { ...process.env, GIT_LITERAL_PATHSPECS: "1" },
  });
  if (r.status !== 0)
    throw new ClimbError(`git ${args[0] ?? ""} failed: ${r.stderr.trim()}`);
  return r.stdout;
};

const shell = (root: string, command: string, timeout: number) => {
  const r = spawnSync(command, {
    cwd: root,
    shell: true,
    encoding: "utf8",
    timeout: timeout * 1000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const why = r.error
    ? r.error.message
    : `exit ${String(r.status ?? r.signal)}: ${(r.stderr || r.stdout).trim().slice(-500)}`;
  return { ok: !r.error && r.status === 0, stdout: r.stdout, why };
};

/** Returns the reason as a string when the command gives no usable score. */
const measure = (
  root: string,
  command: string,
  repeats: number,
  timeout: number,
): Measured | string => {
  const scores: number[] = [];
  for (let i = 0; i < repeats; i++) {
    const r = shell(root, command, timeout);
    if (!r.ok) return `score command failed (${r.why})`;
    const score = parseScore(r.stdout);
    if (score === null)
      return `the last line of the score command was not a number: "${r.stdout.trim().split("\n").at(-1) ?? ""}"`;
    scores.push(score);
  }
  return measured(scores);
};

const changedFiles = (root: string): string[] =>
  git(root, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all")
    .split("\0")
    .filter((e) => e !== "")
    .map((e) => e.slice(3));

const stateDir = (root: string): string =>
  git(root, "rev-parse", "--path-format=absolute", "--git-path", "hill-climb").trim();

const save = (root: string, c: Climb): void => {
  const file = join(stateDir(root), "state.json");
  writeFileSync(`${file}.tmp`, JSON.stringify(c, null, 2));
  renameSync(`${file}.tmp`, file);
};

/** Only this script writes the file, so check that it is ours, not every field. */
const isClimb = (x: unknown): x is Climb =>
  typeof x === "object" &&
  x !== null &&
  "rounds" in x &&
  Array.isArray(x.rounds) &&
  "best" in x &&
  "head" in x;

const load = (root: string): Climb => {
  const file = join(stateDir(root), "state.json");
  if (!existsSync(file))
    throw new ClimbError("no climb in progress; run `climb.ts start` first");
  const c: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isClimb(c)) throw new ClimbError(`${file} is not a climb's state`);
  return c;
};

const branchOf = (root: string) => git(root, "branch", "--show-current").trim();
const headOf = (root: string) => git(root, "rev-parse", "HEAD").trim();

const assertSameHead = (root: string, c: Climb): void => {
  if (branchOf(root) !== c.branch || headOf(root) !== c.head)
    throw new ClimbError(
      `the climb is at ${c.head.slice(0, 9)} on ${c.branch}, but the repo is not; go back to it first`,
    );
};

// --- commands ---

const number = (
  name: string,
  raw: string | undefined,
  fallback: number,
  integer = true,
): number => {
  if (raw === undefined) return fallback;
  const n = parseScore(raw);
  if (n === null || (integer ? !Number.isInteger(n) || n < 1 : n < 0))
    throw usageError(`--${name} must be a ${integer ? "whole number above 0" : "number, 0 or more"}`);
  return n;
};

const scopePath = (raw: string): string => {
  const p = posix.normalize(raw).replace(/\/$/, "");
  if (p === "." || p.startsWith("..") || posix.isAbsolute(p))
    throw usageError(
      `--scope ${raw}: name files or folders inside the repo, not the whole repo; the scorer must stay out of reach`,
    );
  return p;
};

const start = (root: string, args: string[]): string => {
  const { values: v } = parseArgs({
    args,
    options: {
      score: { type: "string" },
      goal: { type: "string" },
      scope: { type: "string", multiple: true },
      check: { type: "string" },
      holdout: { type: "string" },
      repeats: { type: "string" },
      "min-gain": { type: "string" },
      "max-rounds": { type: "string" },
      "flat-limit": { type: "string" },
      timeout: { type: "string" },
    },
  });
  if (!v.score || !v.scope) throw usageError("start needs --score and --scope");
  if (v.goal !== "up" && v.goal !== "down")
    throw usageError("--goal must be up or down");
  const scope = v.scope.map(scopePath);
  const repeats = number("repeats", v.repeats, 3);
  const minGain = number("min-gain", v["min-gain"], 0, false);
  const maxRounds = number("max-rounds", v["max-rounds"], 20);
  const flatLimit = number("flat-limit", v["flat-limit"], 5);
  const timeout = number("timeout", v.timeout, 600);

  if (existsSync(join(stateDir(root), "state.json")))
    throw new ClimbError("a climb is already in progress; `finish` it first");
  const branch = branchOf(root);
  if (branch === "" || branch === "main" || branch === "master")
    throw new ClimbError(
      "kept rounds are commits, so start from a branch of its own, not main or a detached HEAD",
    );
  const dirty = changedFiles(root);
  if (dirty.length > 0)
    throw new ClimbError(
      `commit or stash these first, because an undo could lose them:\n  ${dirty.join("\n  ")}`,
    );
  for (const s of scope)
    if (git(root, "ls-files", "--", s) === "")
      throw new ClimbError(`--scope ${s}: git tracks nothing there`);

  if (v.check) {
    const r = shell(root, v.check, timeout);
    if (!r.ok) throw new ClimbError(`--check fails before any change (${r.why})`);
  }
  const base = measure(root, v.score, repeats, timeout);
  if (typeof base === "string") throw new ClimbError(base);
  const held = v.holdout ? measure(root, v.holdout, repeats, timeout) : null;
  if (typeof held === "string") throw new ClimbError(`held-back score: ${held}`);
  const litter = changedFiles(root);
  if (litter.length > 0)
    throw new ClimbError(
      `the commands changed files in the repo; make them write elsewhere, or git-ignore these:\n  ${litter.join("\n  ")}`,
    );

  const c: Climb = {
    score: v.score,
    goal: v.goal,
    scope,
    check: v.check ?? null,
    holdout: v.holdout ?? null,
    repeats,
    minGain: Math.max(minGain, base.spread),
    maxRounds,
    flatLimit,
    timeout,
    startedAt: new Date().toISOString(),
    branch,
    head: headOf(root),
    baseline: base.median,
    best: base.median,
    holdoutStart: held,
    rounds: [],
  };
  mkdirSync(stateDir(root), { recursive: true });
  save(root, c);
  return [
    `Baseline ${String(base.median)} (spread ${String(base.spread)} over ${String(repeats)} runs). Goal: ${c.goal}.`,
    `A change is kept when it gains more than ${String(c.minGain)}.`,
    // Not shown, so that it cannot steer the rounds.
    ...(held ? ["Held-back score recorded; `finish` shows it."] : []),
  ].join("\n");
};

const judge = (root: string, c: Climb): Omit<Round, "note"> => {
  if (c.check !== null) {
    const r = shell(root, c.check, c.timeout);
    if (!r.ok)
      return { score: null, verdict: "failed", reason: `check failed (${r.why})` };
  }
  const m = measure(root, c.score, c.repeats, c.timeout);
  if (typeof m === "string")
    return { score: null, verdict: "failed", reason: m };
  const g = gain(c.goal, c.best, m.median);
  return g > c.minGain
    ? { score: m.median, verdict: "kept", reason: `${String(c.best)} to ${String(m.median)}` }
    : {
        score: m.median,
        verdict: "undone",
        reason: `best is ${String(c.best)}, needs a gain over ${String(c.minGain)}`,
      };
};

const round = (root: string, args: string[]): string => {
  const { values } = parseArgs({ args, options: { note: { type: "string" } } });
  const note = values.note?.trim().replace(/\s+/g, " ");
  if (!note) throw usageError("round needs --note");
  const c = load(root);
  const stop = stopReason(c);
  if (stop !== null) throw new ClimbError(`the climb is over: ${stop}; run \`finish\``);
  assertSameHead(root, c);
  const files = changedFiles(root);
  if (files.length === 0) throw new ClimbError("nothing changed, so there is nothing to score");
  const outside = files.filter((f) => !inScope(c.scope, f));
  if (outside.length > 0)
    throw new ClimbError(
      `not scored: these are outside the scope, so put them back first:\n  ${outside.join("\n  ")}`,
    );

  const n = c.rounds.length + 1;
  git(root, "add", "-A", "--", ...c.scope);
  const patch = join(stateDir(root), `round-${String(n)}.patch`);
  writeFileSync(patch, git(root, "diff", "--cached", "--binary", "HEAD"));

  const result = judge(root, c);
  if (result.verdict === "kept") {
    git(root, "commit", "-q", "-m", `hill-climb round ${String(n)}: ${note}`, "-m", `Score: ${result.reason}`);
    c.best = result.score ?? c.best;
    c.head = headOf(root);
  } else {
    git(root, "restore", "--source=HEAD", "--staged", "--worktree", "--", ...c.scope);
  }
  c.rounds.push({ note, ...result });
  save(root, c);

  const over = stopReason(c);
  return [
    `Round ${String(n)} ${result.verdict}: ${result.score === null ? "" : `scored ${String(result.score)}; `}${result.reason}`,
    ...(result.verdict === "kept" ? [] : [`The change is saved in ${patch}`]),
    over === null
      ? `Best ${String(c.best)}. ${String(c.maxRounds - n)} rounds left.`
      : `Stop: ${over}. Run \`finish\`.`,
  ].join("\n");
};

const table = (c: Climb): string => {
  const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  return [
    "| Round | Change | Score | Result |",
    "|---|---|---|---|",
    `| 0 | baseline | ${String(c.baseline)} | |`,
    ...c.rounds.map(
      (r, i) =>
        `| ${String(i + 1)} | ${cell(r.note)} | ${r.score === null ? "none" : String(r.score)} | ${r.verdict === "failed" ? cell(`failed: ${r.reason}`) : r.verdict} |`,
    ),
  ].join("\n");
};

const summary = (c: Climb): string => {
  const kept = c.rounds.filter((r) => r.verdict === "kept").length;
  return `Score ${String(c.baseline)} to ${String(c.best)} (goal: ${c.goal}). ${String(kept)} of ${String(c.rounds.length)} rounds kept.`;
};

const heldBack = (root: string, c: Climb): string => {
  // The files are as they were, so a second held-back run would only cost time.
  if (!c.rounds.some((r) => r.verdict === "kept")) return "No change was kept, so nothing moved.";
  if (c.holdout === null || c.holdoutStart === null)
    return "No held-back score was set, so nothing here shows the gain holds beyond the score it was tuned on.";
  const end = measure(root, c.holdout, c.repeats, c.timeout);
  if (typeof end === "string") throw new ClimbError(`held-back score: ${end}`);
  const from = c.holdoutStart;
  const g = gain(c.goal, from.median, end.median);
  const noise = Math.max(from.spread, end.spread);
  const moved = `Held-back score ${String(from.median)} to ${String(end.median)}`;
  if (g > noise) return `${moved}: it improved too. Quote this one.`;
  return g < -noise
    ? `${moved}: it got WORSE. The climb fitted the practice score; do not ship it as a gain.`
    : `${moved}: no real change. The climb may only have fitted the practice score.`;
};

const finish = (root: string): string => {
  const c = load(root);
  assertSameHead(root, c);
  if (changedFiles(root).length > 0)
    throw new ClimbError("there is an unscored change; run `round` or put it back first");
  const report = [
    summary(c),
    heldBack(root, c),
    "",
    table(c),
  ].join("\n");
  const dir = stateDir(root);
  const done = `${dir}-${c.startedAt.replace(/[:.]/g, "-")}`;
  writeFileSync(join(dir, "report.md"), `${report}\n`);
  renameSync(dir, done);
  return `${report}\n\nLog and undone patches: ${done}`;
};

export const climb = (argv: readonly string[], cwd: string): string => {
  const [command, ...args] = argv;
  if (command === "-h" || command === "--help") return USAGE;
  const root = () => git(cwd, "rev-parse", "--show-toplevel").trim();
  try {
    switch (command) {
      case "start":
        return start(root(), args);
      case "round":
        return round(root(), args);
      case "status": {
        const c = load(root());
        return `${summary(c)}\n\n${table(c)}`;
      }
      case "finish":
        return finish(root());
      case undefined:
      default:
        throw usageError(`unknown command "${command ?? ""}"`);
    }
  } catch (e) {
    // parseArgs reports an unknown or valueless flag as a TypeError.
    if (e instanceof TypeError && "code" in e) throw usageError(e.message);
    throw e;
  }
};

if (import.meta.main) {
  try {
    process.stdout.write(`${climb(process.argv.slice(2), process.cwd())}\n`);
  } catch (e) {
    if (!(e instanceof ClimbError)) throw e;
    process.stderr.write(`${e.message}\n`);
    process.exitCode = e.code;
  }
}
