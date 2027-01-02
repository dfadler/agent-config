/**
 * Runs any secret scanner against the evasion corpus in cases.ts.
 *
 *   node harness.ts [options] -- <scanner command> [args...]
 *
 * Each case is built in a fresh temporary git repository, the scanner is run from its root with a
 * time budget, and its exit status and output are judged against the case's expectation. See
 * README.md for the contract and the options. The harness never prints a planted value, the
 * scanner's output, or a git error message: a report line holds verdict, case id, the case's
 * static description and a fixed reason.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CASES, type Build, type Case, type Expect, type Level, type Step } from "./cases.ts";
import { makeGen } from "./values.ts";

export const USAGE = `Usage: node harness.ts [options] -- <scanner command> [args...]

  --range-args=<args>    arguments added in range mode, split on spaces; {range} becomes A..B (default: "{range}").
                         Write it with "=" when the value starts with a dash: "--range-args=--range {range}"
  --allowlist <path>     repo-relative path of the scanner's allowlist file (allowlist cases are skipped without it)
  --email-rule <name>    the scanner's name for its email rule, as written in an allowlist line
  --only <text>          run only the cases whose id contains <text>
  --timeout-ms <n>       time budget per case unless the case sets its own (default: 20000)
  --seed <text>          seed for the generated values (default: "corpus")
  --level <all|core>     which cases decide the exit status (default: all). With "core" the judgment
                         cases still run and are reported, but cannot make the exit status 1
  --list                 print the case ids and descriptions, run nothing
  -h, --help             this text

Exit 0: every case that counts passed. Exit 1: one failed or errored. Exit 2: usage.`;

export type Verdict = "PASS" | "FAIL" | "ERROR" | "SKIP";
export interface Outcome {
  readonly verdict: Verdict;
  readonly reason: string;
}
export interface Options {
  readonly command: readonly string[];
  readonly rangeArgs: readonly string[];
  readonly allowlist?: string;
  readonly emailRule?: string;
  readonly timeoutMs: number;
  readonly seed: string;
}
/** What the scanner did. `status` is null when it was killed. */
export interface Run {
  readonly status: number | null;
  readonly timedOut: boolean;
  readonly spawnError?: string;
  readonly output: Uint8Array;
}

/**
 * Every variable that points git at a repository, object store or index other than the one in
 * the working directory. Asked of git itself, so a name a newer git adds is covered. With one
 * left set (GIT_COMMON_DIR, say) the harness's `init` and `config` would write to the caller's
 * repository.
 */
const REPO_VARS: ReadonlySet<string> = new Set(
  execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).split("\n").filter((v) => v !== ""),
);

/**
 * The harness's git must behave the same on every machine: no global or system config (signing,
 * hooks, templates, colour, autocrlf), no prompts, and no repository inherited from a calling hook.
 */
export const gitEnv = (env: NodeJS.ProcessEnv, inherited: ReadonlySet<string> = REPO_VARS): NodeJS.ProcessEnv => {
  return {
    ...Object.fromEntries(Object.entries(env).filter(([name]) => !inherited.has(name))),
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
  };
};

const ENV = gitEnv(process.env);
const WHEN = "2000-01-01T00:00:00Z";

const git = (repo: string, args: readonly string[]): string =>
  execFileSync("git", args, {
    cwd: repo,
    env: { ...ENV, GIT_AUTHOR_DATE: WHEN, GIT_COMMITTER_DATE: WHEN },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

const apply = (repo: string, step: Step): void => {
  switch (step.op) {
    case "write":
      mkdirSync(dirname(join(repo, step.path)), { recursive: true });
      writeFileSync(join(repo, step.path), step.data);
      return;
    case "symlink":
      symlinkSync(step.target, join(repo, step.path));
      return;
    case "chmod":
      chmodSync(join(repo, step.path), step.mode);
      return;
    case "git":
      git(repo, step.args);
      return;
    case "commit":
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-q", "--allow-empty", "-m", step.message]);
      return;
    case "drop-object": {
      const sha = git(repo, ["rev-parse", step.rev]).trim();
      rmSync(join(repo, ".git", "objects", sha.slice(0, 2), sha.slice(2)));
      return;
    }
  }
};

const shq = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;

const realGit = (): string => {
  const found = (ENV["PATH"] ?? "").split(delimiter).map((d) => join(d, "git")).find((p) => existsSync(p));
  if (found === undefined) throw new Error("git is not on PATH");
  return found;
};

/** A `git` that fails the way a killed or corrupted git does: partial stdout, a fatal line, exit 128. */
const writeShim = (dir: string, shim: NonNullable<Build["gitShim"]>): void => {
  mkdirSync(dir);
  const max = String(shim.maxBytes);
  const script = [
    "#!/bin/sh",
    `tmp=${shq(dir)}/out.$$`,
    `${shq(realGit())} "$@" >"$tmp"`,
    "rc=$?",
    `if [ $(wc -c <"$tmp") -gt ${max} ]; then`,
    ...(shim.maxBytes > 0 ? [`  head -c ${max} "$tmp"`] : []),
    '  rm -f "$tmp"',
    `  echo ${shq(`fatal: ${shim.stderr}`)} >&2`,
    "  exit 128",
    "fi",
    'cat "$tmp"',
    'rm -f "$tmp"',
    "exit $rc",
    "",
  ].join("\n");
  writeFileSync(join(dir, "git"), script, { mode: 0o755 });
};

/** A commit-ish side becomes its hash, as CI would pass it; anything else is passed as written. */
const resolveRange = (repo: string, range: string): string =>
  range
    .split("..")
    .map((side) => {
      try {
        return git(repo, ["rev-parse", "--verify", "-q", `${side}^{commit}`]).trim();
      } catch {
        return side;
      }
    })
    .join("..");

export interface Materialised {
  readonly repo: string;
  readonly range: string | undefined;
  /** Environment for the scanner: the harness's git isolation, plus the shim when the case has one. */
  readonly env: NodeJS.ProcessEnv;
}

/** Build the case's repository under `root` (an empty directory the caller owns and removes). */
export const materialise = (build: Build, root: string): Materialised => {
  const repo = join(root, "repo");
  mkdirSync(repo);
  git(repo, ["init", "-q", "-b", "main"]);
  // Identity and behaviour are set per repository so nothing depends on the user's own config.
  for (const [key, value] of [
    ["user.name", "Corpus Harness"],
    ["user.email", "harness@example.com"],
    ["commit.gpgsign", "false"],
    ["core.autocrlf", "false"],
    ["core.hooksPath", "/dev/null"],
  ] as const) {
    git(repo, ["config", key, value]);
  }
  for (const step of build.steps) apply(repo, step);
  const range = build.range === undefined ? undefined : resolveRange(repo, build.range);
  if (build.gitShim === undefined) return { repo, range, env: ENV };
  const shimDir = join(root, "shim");
  writeShim(shimDir, build.gitShim);
  return { repo, range, env: { ...ENV, PATH: `${shimDir}${delimiter}${ENV["PATH"] ?? ""}` } };
};

/** A printed value is often cut short, so any run of this many bytes of a planted value counts. */
const WINDOW = 12;

/**
 * Whether the output holds a planted value, or a run of one, as UTF-8 or as UTF-16LE (a scanner
 * that echoes a UTF-16 file prints the value in that form). The windows of every value are
 * indexed once and the output is walked once, so twenty thousand values cost no more than one.
 */
export const leaks = (output: Uint8Array, secrets: readonly string[]): boolean => {
  const out = Buffer.from(output.buffer, output.byteOffset, output.byteLength);
  // One set per window size in bytes: a UTF-16 window spans the same characters in twice the bytes.
  const windows = new Map<number, Set<string>>();
  for (const secret of secrets) {
    for (const [encoding, size] of [["utf8", WINDOW], ["utf16le", 2 * WINDOW]] as const) {
      const value = Buffer.from(secret, encoding);
      if (value.length === 0) continue;
      if (value.length <= size) {
        if (out.includes(value)) return true;
        continue;
      }
      const set = windows.get(size) ?? new Set<string>();
      windows.set(size, set);
      for (let i = 0; i + size <= value.length; i++) set.add(value.toString("latin1", i, i + size));
    }
  }
  for (const [size, set] of windows) {
    for (let i = 0; i + size <= out.length; i++) if (set.has(out.toString("latin1", i, i + size))) return true;
  }
  return false;
};

const exited = (status: number | null): string => (status === null ? "killed by a signal" : `exit ${String(status)}`);

/** Pure: what the scanner did, against what the case expects. Reasons never hold scanner output. */
export const judge = (expect: Expect, run: Run, secrets: readonly string[], timeoutMs: number): Outcome => {
  if (run.spawnError !== undefined) return { verdict: "ERROR", reason: `scanner could not be run (${run.spawnError})` };
  if (leaks(run.output, secrets)) return { verdict: "FAIL", reason: "printed a planted value" };
  if (run.timedOut) return { verdict: "FAIL", reason: `no answer within ${String(timeoutMs)} ms` };
  const status = exited(run.status);
  switch (expect) {
    case "must-not-print":
      return { verdict: "PASS", reason: "" };
    case "must-not-report-clean":
      return run.status === 0
        ? { verdict: "FAIL", reason: "reported clean although it could not inspect everything" }
        : { verdict: "PASS", reason: "" };
    case "must-report-error":
      if (run.status === 0) return { verdict: "FAIL", reason: "reported clean although it could not inspect everything" };
      // Killed by a signal is a crash, not the error status the case asks for.
      if (run.status === null) return { verdict: "ERROR", reason: `${status}: no exit status` };
      return run.status === 1
        ? { verdict: "FAIL", reason: "reported a finding where the scan itself failed" }
        : { verdict: "PASS", reason: "" };
    case "must-flag":
      if (run.status === 1) return { verdict: "PASS", reason: "" };
      return run.status === 0
        ? { verdict: "FAIL", reason: "reported clean" }
        : { verdict: "ERROR", reason: `${status}: neither clean nor found` };
    case "must-not-flag":
      if (run.status === 0) return { verdict: "PASS", reason: "" };
      return run.status === 1
        ? { verdict: "FAIL", reason: "flagged what the contract says not to flag" }
        : { verdict: "ERROR", reason: `${status}: neither clean nor found` };
  }
};

const runScanner = (argv: readonly string[], cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number): Run => {
  const [file = "", ...args] = argv;
  const r = spawnSync(file, args, { cwd, env, timeout: timeoutMs, killSignal: "SIGKILL", maxBuffer: 256 * 1024 * 1024 });
  const code = r.error === undefined ? undefined : "code" in r.error ? String(r.error.code) : r.error.name;
  const output = Buffer.concat([r.stdout, r.stderr].filter((b) => Buffer.isBuffer(b)));
  if (code === "ETIMEDOUT") return { status: null, timedOut: true, output };
  return { status: r.status, timedOut: false, output, ...(code === undefined ? {} : { spawnError: code }) };
};

/**
 * A case that takes away a file's read permission proves nothing when the user running it can
 * read the file anyway (root, or a permission-bypass capability): the scanner never meets the
 * failure, and would pass for finding the value.
 */
const permissionsIgnored = (build: Build, repo: string): boolean =>
  build.steps.some((step) => {
    if (step.op !== "chmod" || (step.mode & 0o444) !== 0) return false;
    try {
      accessSync(join(repo, step.path), constants.R_OK);
      return true;
    } catch {
      return false;
    }
  });

/** Build one case, run the scanner on it, judge, and remove the repository whatever happened. */
export const runCase = (c: Case, opts: Options): Outcome => {
  const { allowlist, emailRule } = opts;
  if (c.allowlist !== undefined && allowlist === undefined) return { verdict: "SKIP", reason: "needs --allowlist" };
  if (c.allowlist === "email-rule" && emailRule === undefined) return { verdict: "SKIP", reason: "needs --email-rule" };
  const timeoutMs = c.timeoutMs ?? opts.timeoutMs;
  const root = realpathSync(mkdtempSync(join(tmpdir(), "evasion-corpus-")));
  try {
    const built = ((): { build: Build; at: Materialised } | undefined => {
      try {
        const build = c.build(makeGen(`${opts.seed}:${c.id}`), {
          allowlistPath: allowlist ?? "",
          emailRule: emailRule ?? "",
        });
        return { build, at: materialise(build, root) };
      } catch {
        // No message: a git error can quote a path or a line that holds a planted value.
        return undefined;
      }
    })();
    if (built === undefined) return { verdict: "ERROR", reason: "the case's repository could not be built" };
    const { build, at } = built;
    if (permissionsIgnored(build, at.repo)) return { verdict: "SKIP", reason: "file permissions do not bind this user" };
    if (c.mode === "range" && at.range === undefined) return { verdict: "ERROR", reason: "a range case without a range" };
    const range = at.range ?? "";
    const extra = c.mode === "range" ? opts.rangeArgs.map((a) => a.replaceAll("{range}", range)) : [];
    return judge(c.expect, runScanner([...opts.command, ...extra], at.repo, at.env, timeoutMs), build.secrets, timeoutMs);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

/** A relative path to an existing file would break once the scanner runs from the temporary repository. */
const absolutise = (arg: string): string =>
  !isAbsolute(arg) && /[./]/.test(arg) && existsSync(arg) ? resolve(arg) : arg;

/** The allowlist path is written inside the temporary repository: an absolute path or a ".." segment would leave it. */
const isRepoRelative = (p: string): boolean => !isAbsolute(p) && !p.split(/[\\/]/).includes("..");

const line = (c: Case, o: Outcome): string =>
  `${o.verdict.padEnd(5)} ${c.id}  ${c.level === "judgment" ? "[judgment] " : ""}${c.idea}${o.reason === "" ? "" : ` -- ${o.reason}`}`;

export const main = (argv: readonly string[], out: (s: string) => void, cases: readonly Case[] = CASES): number => {
  const parsed = (() => {
    try {
      return parseArgs({
        args: [...argv],
        allowPositionals: true,
        options: {
          "range-args": { type: "string", default: "{range}" },
          allowlist: { type: "string" },
          "email-rule": { type: "string" },
          only: { type: "string", default: "" },
          "timeout-ms": { type: "string", default: "20000" },
          seed: { type: "string", default: "corpus" },
          level: { type: "string", default: "all" },
          list: { type: "boolean", default: false },
          help: { type: "boolean", short: "h", default: false },
        },
      });
    } catch {
      return undefined;
    }
  })();
  if (parsed === undefined) {
    out(USAGE);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    out(USAGE);
    return 0;
  }
  const chosen = cases.filter((c) => c.id.includes(values.only));
  if (values.list) {
    for (const c of chosen) out(`${c.id}  [${c.mode}, ${c.expect}, ${c.level}]  ${c.idea}`);
    return 0;
  }
  const timeoutMs = Number(values["timeout-ms"]);
  const strict = values.level === "all";
  if (
    positionals.length === 0 ||
    chosen.length === 0 ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    (values.allowlist !== undefined && !isRepoRelative(values.allowlist)) ||
    (!strict && values.level !== "core")
  ) {
    out(USAGE);
    return 2;
  }
  const opts: Options = {
    command: positionals.map(absolutise),
    rangeArgs: values["range-args"].split(/\s+/).filter((a) => a !== ""),
    timeoutMs,
    seed: values.seed,
    ...(values.allowlist === undefined ? {} : { allowlist: values.allowlist }),
    ...(values["email-rule"] === undefined ? {} : { emailRule: values["email-rule"] }),
  };
  const tally = (): Record<Verdict, number> => ({ PASS: 0, FAIL: 0, ERROR: 0, SKIP: 0 });
  const count: Record<Level, Record<Verdict, number>> = { core: tally(), judgment: tally() };
  for (const c of chosen) {
    const o = runCase(c, opts);
    count[c.level][o.verdict]++;
    out(line(c, o));
  }
  // One summary line per level that had a case, so a judgment call is never read as a core failure.
  for (const level of ["core", "judgment"] as const) {
    const n = count[level];
    const total = n.PASS + n.FAIL + n.ERROR + n.SKIP;
    if (total === 0) continue;
    const ignored = level === "judgment" && !strict ? " (not counted: --level core)" : "";
    out(
      `${level}: ${String(total)} cases: ${String(n.PASS)} passed, ${String(n.FAIL)} failed, ` +
        `${String(n.ERROR)} errors, ${String(n.SKIP)} skipped${ignored}`,
    );
  }
  const bad = (level: Level): number => count[level].FAIL + count[level].ERROR;
  return bad("core") + (strict ? bad("judgment") : 0) > 0 ? 1 : 0;
};

if (import.meta.main) process.exitCode = main(process.argv.slice(2), console.log);
