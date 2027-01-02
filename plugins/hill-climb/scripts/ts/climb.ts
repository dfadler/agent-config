/**
 * The bookkeeping half of a hill climb: score, keep or undo, log, stop.
 * Claude makes the changes; this script decides what happens to them, so a round
 * cannot be kept on a hunch or left out of the log.
 *
 * State lives in the repo's git directory, so it is never committed and an undo
 * cannot touch it. A kept round is one commit. An undone round is saved as a patch.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, posix, resolve } from "node:path";
import { parseArgs } from "node:util";

const USAGE = `Usage:
  climb.ts start --score CMD --goal up|down --scope PATH [--scope PATH ...]
                 [--check CMD] [--holdout CMD] [--lock PATH ...]
                 [--repeats N] [--min-gain X]
                 [--max-rounds N] [--flat-limit N] [--timeout SECONDS]
  climb.ts round --note "what changed" [--fix]
  climb.ts status
  climb.ts finish

CMD runs at the repo root; the last line it prints must be the score, a bare number.
  --fix         this round repairs something an earlier one broke: keep it if the check
                passes and the score is no worse than the noise
  --scope       the only files a round may change (keep the scorer out of it)
  --check       must exit 0 for a change to be kept, e.g. the tests
  --holdout     a second score, compared only at finish
  --lock        a file or folder that must not change: the scorer, its data. Needed for
                anything git ignores or outside the repo, which --scope cannot see
  --repeats     score N times and take the median (default 3). A gain is then rechecked,
                old code against new. Use 1, which skips the recheck, if it never varies
  --min-gain    a gain must be more than this, and more than the spread of the best
                version's scores, which is measured again each time a change is kept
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
  lock: string[];
  lockHash: string;
  repeats: number;
  /** What the user asked for; minGain is this or the noise, whichever is larger. */
  floor: number;
  minGain: number;
  maxRounds: number;
  flatLimit: number;
  timeout: number;
  startedAt: string;
  branch: string;
  startHead: string;
  head: string;
  baseline: number;
  best: number;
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

/**
 * Scores two trees in turns, so a machine that slows down or speeds up hits both alike.
 * The repo must be at `now`, and is put back there.
 */
const sideBySide = (
  root: string,
  command: string,
  c: Pick<Climb, "repeats" | "timeout">,
  before: string,
  now: string,
): { from: Measured; to: Measured } | string => {
  const scores = { from: new Array<number>(), to: new Array<number>() };
  try {
    for (let i = 0; i < c.repeats; i++) {
      const turn = [
        { tree: before, into: scores.from },
        { tree: now, into: scores.to },
      ];
      for (const { tree, into } of i % 2 === 0 ? turn : turn.reverse()) {
        git(root, "read-tree", "-u", "--reset", tree);
        const m = measure(root, command, 1, c.timeout);
        if (typeof m === "string") return m;
        into.push(m.median);
      }
    }
  } finally {
    git(root, "read-tree", "-u", "--reset", now);
  }
  return { from: measured(scores.from), to: measured(scores.to) };
};

const hashOf = (root: string, paths: readonly string[]): string => {
  const hash = createHash("sha256");
  const isFile = (file: string) =>
    statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
  for (const p of paths) {
    const top = resolve(root, p);
    const files = isFile(top) || !existsSync(top)
      ? [top]
      : readdirSync(top, { recursive: true, encoding: "utf8" }).sort().map((f) => join(top, f));
    for (const file of files.filter(isFile))
      hash.update(JSON.stringify([file, createHash("sha256").update(readFileSync(file)).digest("hex")]));
  }
  return hash.digest("hex");
};

const assertLocked = (root: string, c: Climb): void => {
  if (hashOf(root, c.lock) !== c.lockHash)
    throw new ClimbError(
      `a locked file changed (${c.lock.join(", ")}), so scores no longer compare; put it back first`,
    );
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
      lock: { type: "string", multiple: true },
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
  const lock = v.lock ?? [];
  for (const p of lock)
    if (!existsSync(resolve(root, p))) throw new ClimbError(`--lock ${p}: nothing there`);
  const lockHash = hashOf(root, lock);

  if (v.check) {
    const r = shell(root, v.check, timeout);
    if (!r.ok) throw new ClimbError(`--check fails before any change (${r.why})`);
  }
  const base = measure(root, v.score, repeats, timeout);
  if (typeof base === "string") throw new ClimbError(base);
  // Once, to prove it works. `finish` scores the start again, next to the end.
  const held = v.holdout ? measure(root, v.holdout, 1, timeout) : null;
  if (typeof held === "string") throw new ClimbError(`held-back score: ${held}`);
  const litter = changedFiles(root);
  if (litter.length > 0)
    throw new ClimbError(
      `the commands changed files in the repo; make them write elsewhere, or git-ignore these:\n  ${litter.join("\n  ")}`,
    );

  if (hashOf(root, lock) !== lockHash)
    throw new ClimbError("the commands change a locked file; lock only what they read");

  const head = headOf(root);
  const c: Climb = {
    score: v.score,
    goal: v.goal,
    scope,
    check: v.check ?? null,
    holdout: v.holdout ?? null,
    lock,
    lockHash,
    repeats,
    floor: minGain,
    minGain: Math.max(minGain, base.spread),
    maxRounds,
    flatLimit,
    timeout,
    startedAt: new Date().toISOString(),
    branch,
    startHead: head,
    head,
    baseline: base.median,
    best: base.median,
    rounds: [],
  };
  mkdirSync(stateDir(root), { recursive: true });
  save(root, c);
  return [
    `Baseline ${String(base.median)} (spread ${String(base.spread)} over ${String(repeats)} runs). Goal: ${c.goal}.`,
    `A change is kept when it gains more than ${String(c.minGain)}.`,
    // Not shown, so that it cannot steer the rounds.
    ...(held ? ["The held-back score works; `finish` compares start and end on it."] : []),
  ].join("\n");
};

/** `noise` is the spread of the new best version's scores, when it was measured afresh. */
type Judged = Omit<Round, "note"> & { noise?: number };

const judge = (root: string, c: Climb, fix: boolean): Judged => {
  if (c.check !== null) {
    const r = shell(root, c.check, c.timeout);
    if (!r.ok)
      return { score: null, verdict: "failed", reason: `check failed (${r.why})` };
  }
  const m = measure(root, c.score, c.repeats, c.timeout);
  if (typeof m === "string")
    return { score: null, verdict: "failed", reason: m };
  const undone = (score: number, reason: string) =>
    ({ score, verdict: "undone", reason: `${reason}, needs a gain over ${String(c.minGain)}` }) as const;
  if (fix)
    return gain(c.goal, c.best, m.median) >= -c.minGain
      ? { score: m.median, verdict: "kept", reason: `a repair, ${String(c.best)} to ${String(m.median)}` }
      : { score: m.median, verdict: "undone", reason: `best is ${String(c.best)}, and a repair may not lose more than ${String(c.minGain)}` };
  if (gain(c.goal, c.best, m.median) <= c.minGain)
    return undone(m.median, `best is ${String(c.best)}`);
  if (c.repeats === 1)
    return { score: m.median, verdict: "kept", reason: `${String(c.best)} to ${String(m.median)}` };

  // The best of many noisy scores is partly luck, so a gain has to show up twice.
  const again = sideBySide(root, c.score, c, c.head, git(root, "write-tree").trim());
  if (typeof again === "string") return { score: null, verdict: "failed", reason: again };
  const from = again.from.median;
  const to = again.to.median;
  const seen = `rechecked side by side, ${String(from)} to ${String(to)}`;
  return gain(c.goal, from, to) > c.minGain
    ? { score: to, verdict: "kept", reason: seen, noise: again.to.spread }
    : undone(to, seen);
};

const round = (root: string, args: string[]): string => {
  const { values } = parseArgs({
    args,
    options: { note: { type: "string" }, fix: { type: "boolean", default: false } },
  });
  const text = values.note?.trim().replace(/\s+/g, " ");
  const note = values.fix ? `repair: ${text ?? ""}` : text;
  if (!text || !note) throw usageError("round needs --note");
  const c = load(root);
  const stop = stopReason(c);
  if (stop !== null) throw new ClimbError(`the climb is over: ${stop}; run \`finish\``);
  assertSameHead(root, c);
  const files = changedFiles(root);
  const n = c.rounds.length + 1;
  const patch = join(stateDir(root), `round-${String(n)}.patch`);
  if (files.length === 0)
    throw new ClimbError(
      existsSync(patch)
        ? `nothing changed; if the last round was cut off, its change is in ${patch} (\`git apply\` it)`
        : "nothing changed, so there is nothing to score",
    );
  const outside = files.filter((f) => !inScope(c.scope, f));
  if (outside.length > 0)
    throw new ClimbError(
      `not scored: these are outside the scope, so put them back first:\n  ${outside.join("\n  ")}`,
    );

  assertLocked(root, c);

  git(root, "add", "-A", "--", ...c.scope);
  writeFileSync(patch, git(root, "diff", "--cached", "--binary", "HEAD"));

  const scored = judge(root, c, values.fix);
  const { noise, ...result }: Judged =
    hashOf(root, c.lock) === c.lockHash
      ? scored
      : { score: null, verdict: "failed", reason: "running this change altered a locked file" };
  if (result.verdict === "kept") {
    git(root, "commit", "-q", "-m", `hill-climb round ${String(n)}: ${note}`, "-m", `Score: ${result.reason}`);
    c.best = result.score ?? c.best;
    // A version ten times faster is also steadier; the first version's noise would hide its gains.
    if (noise !== undefined) c.minGain = Math.max(c.floor, noise);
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

/** Start against end, both measured now: the scores seen along the way were picked for being high. */
const compare = (root: string, c: Climb, command: string, label: string) => {
  const m = sideBySide(root, command, c, c.startHead, c.head);
  if (typeof m === "string") throw new ClimbError(`${label}: ${m}`);
  const g = gain(c.goal, m.from.median, m.to.median);
  const noise = Math.max(m.from.spread, m.to.spread);
  return {
    text: `${label} ${String(m.from.median)} to ${String(m.to.median)}`,
    gained: g,
    moved: g > noise ? "better" : g < -noise ? "worse" : "flat",
  } as const;
};

const results = (root: string, c: Climb): string[] => {
  // The files are as they were, so scoring them again would only cost time.
  if (!c.rounds.some((r) => r.verdict === "kept")) return ["No change was kept, so nothing moved."];
  const lines: string[] = [];
  if (c.repeats > 1) {
    const { text, moved } = compare(root, c, c.score, "Start and end scored again side by side:");
    lines.push(
      `${text}. ${moved === "better" ? "The gain holds." : "The gain does NOT hold: it is within the noise, or a loss."}`,
    );
  }
  if (c.holdout === null)
    return [
      ...lines,
      "No held-back score was set, so nothing here shows the gain holds beyond the score it was tuned on.",
    ];
  const { text, moved, gained } = compare(root, c, c.holdout, "Held-back score");
  const practice = gain(c.goal, c.baseline, c.best);
  const verdict = {
    better:
      gained < practice / 2
        ? "it improved, but by less than half as much as the practice score, so much of that gain is fitted to the practice examples. Quote this one."
        : "it improved too. Quote this one.",
    worse: "it got WORSE. The climb fitted the practice score; do not ship it as a gain.",
    flat: "no real change. The climb may only have fitted the practice score.",
  };
  return [...lines, `${text}: ${verdict[moved]}`];
};

const finish = (root: string): string => {
  const c = load(root);
  assertSameHead(root, c);
  if (changedFiles(root).length > 0)
    throw new ClimbError("there is an unscored change; run `round` or put it back first");
  assertLocked(root, c);
  const report = [
    summary(c),
    ...results(root, c),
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
