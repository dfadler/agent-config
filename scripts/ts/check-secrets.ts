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
  ["url-password", /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/:@"'`]{1,100}:([^\s/@"'`]{3,200})@/gi, (_m, v) => !/^[$<{*x]/i.test(v ?? "")],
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
  const hits = new Map<string, Hit>();
  for (const [rule, re, keep] of RULES) {
    for (const m of text.matchAll(re)) {
      if (!keep(m[0], m[1])) continue;
      const line = text.slice(0, m.index).split("\n").length;
      hits.set(`${rule}:${String(line)}`, { rule, line });
    }
  }
  return [...hits.values()].sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
};

/** `<rule> <path>` lines; `*` allows every rule in that file. Returns "rule path" keys. */
export const parseAllow = (text: string): ReadonlySet<string> =>
  new Set(
    text
      .split("\n")
      .map((l) => l.replace(/#.*$/, "").trim())
      .filter((l) => l !== "")
      .map((l) => l.replace(/\s+/, " ")),
  );

const allowed = (allow: ReadonlySet<string>, rule: string, file: string): boolean =>
  allow.has(`${rule} ${file}`) || allow.has(`* ${file}`);

export type Added = { readonly commit: string; readonly file: string; readonly line: number; readonly text: string };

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
    else if (!inHunk && l.startsWith("+++ ")) file = l.slice(4).replace(/^b\//, "");
    else if (l.startsWith("@@ ")) {
      line = Number(/\+(\d+)/.exec(l)?.[1] ?? "0");
      inHunk = true;
    } else if (inHunk && l.startsWith("+")) out.push({ commit, file, line: line++, text: l.slice(1) });
  }
  return out;
};

const USAGE = `Usage: check-secrets.ts [-h|--help] [--commits <range>]

Fail when a tracked file holds a secret (private key, provider token, bearer token, URL
password, long literal assigned to a key/token/secret/password name) or a system string
(private-network hostname, 100.64.0.0/10 address, /Users/<name> or /home/<name> with a real
name, non-reserved email).
--commits A..B also scans every line a commit in that range adds, so a value added and
removed again inside one pull request is still reported. Merge commits are not expanded.
Allow a false positive with a "<rule> <path>" line in ${ALLOW_FILE} ("*" for every rule).
Prints file:line: rule. Never prints a matched value.
Exit codes: 0 clean, 1 something found, 2 bad arguments or no file to scan.
`;

const git = (args: readonly string[]): string =>
  execFileSync("git", [...args], { encoding: "utf8", maxBuffer: 1 << 30 });

export type Deps = {
  readonly files: () => readonly string[];
  readonly read: (file: string) => string;
  readonly log: (range: string) => string;
};

const real: Deps = {
  files: () =>
    git(["ls-files", "-z"])
      .split("\0")
      .filter((f) => f !== ""),
  // A symlink is read as its link text, which is what git stores; it is never followed.
  read: (f) => (lstatSync(f).isSymbolicLink() ? readlinkSync(f) : readFileSync(f, "utf8")),
  // ponytail: a merge commit's own changes are skipped (git log shows no diff for it); the
  // tree scan still sees whatever of them survives. Add --diff-merges if that gap matters.
  log: (range) => git(["log", "-p", "-U0", "--no-color", "--no-ext-diff", "--format=%x00%H", range, "--"]),
};

export function main(argv: readonly string[], out: (s: string) => void, deps: Deps = real): number {
  if (argv.includes("-h") || argv.includes("--help")) {
    out(USAGE);
    return 0;
  }
  const range = argv[0] === "--commits" ? argv[1] : undefined;
  if (argv.length > 0 && (range === undefined || range.startsWith("-") || argv.length > 2)) {
    out(USAGE);
    return 2;
  }
  const files = deps.files();
  if (files.length === 0) {
    out("no tracked files; refusing to pass on an empty set");
    return 2;
  }
  let allowText = "";
  try {
    allowText = deps.read(ALLOW_FILE);
  } catch {
    // No allowlist: nothing is allowed.
  }
  const allow = parseAllow(allowText);
  let hits = 0;
  const report = (where: string, file: string, found: readonly Hit[], line?: number): void => {
    for (const h of found) {
      if (allowed(allow, h.rule, file)) continue;
      hits++;
      out(`${where}:${String(line ?? h.line)}: ${h.rule}`);
    }
  };
  for (const f of files) {
    let text: string;
    try {
      text = deps.read(f);
    } catch {
      // Tracked but deleted from the working tree: nothing there to leak.
      continue;
    }
    if (text.includes("\0")) continue; // binary
    report(f, f, findSecrets(text));
  }
  if (range !== undefined)
    for (const a of addedLines(deps.log(range))) report(`${a.commit} ${a.file}`, a.file, findSecrets(a.text), a.line);
  const scope = `${String(files.length)} files${range === undefined ? "" : ` and commits ${range}`}`;
  if (hits > 0) {
    out(`${String(hits)} hit${hits === 1 ? "" : "s"} in ${scope}. Remove the value (and rotate a real secret),`);
    out(`or allow a false positive in ${ALLOW_FILE}: see docs/contributing.md#secret-scan`);
    return 1;
  }
  out(`✓ no secrets or system strings in ${scope}`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), console.log);
