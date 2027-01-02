#!/usr/bin/env node
/**
 * Run a TLA+ check described by <dir>/check.json and say whether it still means anything.
 *
 *   tlc.ts tool                  is Java here, and the pinned tla2tools.jar? Prints the download command
 *   tlc.ts check <dir>           run every config, and compare the covered files with the last sync
 *   tlc.ts check <dir> --sync    the same, then record the covered files as they are now
 *
 * Never downloads anything. The jar is read from $TLA_TOOLS_JAR, or the cache path `tool`
 * prints, and refused if its sha256 is not the pinned one.
 * Exit codes: 0 every run did what check.json says and the covered files are unchanged,
 * 1 not so, 2 usage, 3 bad check.json or config, 4 Java or the jar is missing.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

export const EXIT = { ok: 0, failed: 1, usage: 2, config: 3, dependency: 4 } as const;

export const TLA_VERSION = "1.7.4";
export const TLA_SHA256 = "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88";
const TLA_URL = `https://github.com/tlaplus/tlaplus/releases/download/v${TLA_VERSION}/tla2tools.jar`;
const TIMEOUT_SECONDS = 300;
const USAGE = `usage:
  tlc.ts tool
  tlc.ts check <dir> [--sync]`;

export interface Result {
  status: number;
  stdout: string;
  stderr: string;
}

export interface Deps {
  env: Readonly<Record<string, string | undefined>>;
  home: string;
  /** Run a program without a shell; status 127 when it is missing, 124 when it times out. */
  exec(cmd: string, args: readonly string[], cwd: string): Result;
  sha256(path: string): string;
  out(text: string): void;
}

interface Holds {
  kind: "holds";
  config: string;
}
interface Sabotage {
  kind: "sabotage";
  config: string;
  violates: string;
  /** What was broken on purpose, in plain words. */
  breaks: string;
}
interface Finding {
  kind: "finding";
  config: string;
  violates: string;
  /** How the real code was shown to do this, or why that was not possible. */
  repro: string;
}
type Run = Holds | Sabotage | Finding;

export interface Check {
  rule: string;
  harm: string;
  limits: string;
  module: string;
  /** Path from the repository root to the git blob id it had at the last sync. */
  covers: Record<string, string>;
  commit: string;
  runs: Run[];
}

class Stop extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}
const bad = (message: string): Stop => new Stop(EXIT.config, message);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(from: Record<string, unknown>, key: string, where: string): string {
  const value = from[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw bad(`${where} needs a non-empty string "${key}"`);
  }
  return value;
}

/** A file next to check.json; anything with a directory in it is refused. */
function fileName(from: Record<string, unknown>, key: string, where: string): string {
  const name = text(from, key, where);
  if (name !== basename(name) || name.startsWith("-")) {
    throw bad(`${where}: "${key}" must name a file next to check.json`);
  }
  return name;
}

function parseRun(value: unknown, index: number): Run {
  const where = `run ${String(index + 1)}`;
  if (!isRecord(value)) throw bad(`${where} must be an object`);
  const config = fileName(value, "config", where);
  const { kind } = value;
  if (kind === "holds") return { kind, config };
  if (kind === "sabotage") {
    return { kind, config, violates: text(value, "violates", where), breaks: text(value, "breaks", where) };
  }
  if (kind === "finding") {
    return { kind, config, violates: text(value, "violates", where), repro: text(value, "repro", where) };
  }
  throw bad(`${where}: "kind" must be "holds", "sabotage" or "finding"`);
}

export function parseCheck(json: string): Check {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw bad(`check.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isRecord(data)) throw bad("check.json must hold an object");
  const where = "check.json";
  const covers: Record<string, string> = {};
  if (!isRecord(data.covers) || Object.keys(data.covers).length === 0) {
    throw bad('check.json needs a "covers" object naming at least one file');
  }
  for (const [path, blob] of Object.entries(data.covers)) {
    if (typeof blob !== "string") throw bad(`covers: "${path}" must map to a string ("" before the first sync)`);
    covers[path] = blob;
  }
  if (!Array.isArray(data.runs) || data.runs.length === 0) throw bad('check.json needs a non-empty "runs" array');
  return {
    rule: text(data, "rule", where),
    harm: text(data, "harm", where),
    limits: text(data, "limits", where),
    module: fileName(data, "module", where),
    covers,
    commit: typeof data.commit === "string" ? data.commit : "",
    runs: data.runs.map(parseRun),
  };
}

const CFG_KEYWORDS = new Set(
  (
    "SPECIFICATION INIT NEXT CONSTANT CONSTANTS INVARIANT INVARIANTS PROPERTY PROPERTIES CONSTRAINT " +
    "CONSTRAINTS ACTION_CONSTRAINT ACTION_CONSTRAINTS SYMMETRY VIEW CHECK_DEADLOCK POSTCONDITION ALIAS"
  ).split(" "),
);

/** The invariants a TLC config checks. */
export function invariantsIn(cfg: string): string[] {
  const words = cfg
    .replace(/\(\*[\s\S]*?\*\)/g, " ")
    .replace(/\\\*.*$/gm, " ")
    .split(/\s+/)
    .filter((word) => word !== "");
  const found: string[] = [];
  let section = "";
  for (const word of words) {
    if (CFG_KEYWORDS.has(word)) {
      section = word;
      if (section.startsWith("PROPERT")) {
        throw bad("PROPERTY is not supported: TLC does not name the property that failed. State the rule as an INVARIANT");
      }
    } else if (section.startsWith("INVARIANT")) found.push(word);
  }
  return found;
}

export type Outcome =
  | { kind: "holds"; states: number }
  | { kind: "violates"; invariant: string; trace: string }
  | { kind: "error"; message: string };

/** What TLC said. Only its own completion line counts as a pass. */
export function readTlc(run: Result): Outcome {
  const violated = /^Error: Invariant (\S+) is violated/m.exec(run.stdout);
  if (violated?.[1] !== undefined) {
    const from = run.stdout.slice(violated.index);
    const end = from.search(/^\d[\d,]* states generated/m);
    return { kind: "violates", invariant: violated[1], trace: (end < 0 ? from : from.slice(0, end)).trimEnd() };
  }
  const states = /^\d[\d,]* states generated, (\d[\d,]*) distinct states found/m.exec(run.stdout);
  if (run.status === 0 && run.stdout.includes("No error has been found.") && states?.[1] !== undefined) {
    return { kind: "holds", states: Number(states[1].replaceAll(",", "")) };
  }
  if (run.status === 124) {
    return { kind: "error", message: `no answer in ${String(TIMEOUT_SECONDS)} s: use smaller bounds` };
  }
  if (run.stdout.includes("Error: Deadlock reached.")) {
    return {
      kind: "error",
      message: "TLC reached a state with no next step. If that is where the code finishes, set CHECK_DEADLOCK FALSE",
    };
  }
  const tail = `${run.stdout}\n${run.stderr}`.trim().split("\n").slice(-25).join("\n");
  return { kind: "error", message: `TLC did not finish (exit ${String(run.status)}):\n${tail}` };
}

/** One report line, and whether the run did what check.json says it should. */
export function judge(run: Run, outcome: Outcome): { ok: boolean; line: string } {
  const name = `${run.kind.padEnd(8)} ${run.config}`;
  if (outcome.kind === "error") return { ok: false, line: `FAIL ${name}: ${outcome.message}` };
  if (run.kind === "holds") {
    if (outcome.kind === "violates") {
      return { ok: false, line: `FAIL ${name}: ${outcome.invariant} is broken\n${outcome.trace}` };
    }
    return outcome.states > 1
      ? { ok: true, line: `ok   ${name}: nothing breaks it in ${String(outcome.states)} states` }
      : { ok: false, line: `FAIL ${name}: the model has ${String(outcome.states)} state, so nothing ever happens in it` };
  }
  if (outcome.kind === "holds") {
    const why =
      run.kind === "sabotage"
        ? `passed with the code broken on purpose (${run.breaks}), so this check cannot catch that`
        : "the finding no longer shows. Either the code was fixed or the model stopped describing it";
    return { ok: false, line: `FAIL ${name}: ${why}` };
  }
  if (outcome.invariant !== run.violates) {
    return { ok: false, line: `FAIL ${name}: expected ${run.violates} to break, but ${outcome.invariant} did\n${outcome.trace}` };
  }
  return run.kind === "sabotage"
    ? { ok: true, line: `ok   ${name}: ${run.violates} breaks, as it should (${run.breaks})` }
    : { ok: true, line: `OPEN ${name}: the current code breaks ${run.violates}. Reproduced: ${run.repro}\n${outcome.trace}` };
}

const jarPath = (deps: Deps): string =>
  deps.env.TLA_TOOLS_JAR ?? join(deps.home, ".cache/agent-config", `tla2tools-${TLA_VERSION}.jar`);

const quote = (word: string): string => `'${word.replaceAll("'", "'\\''")}'`;

/** Throws unless Java runs and the jar is the pinned one. Returns the jar path. */
function requireTool(deps: Deps): string {
  const jar = jarPath(deps);
  if (deps.exec("java", ["-version"], ".").status !== 0) {
    throw new Stop(EXIT.dependency, "Java is not installed (TLC needs Java 11 or newer).");
  }
  if (!existsSync(jar)) {
    throw new Stop(
      EXIT.dependency,
      `tla2tools.jar ${TLA_VERSION} is not at ${jar}. This downloads it (ask the user first):\n` +
        `  curl -fL --create-dirs -o ${quote(jar)} ${TLA_URL}\n` +
        `Its sha256 must be ${TLA_SHA256}; every run checks that.`,
    );
  }
  const actual = deps.sha256(jar);
  if (actual !== TLA_SHA256) {
    throw new Stop(EXIT.dependency, `${jar} is not tla2tools.jar ${TLA_VERSION}: its sha256 is ${actual}. Not running it.`);
  }
  return jar;
}

function git(deps: Deps, cwd: string, ...args: string[]): string {
  const run = deps.exec("git", args, cwd);
  if (run.status !== 0) throw new Stop(EXIT.failed, `git ${args.join(" ")} failed: ${run.stderr.trim()}`);
  return run.stdout.trim();
}

function runConfig(deps: Deps, dir: string, jar: string, check: Check, run: Run): Outcome {
  // TLC writes state and trace files beside the model, so run it on a copy.
  const work = mkdtempSync(join(tmpdir(), "tlc-"));
  try {
    for (const name of readdirSync(dir).filter((n) => /\.(tla|cfg)$/.test(n))) {
      copyFileSync(join(dir, name), join(work, name));
    }
    // One worker: the counterexample is then the shortest one, and the same every time.
    const args = ["-XX:+UseParallelGC", "-cp", jar, "tlc2.TLC", "-workers", "1", "-config", run.config, check.module];
    return readTlc(deps.exec("java", args, work));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function runCheck(dir: string, sync: boolean, deps: Deps): number {
  const file = join(dir, "check.json");
  if (!existsSync(file)) throw bad(`${file} does not exist`);
  const check = parseCheck(readFileSync(file, "utf8"));
  const seenFailing = new Set(check.runs.flatMap((run) => (run.kind === "holds" ? [] : [run.violates])));
  for (const name of [check.module, ...check.runs.map((run) => run.config)]) {
    if (!existsSync(join(dir, name))) throw bad(`${name} is not in ${dir}`);
  }
  for (const run of check.runs) {
    const invariants = invariantsIn(readFileSync(join(dir, run.config), "utf8"));
    if (invariants.length === 0) throw bad(`${run.config} checks no INVARIANT`);
    if (run.kind !== "holds") continue;
    const unproven = invariants.filter((name) => !seenFailing.has(name));
    if (unproven.length > 0) {
      throw bad(`${run.config}: no sabotage run breaks ${unproven.join(", ")}. A check never seen failing proves nothing`);
    }
  }
  const jar = requireTool(deps);
  const root = git(deps, dir, "rev-parse", "--show-toplevel");

  deps.out(`rule: ${check.rule}\nharm: ${check.harm}`);
  let ok = true;
  for (const run of check.runs) {
    const verdict = judge(run, runConfig(deps, dir, jar, check, run));
    deps.out(verdict.line);
    ok &&= verdict.ok;
  }
  deps.out(`limits: ${check.limits}`);

  const now: Record<string, string> = {};
  let changed = false;
  for (const [path, blob] of Object.entries(check.covers)) {
    if (!existsSync(join(root, path))) {
      deps.out(`STALE ${path} is gone. If it moved, update "covers"`);
      ok = false;
      continue;
    }
    now[path] = git(deps, root, "hash-object", "--", path);
    if (now[path] === blob) continue;
    changed = true;
    if (!sync) deps.out(`STALE ${path} changed since the last sync${blob === "" ? " (never synced)" : `; see it with: git diff ${blob} -- ${path}`}`);
  }
  if (sync && ok) {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    const next = { ...(isRecord(raw) ? raw : {}), covers: now, commit: git(deps, root, "rev-parse", "HEAD") };
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    deps.out("synced: check.json records the covered files as they are now");
  } else if (sync) deps.out("not synced: fix the lines above first");
  else if (changed) deps.out("The results above describe the old code until someone compares the model with the new code.");
  return ok && (sync || !changed) ? EXIT.ok : EXIT.failed;
}

export function main(argv: readonly string[], deps: Deps): number {
  const [command, dir, flag, ...rest] = argv;
  try {
    if (command === "tool" && dir === undefined) {
      deps.out(`ok: Java runs, and ${requireTool(deps)} is tla2tools.jar ${TLA_VERSION}`);
      return EXIT.ok;
    }
    if (command === "check" && dir !== undefined && rest.length === 0 && (flag === undefined || flag === "--sync")) {
      return runCheck(resolve(dir), flag === "--sync", deps);
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    deps.out(error.message);
    return error.code;
  }
  deps.out(USAGE);
  return command === "--help" || command === "-h" ? EXIT.ok : EXIT.usage;
}

export const realDeps = (): Deps => ({
  env: process.env,
  home: homedir(),
  exec: (cmd, args, cwd) => {
    const run = spawnSync(cmd, [...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      timeout: TIMEOUT_SECONDS * 1000,
    });
    if (run.error !== undefined) {
      const code = "code" in run.error ? run.error.code : "";
      return { status: code === "ETIMEDOUT" ? 124 : code === "ENOENT" ? 127 : 1, stdout: "", stderr: run.error.message };
    }
    return { status: run.status ?? 1, stdout: run.stdout, stderr: run.stderr };
  },
  sha256: (path) => createHash("sha256").update(readFileSync(path)).digest("hex"),
  out: (line) => {
    console.log(line);
  },
});

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realDeps());
