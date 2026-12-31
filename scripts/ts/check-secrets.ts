/**
 * Secret and system-string scan over the whole repository. This repo is public.
 *
 *   node check-secrets.ts                    every tracked file, as it is in the working tree
 *   node check-secrets.ts --commits A..B     also every line added by a commit in A..B
 *
 * Fails on a secret (private key block, provider token, bearer token, URL password, a long
 * literal assigned to a key/token/secret/password name) and on a string that names a person or
 * a machine (private-network hostname, carrier-grade NAT address, a home directory that is not a
 * placeholder, a non-reserved email). A report holds file, line and rule only, never the matched
 * value: CI logs are public too.
 *
 * A known false positive goes in `.secret-scan-allow` as `<rule> <path>` (see docs/contributing.md).
 * plugins/pii-cleanup's check-pii.ts stays the scanner for deny terms and the pre-commit hook;
 * its rules are not imported because they do not return the value a placeholder test needs.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";

const ALLOW_FILE = ".secret-scan-allow";

/** Names a committed file may use for a person or machine on purpose. */
const PLACEHOLDER_USER =
  /^(?:you|your-?name|me|user|username|name|example|runner|jdoe|jroe|alice|bob|nobody|dev|shared|x|u)$/i;
const RESERVED_EMAIL = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|test|invalid|example|localhost)$/i;
const PLACEHOLDER_HOST = /\.(?:tail0000|example)\.ts\.net$/i;
// The block itself and a fixed public resolver address inside it: constants, not a machine.
const PUBLIC_CGNAT = /^100\.(?:64\.0\.0|100\.100\.100)$/;

const isOwned = (name: string | undefined): boolean =>
  name !== undefined && /\p{L}/u.test(name) && !PLACEHOLDER_USER.test(name);
// A real secret mixes letters and digits; a long identifier or a `${VAR}` reference does not.
const looksRandom = (v: string | undefined): boolean => v !== undefined && /[A-Za-z]/.test(v) && /\d/.test(v);
// A URL password that is wholly a variable reference or a redaction marker: `$VAR`, `${var}`,
// `{{var}}`, `<password>`, `[redacted]`, `xxxx`, `****`, `***REDACTED***`. One that merely
// starts like one is a real password. A bare `$name` counts only in capitals, as environment
// variables are written: `$ecret9` is a password. (`$ALLCAPS9` cannot be told apart.)
const PLACEHOLDER_PASSWORD =
  /^(?:\$[A-Z_][A-Z0-9_]*|\$\{[\w.]+\}|\{\{?[\w.]+\}?\}|<[\w .-]+>|\[[\w .-]+\]|[xX]+|\*+|\*{2,}[\w-]+\*{2,})$/;

/**
 * [rule, pattern, keep]. `keep` sees the match and its first group and returns false for a
 * placeholder. Quantifiers are bounded, so a long single line stays linear.
 */
const RULES: readonly (readonly [string, RegExp, (m: string, g1: string | undefined) => boolean])[] = [
  ["private-key", /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/g, () => true],
  ["aws-key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, () => true],
  ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_\w{22,255})/g, () => true],
  ["api-key", /\b(?:sk|rk|pk)-[A-Za-z0-9_-]{20,255}/g, (m) => looksRandom(m)],
  ["slack-token", /\bxox[abposr]-[A-Za-z0-9-]{10,255}/g, () => true],
  ["google-key", /\bAIza[0-9A-Za-z_-]{35}/g, () => true],
  ["gitlab-token", /\bglpat-[A-Za-z0-9_-]{20,255}/g, () => true],
  ["npm-token", /\bnpm_[A-Za-z0-9]{36}\b/g, () => true],
  ["network-key", /\btskey-[a-z]{1,20}-[A-Za-z0-9-]{10,255}/g, () => true],
  ["jwt", /\beyJ[A-Za-z0-9_-]{10,2000}\.eyJ[A-Za-z0-9_-]{10,4000}\.[A-Za-z0-9_-]{10,2000}/g, () => true],
  ["bearer-token", /\bBearer\s{1,3}([A-Za-z0-9._~+/-]{20,2000})/g, (_m, v) => looksRandom(v)],
  ["url-password", /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/:@"'`]{1,100}:([^\s/@"'`]{3,200})@/gi, (_m, v) => !PLACEHOLDER_PASSWORD.test(v ?? "")],
  [
    "secret-assignment",
    /(?:api[_-]?key|token|secret|passwd|password|credential)\w{0,20}["']?\s{0,3}[:=]\s{0,3}["']([A-Za-z0-9+/_.=-]{20,200})["']/gi,
    (_m, v) => looksRandom(v),
  ],
  ["private-host", /\b[a-z0-9-]{1,63}\.[a-z0-9-]{1,63}\.ts\.net\b/gi, (m) => !PLACEHOLDER_HOST.test(m)],
  // 100.64.0.0/10. Not part of a longer dotted number (a version string).
  [
    "cgnat-ip",
    /(?<![\d.])100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}(?!\.?\d)/g,
    (m) => !PUBLIC_CGNAT.test(m),
  ],
  ["home-dir", /(?<![\w.-])\/(?:Users|home)\/([\p{L}\p{M}\p{N}_.-]{1,100})/gu, (_m, n) => isOwned(n)],
  ["home-dir", /\b[A-Za-z]:\\{1,2}Users\\{1,2}([^\\\s"'`]{1,100})/g, (_m, n) => isOwned(n)],
  // Claude Code names a project directory after its path: `-Users-<name>-<dir>`.
  ["home-dir", /(?<!\w)-(?:Users|home)-([A-Za-z0-9_.]{1,100})/g, (_m, n) => isOwned(n)],
  // The final label must be alphabetic: `pkg@1.2.3` is a version, not an address. `git@` is ssh.
  [
    "email",
    /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,10}/g,
    (m) =>
      /\.[a-z]{2,}$/i.test(m) &&
      !RESERVED_EMAIL.test(m) &&
      !/^(?:git|no-?reply|jdoe|jroe|me|user|you)@/i.test(m) &&
      !/@users\.noreply\.github\.com$/i.test(m),
  ],
];

export type Hit = { readonly rule: string; readonly line: number };

/** Where `text` holds a secret or system string, as rule and 1-based line only. */
export const findSecrets = (text: string): Hit[] => {
  // Offset of each line's first character, found once: a file with many matches stays linear.
  const starts = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  const lineOf = (index: number): number => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] ?? 0) <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const hits = new Map<string, Hit>();
  for (const [rule, re, keep] of RULES) {
    for (const m of text.matchAll(re)) {
      if (!keep(m[0], m[1])) continue;
      const line = lineOf(m.index);
      hits.set(`${rule}:${String(line)}`, { rule, line });
    }
  }
  return [...hits.values()].sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
};

/**
 * `<rule> <path>` lines; `*` allows every rule in that file. Returns "rule path" keys.
 * A comment is a whole line that starts with `#`. There are no trailing comments: a path may
 * hold a `#`, with or without a space before it, and no delimiter could tell that from a note.
 */
export const parseAllow = (text: string): ReadonlySet<string> =>
  new Set(
    text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "" && !l.startsWith("#"))
      .map((l) => l.replace(/\s+/, " ")),
  );

const allowed = (allow: ReadonlySet<string>, rule: string, file: string): boolean =>
  allow.has(`${rule} ${file}`) || allow.has(`* ${file}`);

export type Added = { readonly commit: string; readonly file: string; readonly line: number; readonly text: string };

/**
 * The path on a patch's `+++ ` line as `git ls-files` names it. Git wraps a path with unusual
 * bytes in quotes with C escapes (octal for non-ASCII), and ends an unquoted path that holds a
 * space with a tab.
 */
const patchPath = (raw: string): string => unquote(raw.replace(/\t$/, "")).replace(/^b\//, "");

/** A path as git prints it outside `-z`: unusual bytes are quoted with C escapes. */
const unquote = (raw: string): string => {
  let path = raw;
  if (path.startsWith('"') && path.endsWith('"') && path.length >= 2) {
    const named: Readonly<Record<string, number>> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13 };
    const bytes: number[] = [];
    // By code point, not UTF-16 unit: half of a surrogate pair does not encode. The bytes are
    // joined again below, so splitting a multi-code-point emoji here loses nothing.
    const body = Array.from(path.slice(1, -1));
    for (let i = 0; i < body.length; i++) {
      const ch = body[i] ?? "";
      if (ch !== "\\") {
        bytes.push(...Buffer.from(ch));
        continue;
      }
      const octal = /^[0-7]{3}/.exec(body.slice(i + 1, i + 4).join(""));
      const next = body[i + 1] ?? "";
      if (octal) {
        bytes.push(Number.parseInt(octal[0], 8));
        i += 3;
      } else {
        bytes.push(...(next in named ? [named[next] ?? 0] : Buffer.from(next)));
        i += 1;
      }
    }
    path = Buffer.from(bytes).toString("utf8");
  }
  return path;
};

export type Changed = { readonly commit: string; readonly path: string };

/**
 * Each path the commits change, with the newest commit that touches it, from
 * `git log --name-only --format=%x00%H`. Not `-z`: there a path and a commit id look alike,
 * while here a quoted path can never start a line with a NUL.
 */
export const changedPaths = (log: string): Changed[] => {
  const out = new Map<string, Changed>();
  let commit = "";
  for (const l of log.split("\n")) {
    if (l.startsWith("\0")) commit = l.slice(1, 8);
    else if (l !== "" && !out.has(unquote(l))) out.set(unquote(l), { commit, path: unquote(l) });
  }
  return [...out.values()];
};

/** The lines each commit adds, from `git log -p -U0 --format=%x00%H`. */
export const addedLines = (log: string): Added[] => {
  const out: Added[] = [];
  let commit = "";
  let file = "";
  let line = 0;
  let inHunk = false;
  for (const l of log.split("\n")) {
    if (l.startsWith("\0")) {
      commit = l.slice(1, 8);
      inHunk = false;
    } else if (l.startsWith("diff --git ")) inHunk = false;
    else if (!inHunk && l.startsWith("+++ ")) file = patchPath(l.slice(4));
    else if (l.startsWith("@@ ")) {
      line = Number(/\+(\d+)/.exec(l)?.[1] ?? "0");
      inHunk = true;
    } else if (inHunk && l.startsWith("+")) out.push({ commit, file, line: line++, text: l.slice(1) });
    // -U0 asks for no context, but diff.interHunkContext can fuse hunks and print some.
    else if (inHunk && l.startsWith(" ")) line++;
  }
  return out;
};

/**
 * Adjacent added lines of one file in one commit, joined: a value split across lines (a name
 * on one, its literal on the next) is then seen whole. `line` is the block's first line.
 */
export const addedBlocks = (lines: readonly Added[]): Added[] => {
  const out: Added[] = [];
  let count = 0;
  for (const a of lines) {
    const last = out.at(-1);
    if (last?.commit === a.commit && last.file === a.file && last.line + count === a.line) {
      out[out.length - 1] = { ...last, text: `${last.text}\n${a.text}` };
      count++;
    } else {
      out.push(a);
      count = 1;
    }
  }
  return out;
};

/** The rule a path is reported under when it could act on a CI log. */
const UNSAFE_PATH = "unsafe-path";

const USAGE = `Usage: check-secrets.ts [-h|--help] [--commits <range>]

Fail when a tracked file holds a secret (private key, provider token, bearer token, URL
password, long literal assigned to a key/token/secret/password name) or a system string
(private-network hostname, 100.64.0.0/10 address, /Users/<name> or /home/<name> with a real
name, non-reserved email).
--commits A..B also scans every line a commit in that range adds, so a value added and
removed again inside one pull request is still reported. Merge commits are not expanded.
Allow a false positive with a "<rule> <path>" line in ${ALLOW_FILE} ("*" for every rule).
Prints file:line: rule. Never prints a matched value.
A path that itself matches a rule, or that could act on a CI log (rule "${UNSAFE_PATH}":
control or format characters, "::" or "##["), is reported as "(name)" and never printed; find
a withheld tracked file with "git ls-files -s | grep <blob id>", one in a commit with
"git show --stat <commit>".
Exit codes: 0 clean, 1 something found, 2 bad arguments, no file to scan, an empty range, or a file or
git that could not be read (the scan is then incomplete).
`;

/** A failure whose message is safe to print: it never holds file or patch content. */
class ScanError extends Error {}

// Git's own stderr is not passed through either: it would reach the public log unfiltered.
const execGit = (args: readonly string[]): string =>
  execFileSync("git", [...args], { encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });

/**
 * Git's output for `args`. When git fails, Node's error carries whatever git had already
 * printed (for `log -p`, patch text that can hold the very values this scan hides) and an
 * uncaught error is printed whole. So the original error is dropped, not wrapped.
 */
export const gitText = (args: readonly string[], exec: (args: readonly string[]) => string = execGit): string => {
  try {
    return exec(args);
  } catch {
    throw new ScanError(`git ${args[0] ?? ""} failed`);
  }
};

export type Deps = {
  readonly files: () => readonly string[];
  /** The file's bytes. Throws with `code: "ENOENT"` when it is tracked but not on disk. */
  readonly read: (file: string) => Buffer;
  readonly log: (range: string) => string;
  /** Every path a commit in the range adds, changes or deletes (renames as both). */
  readonly names: (range: string) => readonly Changed[];
  /** The id the index holds for each tracked path: what `git ls-files -s` prints. */
  readonly ids: () => ReadonlyMap<string, string>;
};

// Git calls a file binary when a NUL is among its first 8000 bytes; later NULs do not count.
const BINARY_WINDOW = 8000;
const errorCode = (e: unknown): string =>
  typeof e === "object" && e !== null && "code" in e && typeof e.code === "string" ? e.code : "error";

const real: Deps = {
  files: () =>
    gitText(["ls-files", "-z"])
      .split("\0")
      .filter((f) => f !== ""),
  // A symlink is read as its link text, which is what git stores; it is never followed.
  // A directory is a submodule entry: its files belong to another repository.
  read: (f) => {
    const stat = lstatSync(f);
    if (stat.isSymbolicLink()) return Buffer.from(readlinkSync(f));
    return stat.isDirectory() ? Buffer.alloc(0) : readFileSync(f);
  },
  // ponytail: a merge commit's own changes are skipped (git log shows no diff for it); the
  // tree scan still sees whatever of them survives. Add --diff-merges if that gap matters.
  log: (range) => gitText(["log", "-p", "-U0", "--no-color", "--no-ext-diff", "--format=%x00%H", range, "--"]),
  // Not taken from the patch: an empty or binary file, or a pure rename, has no hunk there.
  names: (range) => changedPaths(gitText(["log", "--name-only", "--no-renames", "--format=%x00%H", range, "--"])),
  // Each entry is "<mode> <id> <stage>\t<path>".
  ids: () =>
    new Map(
      gitText(["ls-files", "-s", "-z"])
        .split("\0")
        .filter((e) => e !== "")
        .map((e) => [e.slice(e.indexOf("\t") + 1), e.split(" ")[1] ?? ""]),
    ),
};

/**
 * How a path, or any other caller-supplied string, is printed. A path is content too: one
 * that matches a rule, or that could be read as a log command or hide text (control, format
 * or line-separator characters, "::" or "##[" anywhere), is never printed. `label` says
 * what is meant instead.
 */
const UNSAFE_NAME = /::|##\[|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
export const printable = (text: string, label: string): string =>
  findSecrets(text).length > 0 || UNSAFE_NAME.test(text) ? `(${label})` : text;

// An "@" in a path is common (a 2x image asset, a versioned package archive) and such a path cannot be
// allowlisted without the allow file then holding it, so a path is not held to this rule.
const NOT_FOR_NAMES = new Set(["email"]);
const nameHits = (path: string): Hit[] => [
  ...findSecrets(path).filter((h) => !NOT_FOR_NAMES.has(h.rule)),
  ...(UNSAFE_NAME.test(path) ? [{ rule: UNSAFE_PATH, line: 1 }] : []),
];

// The allow file's lines with the path column blanked where it names a known file, keeping
// line numbers. Any other text there is still scanned, and so is a line whose first word is
// not a rule: it allows nothing, so it has no path to excuse.
const ALLOW_RULES: ReadonlySet<string> = new Set(["*", UNSAFE_PATH, ...RULES.map(([rule]) => rule)]);
const withoutKnownPaths = (text: string, known: ReadonlySet<string>): string =>
  text.replace(/^(\S+[ \t]+)(.+)$/gmu, (line, rule: string, path: string) =>
    ALLOW_RULES.has(rule.trim()) && known.has(path.trim()) ? rule : line,
  );

// A..B or A...B with a revision on both sides. An empty side is what a CI variable that did
// not expand leaves behind, and git reads ".." as an empty range, not as an error.
const RANGE = /^[^\s.-][^\s]*?\.{2,3}[^\s.][^\s]*$/u;

export function main(argv: readonly string[], out: (s: string) => void, deps: Deps = real): number {
  try {
    return scan(argv, out, deps);
  } catch (e) {
    // Only a ScanError's message is known to be free of file and patch content.
    out(`check-secrets: ${e instanceof ScanError ? e.message : "unexpected failure"}`);
    return 2;
  }
}

function scan(argv: readonly string[], out: (s: string) => void, deps: Deps): number {
  // Only as the sole argument: "--commits --help" is a bad range, not a clean scan.
  if (argv.length === 1 && (argv[0] === "-h" || argv[0] === "--help")) {
    out(USAGE);
    return 0;
  }
  const range = argv[0] === "--commits" ? argv[1] : undefined;
  if (argv.length > 0 && (range === undefined || !RANGE.test(range) || argv.length > 2)) {
    out(USAGE);
    return 2;
  }
  const files = deps.files();
  if (files.length === 0) {
    out("no tracked files; refusing to pass on an empty set");
    return 2;
  }
  let unreadable = 0;
  // The file's bytes, or undefined when it is not on disk. Any other failure is reported and
  // fails the run: a file that could not be read was not scanned.
  const read = (file: string, shown = file): Buffer | undefined => {
    try {
      return deps.read(file);
    } catch (e) {
      if (errorCode(e) === "ENOENT") return undefined;
      unreadable++;
      out(`${shown}: cannot be read (${errorCode(e)})`);
      return undefined;
    }
  };
  // No allowlist: nothing is allowed.
  const allow = parseAllow(read(ALLOW_FILE)?.toString("utf8") ?? "");
  let hits = 0;
  const report = (where: string, file: string, found: readonly Hit[], firstLine = 1): void => {
    for (const h of found) {
      if (allowed(allow, h.rule, file)) continue;
      hits++;
      out(`${where}:${String(firstLine + h.line - 1)}: ${h.rule}`);
    }
  };
  // A finding in a path itself is reported at "<shown> (name)", with no line number.
  const reportName = (shown: string, file: string): void => {
    for (const h of nameHits(file)) {
      if (allowed(allow, h.rule, file)) continue;
      hits++;
      out(`${shown} (name): ${h.rule}`);
    }
  };
  const tracked = new Set(files);
  // A withheld name is replaced by the id the index holds for the file, so it can be found
  // with `git ls-files -s | grep <id>`. Not a hash of the bytes on disk: line-ending
  // conversion, an unstaged edit or a SHA-256 repository each make that a different id.
  const ids = deps.ids();
  for (const f of files) {
    const id = ids.get(f)?.slice(0, 12);
    const shown = printable(f, id === undefined ? "a tracked file, name withheld" : `tracked file with blob ${id}, name withheld`);
    // Undefined: tracked but deleted from the working tree, so nothing there to leak.
    const bytes = read(f, shown);
    reportName(shown, f);
    if (bytes === undefined || bytes.subarray(0, BINARY_WINDOW).includes(0)) continue;
    let text = bytes.toString("utf8");
    // The allow file names paths, and a path may match a rule (it is reported above, under
    // its own name). Only the path of a tracked file is blanked, so nothing else hides here.
    if (f === ALLOW_FILE) text = withoutKnownPaths(text, tracked);
    report(shown, f, findSecrets(text));
  }
  if (range !== undefined) {
    const log = deps.log(range);
    // Each commit prints a NUL-led header even when it changes nothing. None at all means the
    // range is empty or reversed: nothing was scanned, which must not read as clean.
    if (!/^\0/mu.test(log)) throw new ScanError("the commit range holds no commits, so nothing was scanned");
    const names = deps.names(range);
    for (const n of names) reportName(`${n.commit} (a path in this commit, name withheld)`, n.path);
    const known = new Set([...tracked, ...names.map((n) => n.path)]);
    for (const a of addedBlocks(addedLines(log))) {
      const text = a.file === ALLOW_FILE ? withoutKnownPaths(a.text, known) : a.text;
      report(`${a.commit} ${printable(a.file, "a file in this commit, name withheld")}`, a.file, findSecrets(text), a.line);
    }
  }
  const scope = `${String(files.length)} files${range === undefined ? "" : ` and commits ${printable(range, "the given range")}`}`;
  if (unreadable > 0) {
    out(`${String(unreadable)} file${unreadable === 1 ? "" : "s"} could not be read, so the scan is incomplete.`);
    return 2;
  }
  if (hits > 0) {
    out(`${String(hits)} hit${hits === 1 ? "" : "s"} in ${scope}. Remove the value (and rotate a real secret),`);
    out(`or allow a false positive in ${ALLOW_FILE}: see docs/contributing.md#secret-scan`);
    return 1;
  }
  out(`✓ no secrets or system strings in ${scope}`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), console.log);
