/** Helpers shared by the wrapper's tests: a throwaway plugin on disk and a fake `Io`. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Io, SpawnOptions, SpawnResult } from "./io.ts";

export interface FakeCase {
  readonly name: string;
  readonly tags?: readonly string[];
}

/** Write a plugin with the given cases (and optional grants.yaml); returns its root. */
export const makePlugin = (
  cases: readonly FakeCase[],
  grantsYaml?: string,
): string => {
  const root = mkdtempSync(join(tmpdir(), "run-evals-"));
  cases.forEach((c) => {
    const dir = join(root, "evals", c.name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "case.yaml"),
      [
        'schema_version: "1.1"',
        `name: ${c.name}`,
        `tags: [${(c.tags ?? []).join(", ")}]`,
        "execution:",
        "  prompt: hello",
        "graders:",
        "  - name: g",
        "    type: regex",
        "    target: last_message",
        "    pattern: hi",
        "    match: contains",
        "",
      ].join("\n"),
    );
  });
  if (grantsYaml !== undefined) {
    writeFileSync(join(root, "evals", "grants.yaml"), grantsYaml);
  }
  return root;
};

export const spawned = (
  over: Partial<SpawnResult> = {},
): SpawnResult => ({
  status: 0,
  signal: null,
  stdout: "",
  stderr: "",
  error: undefined,
  ...over,
});

export interface Call {
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
}

export interface FakeIoOptions {
  readonly platform?: string;
  readonly cwd?: string;
  /** The fake clock, as an ISO string. */
  readonly now?: string;
  /** Result per command; the CLI run is the `plugin` subcommand. */
  readonly claudeVersion?: string;
  readonly cliResult?: SpawnResult;
  /**
   * Per-invocation reply, given the argv and a 1-based call count. `result`
   * is written as aggregate-result.json into the invocation's `--output-dir`
   * (or into `resultSubdir` under it), as the CLI would; omit it for no file.
   */
  readonly onCli?: (
    args: readonly string[],
    n: number,
  ) => {
    readonly spawn?: SpawnResult;
    readonly result?: string;
    readonly resultSubdir?: string;
    /** Hold the spawn open until its abort signal fires, then die on SIGINT like a real child. */
    readonly untilAborted?: boolean;
  };
  /** The model id the alias probe reports; default `claude-sonnet-5-5`. */
  readonly probeId?: string;
  /** Reply for the alias probe, given its argv; overrides `probeId`. */
  readonly onProbe?: (args: readonly string[]) => SpawnResult;
  readonly onPath?: Readonly<Record<string, readonly string[]>>;
  readonly files?: Readonly<Record<string, string>>;
  /** Directory listings to return, by path. */
  readonly dirs?: Readonly<Record<string, readonly string[]>>;
  /** The environment `io.env` exposes (`EVAL_*` settings). */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Paths whose `readOptional` fails with a non-ENOENT error. */
  readonly unreadable?: readonly string[];
  /** Called before each write is recorded; throw to make that write fail. */
  readonly onWrite?: (path: string) => void;
  /** The answer to a confirm() question; default is no. */
  readonly confirm?: boolean;
  /** Reply for a spawned `gh` call, given its argv. */
  readonly onGh?: (args: readonly string[]) => SpawnResult;
  /** Reply for a spawned `git` call, given its argv; default is a version string. */
  readonly onGit?: (args: readonly string[]) => SpawnResult;
}

export interface FakeIo {
  readonly io: Io;
  readonly calls: Call[];
  readonly out: string[];
  readonly err: string[];
  readonly written: Map<string, string>;
  /** `copyDir` calls: the source, the destination, and which of `skipProbe`'s paths it would leave out. */
  readonly copies: { readonly src: string; readonly dest: string; readonly skipped: readonly string[] }[];
  /** Paths `remove` was called on. */
  readonly removed: string[];
  /** Cleanups registered with `onInterrupt` and not yet unregistered; call one to simulate Ctrl-C. */
  readonly interrupts: (() => void)[];
  /** Handlers registered with `onSigint` and not yet unregistered; call one to simulate SIGINT. */
  readonly stops: (() => void)[];
  readonly questions: string[];
}

export const fakeIo = (o: FakeIoOptions = {}): FakeIo => {
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const written = new Map<string, string>();
  const copies: FakeIo["copies"] = [];
  const removed: string[] = [];
  const interrupts: (() => void)[] = [];
  const stops: (() => void)[] = [];
  const questions: string[] = [];
  const files = new Map<string, string>(Object.entries(o.files ?? {}));
  let cliCount = 0;
  const onPath = o.onPath ?? { claude: ["/bin/claude"], git: ["/bin/git"] };
  const io: Io = {
    platform: o.platform ?? "darwin",
    cwd: o.cwd ?? "/",
    ...(o.env === undefined ? {} : { env: o.env }),
    now: () => new Date(o.now ?? "2026-01-02T03:04:05.000Z"),
    out: (t) => out.push(t),
    err: (t) => err.push(t),
    spawn: (command, args, options?: SpawnOptions) => {
      calls.push({ command, args, env: options?.env });
      if (command === "claude" && args[0] === "--version") {
        return Promise.resolve(
          spawned({ stdout: `${o.claudeVersion ?? "2.1.287"} (Claude Code)\n` }),
        );
      }
      // The alias probe (model-id.ts): `claude -p ... --model <name> --output-format json`; answers with `probeId`.
      if (command === "claude" && args[0] === "-p") {
        return Promise.resolve(
          o.onProbe?.(args) ?? spawned({ stdout: JSON.stringify({ modelUsage: { [o.probeId ?? "claude-sonnet-5-5"]: {} } }) }),
        );
      }
      if (command === "gh") {
        return Promise.resolve(o.onGh?.(args) ?? spawned());
      }
      if (command === "git") {
        return Promise.resolve(
          o.onGit?.(args) ?? spawned({ stdout: "git version 2.39.3\n" }),
        );
      }
      cliCount += 1;
      const reply = o.onCli?.(args, cliCount);
      const dir = args[args.indexOf("--output-dir") + 1];
      if (reply?.result !== undefined && dir !== undefined) {
        files.set(
          join(dir, reply.resultSubdir ?? "", "aggregate-result.json"),
          reply.result,
        );
      }
      if (reply?.untilAborted === true) {
        const sig = options?.signal;
        const died = spawned({ status: null, signal: "SIGINT" });
        return new Promise((resolve) => {
          if (sig?.aborted === true) resolve(died);
          else sig?.addEventListener("abort", () => { resolve(died); }, { once: true });
        });
      }
      const r = reply?.spawn ?? o.cliResult ?? spawned();
      options?.onStdout?.(r.stdout);
      options?.onStderr?.(r.stderr);
      return Promise.resolve(r);
    },
    findOnPath: (name) => onPath[name] ?? [],
    realpath: (p) => p,
    listDir: (p) => [
      ...(o.dirs?.[p] ?? []),
      ...[...files.keys()]
        .filter((f) => f.startsWith(`${p}/`))
        .map((f) => f.slice(p.length + 1).split("/")[0] ?? "")
        .filter((e) => e !== "" && e !== "aggregate-result.json"),
    ],
    readFile: (p) => files.get(p),
    readOptional: (p) => {
      if (o.unreadable?.includes(p) === true) return { kind: "error", message: "EACCES: permission denied" };
      const text = files.get(p);
      return text === undefined ? { kind: "missing" } : { kind: "ok", text };
    },
    writeFile: (p, t) => {
      o.onWrite?.(p);
      written.set(p, t);
    },
    mkTemp: (prefix) => `/tmp/${prefix}X1`,
    copyDir: (src, dest, skip) => {
      copies.push({
        src,
        dest,
        skipped: SKIP_PROBES.filter((p) => skip(p)),
      });
    },
    remove: (p) => {
      removed.push(p);
    },
    onInterrupt: (cleanup) => {
      interrupts.push(cleanup);
      return () => {
        interrupts.splice(interrupts.indexOf(cleanup), 1);
      };
    },
    onSigint: (handler) => {
      stops.push(handler);
      return () => {
        const i = stops.indexOf(handler);
        if (i >= 0) stops.splice(i, 1);
      };
    },
    home: "/home/u",
    confirm: (q) => {
      questions.push(q);
      return Promise.resolve(o.confirm ?? false);
    },
  };
  return { io, calls, out, err, written, copies, removed, interrupts, stops, questions };
};

/** Relative paths the fake `copyDir` asks each `skip` filter about. */
export const SKIP_PROBES: readonly string[] = [
  "skills/a/SKILL.md",
  ".git",
  "node_modules/x",
  "evals/results",
  "evals/results/run-1",
  "evals/c/case.yaml",
  "evals",
];

/** `v` unless it is undefined, which fails the test with a message instead of a non-null assertion. */
export const must = <T>(v: T | undefined, what = "value"): T => {
  if (v === undefined) throw new Error(`expected ${what} to be defined`);
  return v;
};

/** Walk a parsed JSON value by keys and indexes; undefined when any step is missing. */
export const at = (v: unknown, ...path: readonly (string | number)[]): unknown =>
  path.reduce<unknown>(
    (cur, k) => (typeof cur === "object" && cur !== null ? Reflect.get(cur, k) : undefined),
    v,
  );

/** Minimal valid `aggregate-result.json` text. */
export const resultJson = (over: Record<string, unknown> = {}): string =>
  resultJsonFor(["c"], over);

/** A valid result holding one passing case per name. */
export const resultJsonFor = (
  names: readonly string[],
  over: Record<string, unknown> = {},
): string =>
  JSON.stringify({
    schemaVersion: 1,
    partial: false,
    costUsd: 0.1,
    cases: names.map((name) => ({
      name,
      aggregates: {},
      arms: { with: [{ score: 1, error: null }], without: [] },
    })),
    ...over,
  });
