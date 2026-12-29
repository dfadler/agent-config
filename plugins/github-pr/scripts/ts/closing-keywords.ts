// Lists every GitHub closing keyword that sits directly before an issue or PR
// reference in a PR title, body or commit message, so a merge closes only what
// the author named in --closes. Node builtins only.
// Keywords and reference forms:
// https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue
//
// Usage: node <plugin>/scripts/ts/closing-keywords.ts [-h|--help] [--closes <refs>] <file|->
// Exit codes: 0 every match is intended, 1 an unintended match, 2 bad usage.
import { readFileSync } from "node:fs";

export const USAGE = `Usage: node <plugin>/scripts/ts/closing-keywords.ts [-h|--help] [--closes <refs>] <file|->

List each closing keyword (close, fix, resolve and their -s/-d forms) directly
before #N, OWNER/REPO#N or an issue/PR URL in the file, or in stdin with "-".
--closes takes the references the merge should close, comma-separated:
12, #12 or octo-org/octo-repo#12. Exit 1 when a match is not in that list.

  git log --format=%B origin/main..HEAD | node plugins/github-pr/scripts/ts/closing-keywords.ts -

<plugin> is this plugin's folder: plugins/github-pr in the repository, or the
plugin root where it is installed.
`;

export interface Match {
  readonly line: number;
  readonly keyword: string;
  /** Normalized: `#12`, or `owner/repo#12` in lower case (a URL becomes this form). */
  readonly ref: string;
}

/*
 * Two choices made out of caution, where the docs page is silent:
 * - A full issue or PR URL after the keyword is matched like `#N`.
 * - Text inside code spans and fences is matched too. A commit message is not
 *   Markdown, so backticks there shield nothing.
 * The words before the keyword are never read: "does not close #12" matches.
 */
const REF = String.raw`https?://github\.com/([\w.-]+/[\w.-]+)/(?:issues|pull)/(\d+)|([\w.-]+/[\w.-]+)?#(\d+)`;
const CLOSING = new RegExp(String.raw`\b(close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:${REF})\b`, "gi");
const INTENDED = new RegExp(`^(?:${REF}|(\\d+))$`, "i");

const norm = (repo: string | undefined, n: string | undefined): string => `${(repo ?? "").toLowerCase()}#${n ?? ""}`;

export const findClosing = (text: string): Match[] =>
  [...text.matchAll(CLOSING)].map((m) => ({
    line: text.slice(0, m.index).split("\n").length,
    keyword: m[1] ?? "",
    ref: norm(m[2] ?? m[4], m[3] ?? m[5]),
  }));

/** Parses a --closes value; null when an entry is not a reference. */
export const parseCloses = (value: string): Set<string> | null => {
  const refs = value.split(",").map((s) => INTENDED.exec(s.trim()));
  return refs.every((m) => m !== null) ? new Set(refs.map((m) => norm(m[1] ?? m[3], m[2] ?? m[4] ?? m[5]))) : null;
};

/** Reads a path, or stdin for "-". Injected so tests need no files. */
export type Read = (path: string) => string;
export const realRead: Read = (path) => readFileSync(path === "-" ? 0 : path, "utf8");

export const main = (argv: readonly string[], read: Read = realRead): { code: number; out: string; err: string } => {
  if (argv.includes("-h") || argv.includes("--help")) return { code: 0, out: USAGE, err: "" };
  const bad = (why: string) => ({ code: 2, out: "", err: `closing-keywords: ${why}\n${USAGE}` });
  const at = argv.indexOf("--closes");
  const closes = at < 0 ? new Set<string>() : parseCloses(argv[at + 1] ?? "");
  if (closes === null) return bad("--closes needs references such as 12, #12 or octo-org/octo-repo#12");
  const rest = at < 0 ? argv : argv.filter((_, i) => i !== at && i !== at + 1);
  const [path] = rest;
  if (path === undefined || rest.length !== 1 || (path !== "-" && path.startsWith("-"))) return bad("expected one file, or - for stdin");
  let text: string;
  try {
    text = read(path);
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e));
  }
  const found = findClosing(text).map((m) => ({ ...m, ok: closes.has(m.ref) }));
  const out = found.map((m) => `${String(m.line)}: ${m.keyword} ${m.ref} (${m.ok ? "intended" : "NOT intended"})\n`).join("");
  const stray = found.filter((m) => !m.ok).length;
  if (stray === 0) return { code: 0, out, err: "" };
  return {
    code: 1, out,
    err: `closing-keywords: ${String(stray)} reference(s) would close on merge. Rephrase ("leaves PR N open") or add to --closes.\n`,
  };
};

if (import.meta.main) {
  const r = main(process.argv.slice(2));
  process.stdout.write(r.out);
  process.stderr.write(r.err);
  process.exitCode = r.code;
}
