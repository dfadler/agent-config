// MCP server (stdio) that gives the delegated agent read-only listing and
// plain-text search, confined to one folder. Bare mode has no Grep or Glob, so
// server.ts hands this to the child with --mcp-config.
//
//   node search.ts <root> [excluded file ...]
//
// Confinement: every path is resolved with realpath and must be the root or
// inside it, and the walk never follows symlinks. Excluded files (the gateway
// settings file) are never listed or searched, since the child's Read deny rule
// does not cover MCP tools. Search is a literal substring match: a
// model-supplied regular expression could hang the server.
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { fileId, statId } from "./folders.ts";
import { attempt, failure, serve, text, type Json, type Server, type Tool } from "./mcp.ts";

// Folders that hold copies, dependencies or caches, never the project's own files.
const SKIP_DIRS = new Set([".git", "node_modules", ".venv", "__pycache__"]);
const skipDir = (dir: string, name: string): boolean =>
  SKIP_DIRS.has(name) || (name === "worktrees" && basename(dir) === ".claude");

const MAX_MS = 15000;
const MAX_HITS = 200;
const MAX_BYTES = 1024 * 1024;
const MAX_LINE = 300;
export const DEFAULT_MAX_FILES = 20000;

const real = (p: string): string | undefined => {
  try {
    return realpathSync(p);
  } catch {
    return undefined;
  }
};

export interface SearchOptions {
  readonly root: string;
  readonly excluded?: readonly string[];
  /** Which folder `root` named when the launcher checked it (`fileId`). */
  readonly rootId?: string;
  readonly maxFiles?: number;
  readonly now?: () => number;
}

export interface Search {
  readonly listFiles: (args: Json) => string;
  readonly search: (args: Json) => string;
}

/** Listing and search confined to `root`. Both throw an Error to refuse a request. */
export const createSearch = (options: SearchOptions): Search => {
  const root = realpathSync(options.root);
  /*
   * The launcher checked one folder. If the path named another by the time this
   * server started (a rename and a link in its place), serve nothing: the check
   * was for the first.
   */
  const replaced =
    options.rootId !== undefined && (root !== options.root || fileId(root) !== options.rootId);
  // By file identity, not path text, and read afresh: a rewritten file is a new one.
  const excludedIds = (): ReadonlySet<string | undefined> =>
    new Set((options.excluded ?? []).map(fileId).filter((id) => id !== undefined));
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const now = options.now ?? Date.now;
  // Never let a partial result pass for a complete one.
  const incomplete = `[INCOMPLETE: stopped at ${String(maxFiles)} files; other files were not looked at. Pass a subfolder as path.]`;

  /** The real path of `path` (relative to the root); throws if it leaves the root. */
  const inside = (path: unknown): string => {
    if (replaced) throw new Error("the working folder was replaced after it was checked");
    if (path !== undefined && typeof path !== "string") throw new Error("path must be a string");
    const shown = path ?? ".";
    const target = real(join(root, shown));
    if (target === undefined) throw new Error(`not found: ${shown}`);
    if (target !== root && !target.startsWith(root + sep)) {
      throw new Error(`outside the working folder: ${shown}`);
    }
    return target;
  };

  /*
   * Files under `start`, nearest folders first, so one huge folder cannot crowd
   * out the rest. Symlinks are skipped, not followed. `capped` says the list is
   * incomplete; `unread` lists folders that could not be opened.
   */
  const walk = (
    start: string,
    started: number,
  ): {
    readonly files: readonly string[];
    readonly capped: boolean;
    readonly unread: readonly string[];
    /** The time budget ran out with folders still unlisted. */
    readonly late: boolean;
  } => {
    const excluded = excludedIds();
    const isExcluded = (p: string): boolean => excluded.size > 0 && excluded.has(fileId(p));
    const unread: string[] = [];
    const stats = statSync(start);
    if (!stats.isDirectory()) {
      // A pipe or device never ends: reading one would hang the server.
      if (!stats.isFile()) throw new Error(`not a regular file: ${rel(start)}`);
      return { files: isExcluded(start) ? [] : [start], capped: false, unread, late: false };
    }
    const files: string[] = [];
    const queue = [start];
    // The queue and the two lists are filled in place: the walk stops early at a cap or the deadline.
    for (;;) {
      const dir = queue.shift();
      if (dir === undefined) break;
      if (expired(started)) return { files, capped: false, unread, late: true };
      const entries = attempt(() => readdirSync(dir, { withFileTypes: true }));
      if (entries === undefined) {
        unread.push(dir);
        continue;
      }
      for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        const full = join(dir, e.name);
        if (e.isSymbolicLink() || isExcluded(full)) continue;
        if (e.isDirectory()) {
          if (!skipDir(dir, e.name)) queue.push(full);
        } else if (e.isFile()) {
          if (files.length >= maxFiles) return { files, capped: true, unread, late: false };
          files.push(full);
        }
      }
    }
    return { files, capped: false, unread, late: false };
  };

  const expired = (started: number): boolean => now() - started > MAX_MS;
  const lateListing = `[INCOMPLETE: stopped after ${String(MAX_MS / 1000)}s listing folders; some were not looked at. Pass a subfolder as path.]`;

  const rel = (f: string): string => relative(root, f) || ".";

  /*
   * The text of a file the walk listed, or undefined when it is too big. The
   * checks are made on the opened file, so one swapped in since the walk (a
   * link, a pipe, the excluded file) is not read.
   */
  const contents = (file: string, excluded: ReadonlySet<string | undefined>): string | undefined => {
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const s = fstatSync(fd, { bigint: true });
      if (!s.isFile() || excluded.has(statId(s)) || s.size > BigInt(MAX_BYTES)) return undefined;
      return readFileSync(fd, "utf8");
    } finally {
      closeSync(fd);
    }
  };

  const skipNote = (skipped: readonly string[]): readonly string[] =>
    skipped.length === 0
      ? []
      : [
          `[SKIPPED: ${String(skipped.length)} not searched (over 1 MiB, binary or unreadable): ` +
            `${skipped.slice(0, 5).map(rel).join(", ")}${skipped.length > 5 ? ", ..." : ""}]`,
        ];

  const listFiles = (args: Json): string => {
    const { files, capped, unread, late } = walk(inside(args["path"]), now());
    return [
      files.map(rel).join("\n") || "no files",
      ...(capped ? [incomplete] : []),
      ...(late ? [lateListing] : []),
      ...skipNote(unread),
    ].join("\n");
  };

  const search = (args: Json): string => {
    const pattern = args["pattern"];
    if (typeof pattern !== "string" || pattern === "") {
      throw new Error("pattern must be a non-empty string");
    }
    const ignoreCase = args["ignore_case"] === true;
    const needle = ignoreCase ? pattern.toLowerCase() : pattern;
    const start = inside(args["path"]);
    const started = now();
    const { files, capped, unread, late } = walk(start, started);
    const skipped = [...unread];
    const hits: string[] = [];
    const notes = [...(capped ? [incomplete] : []), ...(late ? [lateListing] : [])];
    const excluded = excludedIds();
    scan: for (const [n, file] of files.entries()) {
      if (expired(started)) {
        notes.push(
          `[INCOMPLETE: stopped after ${String(MAX_MS / 1000)}s, ${String(n)} of ${String(files.length)} files searched. Pass a subfolder as path.]`,
        );
        break;
      }
      const body = attempt(() => contents(file, excluded));
      // Too big, unreadable or binary.
      if (body === undefined || body.includes("\0")) {
        skipped.push(file);
        continue;
      }
      for (const [i, line] of body.split("\n").entries()) {
        if (!(ignoreCase ? line.toLowerCase() : line).includes(needle)) continue;
        hits.push(`${rel(file)}:${String(i + 1)}: ${line.slice(0, MAX_LINE)}`);
        if (hits.length >= MAX_HITS) {
          notes.push(
            `[INCOMPLETE: stopped at ${String(MAX_HITS)} matches; narrow the pattern or path.]`,
          );
          break scan;
        }
      }
    }
    return [hits.join("\n") || "no matches", ...notes, ...skipNote(skipped)].join("\n");
  };

  return { listFiles, search };
};

const PATH_ARG = {
  type: "string",
  description:
    "File or folder to look in, relative to the working folder. Default: the whole working folder.",
};

export const TOOLS: readonly Tool[] = [
  {
    name: "list_files",
    description:
      "List the files under the working folder (or a subfolder), one relative path per line. " +
      "Skips symlinks, .git, node_modules, .venv, __pycache__ and .claude/worktrees. " +
      "A line starting [INCOMPLETE means the list was cut short; [SKIPPED names folders " +
      "that could not be read.",
    inputSchema: { type: "object", properties: { path: PATH_ARG } },
  },
  {
    name: "search",
    description:
      "Find lines containing a piece of text in files under the working folder. Plain text, " +
      "not a regular expression. Returns file:line: text. A line starting [INCOMPLETE means " +
      "not every file was searched: narrow the path and search again before concluding " +
      "anything is absent. A line starting [SKIPPED names files that were not looked in.",
    inputSchema: {
      type: "object",
      required: ["pattern"],
      properties: {
        pattern: { type: "string", description: "The exact text to look for." },
        path: PATH_ARG,
        ignore_case: { type: "boolean", description: "Match regardless of letter case." },
      },
    },
  },
];

export const searchServer = (options: SearchOptions): Server => {
  const s = createSearch(options);
  return {
    name: "cwdsearch",
    tools: TOOLS,
    call: (name, args) => {
      try {
        return text(name === "list_files" ? s.listFiles(args) : s.search(args));
      } catch (e) {
        return failure(`search failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
};

if (import.meta.main) {
  const [root, ...excluded] = process.argv.slice(2);
  if (root === undefined) {
    process.stderr.write("usage: node search.ts <root> [excluded file ...]\n");
    process.exit(2);
  }
  const cap = Number(process.env["SEARCH_MAX_FILES"]);
  const rootId = process.env["SEARCH_ROOT_ID"];
  serve(
    searchServer({
      root,
      excluded,
      ...(rootId ? { rootId } : {}),
      ...(cap > 0 ? { maxFiles: cap } : {}),
    }),
  );
}
