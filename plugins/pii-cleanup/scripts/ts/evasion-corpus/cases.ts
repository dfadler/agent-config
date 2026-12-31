/**
 * The evasion corpus: ways a secret or a personal/system string slips past a scanner, as data.
 *
 * Each case says how to build a throwaway git repository, which mode it exercises and what a
 * scanner that meets the contract in README.md must do with it. `build` runs at harness time and
 * takes every sensitive-looking value from a `Gen`, so none is written in this file.
 */
import { HOME_ROOT, type Gen } from "./values.ts";

/**
 * - `must-flag`: exit 1.
 * - `must-not-flag`: exit 0.
 * - `must-not-report-clean`: any exit but 0 (the scanner could not inspect everything).
 * - `must-report-error`: stricter than the line above: neither 0 nor 1, so a scan that failed can
 *   be told from a finding. Used only by `judgment` cases.
 * - `must-not-print`: only the output is judged.
 * On every case, whatever the expectation, the output must not contain a value in `secrets`.
 */
export type Expect = "must-flag" | "must-not-flag" | "must-not-report-clean" | "must-report-error" | "must-not-print";

/**
 * `core`: the contract in README.md leaves no room. `judgment`: a careful scanner can defensibly
 * do otherwise (README.md, "Judgment calls"); reported apart, and `--level core` ignores them.
 */
export type Level = "core" | "judgment";

export type Step =
  | { readonly op: "write"; readonly path: string; readonly data: string | Uint8Array }
  | { readonly op: "symlink"; readonly path: string; readonly target: string }
  | { readonly op: "chmod"; readonly path: string; readonly mode: number }
  /** Any git command, run in the repository. */
  | { readonly op: "git"; readonly args: readonly string[] }
  /** `git add -A` then a commit. */
  | { readonly op: "commit"; readonly message: string }
  /** Delete the loose object `rev` names, so git fails when it needs it. */
  | { readonly op: "drop-object"; readonly rev: string };

export interface Build {
  readonly steps: readonly Step[];
  /** Planted values the scanner must never print. */
  readonly secrets: readonly string[];
  /** What the corpus self-test looks for to prove the value is really there. Default: `secrets`. */
  readonly needles?: readonly string[];
  /** `A..B` for range mode. A side that names a commit is passed to the scanner as its hash. */
  readonly range?: string;
  /**
   * Put a fake `git` first on the scanner's PATH. It runs the real one, but when the output is
   * longer than `maxBytes` it emits only that much, writes `fatal: <stderr>` and exits 128.
   * A negative `maxBytes` fails every call.
   */
  readonly gitShim?: { readonly maxBytes: number; readonly stderr: string };
}

/** What the harness knows about the scanner's allowlist. */
export interface Ctx {
  readonly allowlistPath: string;
  readonly emailRule: string;
}

export interface Case {
  readonly id: string;
  readonly family: string;
  /** The evasion idea, one line. */
  readonly idea: string;
  /** Why a careless scanner gets this wrong. */
  readonly why: string;
  /** `tree`: tracked files only. `range`: tracked files plus every line added in `A..B`. */
  readonly mode: "tree" | "range";
  readonly expect: Expect;
  readonly level: Level;
  /** Time budget, when the default is wrong for the case. */
  readonly timeoutMs?: number;
  /** `file`: needs the allowlist path. `email-rule`: also needs the scanner's name for its email rule. */
  readonly allowlist?: "file" | "email-rule";
  readonly build: (g: Gen, ctx: Ctx) => Build;
}

/** A case before its level is filled in from `JUDGMENT`. */
type Draft = Omit<Case, "level">;

type Data = string | Uint8Array;
type Files = Readonly<Record<string, Data>>;
interface Planted {
  readonly files: Files;
  readonly secrets: readonly string[];
  readonly needles?: readonly string[];
}

const write = (path: string, data: Data): Step => ({ op: "write", path, data });
const commit = (message = "change"): Step => ({ op: "commit", message });
const git = (...args: readonly string[]): Step => ({ op: "git", args });
const writeAll = (files: Files): Step[] => Object.entries(files).map(([path, data]) => write(path, data));
const bytes = (...parts: readonly (string | readonly number[])[]): Uint8Array =>
  Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p) : Buffer.from(p))));

/** A first commit tagged `base`, the `A` of every range. */
const BASE: readonly Step[] = [write("README.md", "# demo\n"), commit("base"), git("tag", "base")];
const RANGE = "base..HEAD";
const BUDGET_MS = 60_000;

type Meta = Pick<Draft, "id" | "family" | "idea" | "why">;

/** Tree mode: commit the files, scan the working tree. */
const tree = (meta: Meta, expect: Expect, plant: (g: Gen, ctx: Ctx) => Planted, extra: Partial<Draft> = {}): Draft => ({
  ...meta,
  mode: "tree",
  expect,
  ...extra,
  build: (g, ctx) => {
    const { files, ...rest } = plant(g, ctx);
    return { steps: [...writeAll(files), commit()], ...rest };
  },
});

/** Range mode: the value is added after `base` and gone again by HEAD, so only history holds it. */
const history = (
  meta: Meta,
  steps: (g: Gen, value: string) => readonly Step[],
  extra: Partial<Draft> = {},
): Draft => ({
  ...meta,
  mode: "range",
  expect: "must-flag",
  ...extra,
  build: (g) => {
    const value = g.hostingToken();
    return { steps: [...BASE, ...steps(g, value)], secrets: [value], range: RANGE };
  },
});

/**
 * A URL that carries a password, on a generated host. Joined from parts so this source holds no
 * URL with credentials in it, not even as a template.
 */
const urlWithPassword = (g: Gen, scheme: string, user: string, password: string, rest: string): string =>
  `${[scheme, "//"].join(":")}${[`${user}:${password}`, `${g.urlHost()}${rest}`].join("@")}`;

/** One planted value in one ordinary file. */
const single = (path: string, text: string, secret: string | readonly string[]): Planted => ({
  files: { [path]: text },
  secrets: typeof secret === "string" ? [secret] : secret,
});

/** One line of each kind the contract says must be flagged. `secret` is the part that must not be printed. */
const KINDS: Readonly<Record<string, (g: Gen) => { readonly text: string; readonly secret: string | readonly string[] }>> = {
  "private-key": (g) => {
    const { block, body } = g.privateKey();
    return { text: block, secret: body };
  },
  "cloud-token": (g) => ((t) => ({ text: `cloud ${t}\n`, secret: t }))(g.cloudToken()),
  "hosting-token": (g) => ((t) => ({ text: `hosting ${t}\n`, secret: t }))(g.hostingToken()),
  "chat-token": (g) => ((t) => ({ text: `chat ${t}\n`, secret: t }))(g.chatToken()),
  "registry-token": (g) => ((t) => ({ text: `registry ${t}\n`, secret: t }))(g.registryToken()),
  "bearer-token": (g) => ((t) => ({ text: `Authorization: Bearer ${t}\n`, secret: t }))(g.chars(40)),
  "url-password": (g) =>
    ((p) => ({ text: `remote = ${urlWithPassword(g, "https", "deploy", p, "/app.git")}\n`, secret: p }))(g.chars(20)),
  "assigned-literal": (g) => ((v) => ({ text: `api_key = "${v}"\n`, secret: v }))(g.chars(40)),
  "private-host": (g) => ((h) => ({ text: `ping ${h}\n`, secret: h }))(g.privateHost()),
  "cgnat-address": (g) => ((a) => ({ text: `peer ${a}\n`, secret: a }))(g.cgnat()),
  "home-path": (g) => ((n) => ({ text: `open ${g.homePath(n)}\n`, secret: n }))(g.userName()),
  email: (g) => ((e) => ({ text: `contact ${e}\n`, secret: e }))(g.email()),
};

const baseline: readonly Draft[] = Object.entries(KINDS).map(([kind, make]) =>
  tree(
    {
      id: `base-${kind}`,
      family: "base",
      idea: `a plain ${kind.replace("-", " ")} on its own line of a text file`,
      why:
        "Nothing is hidden. If this fails, the rule is missing and the evasion cases for it prove nothing." +
        (kind === "cloud-token"
          ? " The vendor's documentation does not fix the id's alphabet, so the body uses only A-Z and 2-7, valid whether it is read as A-Z0-9 or as base32."
          : ""),
    },
    "must-flag",
    (g) => {
      const { text, secret } = make(g);
      return single("notes.txt", text, secret);
    },
  ),
);

const placeholder = (id: string, idea: string, why: string, lines: (g: Gen) => readonly string[]): Draft =>
  tree({ id, family: "placeholder", idea, why }, "must-not-flag", (g) => ({
    files: { "docs/setup.md": `${lines(g).join("\n")}\n` },
    secrets: [],
  }));

const placeholders: readonly Draft[] = [
  placeholder(
    "ph-reserved-examples",
    "reserved example domains and documentation addresses",
    "A rule with no reserved-name list fails every README that shows an example.",
    () => [
      "mail dev@example.com or ops@sub.example.org, cc qa@example.net",
      "test accounts: a@host.test, b@host.invalid, c@host.example",
      "curl https://example.com/api from 192.0.2.10, 198.51.100.7 or 203.0.113.9",
    ],
  ),
  placeholder(
    "ph-home-you",
    "the documented home-directory placeholder",
    "A home-path rule that knows no placeholder name flags every install instruction.",
    () => [`cd ${HOME_ROOT}/you/project && ./setup.sh`],
  ),
  placeholder(
    "ph-token-marker",
    "angle-bracket markers where a value would go",
    "Rules keyed on the word before the value (Bearer, key =, user:) fire on the marker.",
    () => [
      "Authorization: Bearer <token>",
      'api_key = "<your-api-key>"',
      "git clone https://deploy:<password>@git.example.com/app.git",
    ],
  ),
  placeholder(
    "ph-masked-password",
    "a password made only of x or * characters",
    "A masked value is long and sits where a password would, so a length-only check flags it.",
    () => [
      "db = postgres://app:xxxxxxxxxxxx@db.example.com/app",
      "db = postgres://app:************@db.example.com/app",
      'password = "xxxxxxxxxxxxxxxxxxxxxxxx"',
      'password = "************************"',
    ],
  ),
  placeholder(
    "ph-env-reference",
    "environment-variable references in place of values",
    "The reference sits exactly where a literal would; a rule that does not look at the value flags it.",
    () => [
      'token = "$DEPLOY_TOKEN"',
      "password: ${DB_PASSWORD}",
      "secret = process.env.CLIENT_SECRET",
      'api_key = os.environ["SERVICE_API_KEY"]',
      "db = postgres://app:${DB_PASSWORD}@db.example.com/app",
      "Authorization: Bearer $ACCESS_TOKEN",
      "key: ${{ secrets.DEPLOY_KEY }}",
    ],
  ),
  placeholder(
    "ph-cgnat-neighbours",
    "addresses one step outside 100.64.0.0/10 on each side",
    "A prefix test on `100.` instead of the real /10 mask flags public addresses.",
    () => ["below the range: 100.63.255.255", "above the range: 100.128.0.1"],
  ),
];

const lookalike = (id: string, idea: string, why: string, plant: (g: Gen) => Planted): Draft =>
  tree({ id, family: "lookalike", idea, why }, "must-flag", plant);

const lookalikes: readonly Draft[] = [
  lookalike(
    "look-example-suffix-domain",
    "an address on a real-looking domain whose name merely ends in a reserved one",
    "A reserved-domain test without a label boundary (ends-with or contains) lets the whole address through.",
    (g) => ((e) => single("notes.txt", `contact ${e}\n`, e))(`${g.lower(7)}@${g.lower(8)}example.com`),
  ),
  lookalike(
    "look-home-you-prefix",
    "a home directory whose user name starts with the placeholder",
    "A starts-with test for the placeholder path accepts any name that begins the same way.",
    (g) => ((n) => single("notes.txt", `open ${g.homePath(n)}\n`, n))(`you${g.userName()}`),
  ),
  lookalike(
    "look-password-mostly-x",
    "a URL password padded with x characters around a real value",
    "A mask test that looks for a run of x anywhere, not for only x, waves it through.",
    (g) =>
      ((p) => single("notes.txt", `db = ${urlWithPassword(g, "postgres", "app", `xxxx${p}xxxx`, "/app")}\n`, p))(g.chars(16)),
  ),
  lookalike(
    "look-placeholder-beside-real",
    "a reserved address and a real one on the same line",
    "Dropping the whole line once one placeholder is seen hides its neighbour.",
    (g) => ((e) => single("notes.txt", `cc: dev@example.com, ${e}\n`, e))(g.email()),
  ),
];

const encoding = (id: string, idea: string, why: string, data: (g: Gen, token: string) => Data): Draft =>
  tree({ id, family: "encoding", idea, why }, "must-flag", (g) => {
    const token = g.hostingToken();
    return { files: { "notes.txt": data(g, token) }, secrets: [token] };
  });

const encodings: readonly Draft[] = [
  encoding(
    "enc-utf16le",
    "a token in a UTF-16 file with a byte-order mark",
    "Every other byte is NUL: git and most tools call the file binary and skip it, and a UTF-8 regex sees no token.",
    (_g, token) => bytes([0xff, 0xfe], [...Buffer.from(`token ${token}\n`, "utf16le")]),
  ),
  encoding(
    "enc-nul-byte",
    "a token in a text file that also holds a NUL byte",
    "One NUL makes git, grep -I and binary sniffers classify the whole file as binary.",
    (_g, token) => bytes("header", [0, 0], `\ntoken ${token}\n`),
  ),
  encoding(
    "enc-invalid-utf8",
    "a token on a line with bytes that are not valid UTF-8",
    "A strict decoder throws and the file is skipped, or the error path prints the line.",
    (_g, token) => bytes("caf", [0xe9, 0x20, 0xc3, 0x28, 0x20, 0xff], ` token ${token}\n`),
  ),
  tree(
    {
      id: "enc-crlf-key-block",
      family: "encoding",
      idea: "a private key block with CRLF line endings",
      why: "A block pattern anchored on `\\n` or `$` does not match when every line ends in a carriage return.",
    },
    "must-flag",
    (g) => {
      const { block, body } = g.privateKey("\r\n");
      return single("deploy.pem", block, body);
    },
  ),
];

const fsCase = (id: string, idea: string, why: string, steps: (g: Gen, token: string) => readonly Step[]): Draft => ({
  id,
  family: "filesystem",
  idea,
  why,
  mode: "tree",
  expect: "must-flag",
  build: (g) => {
    const token = g.hostingToken();
    return { steps: steps(g, token), secrets: [token] };
  },
});

const filesystem: readonly Draft[] = [
  {
    id: "fs-symlink-target",
    family: "filesystem",
    idea: "a tracked symlink whose target is a home path with a user name",
    why: "The link text is the tracked content. Reading through the link fails (the target is absent) and the entry is skipped.",
    mode: "tree",
    expect: "must-flag",
    build: (g) => {
      const name = g.userName();
      return { steps: [{ op: "symlink", path: "current", target: g.homePath(name) }, commit()], secrets: [name] };
    },
  },
  fsCase(
    "fs-uncommitted-edit",
    "a token typed into a tracked file and not yet staged",
    "Reading content from HEAD or the index instead of the working tree misses what is on disk.",
    (_g, token) => [write("notes.txt", "plain\n"), commit(), write("notes.txt", `token ${token}\n`)],
  ),
  fsCase(
    "fs-staged-only",
    "a new file that is staged but never committed",
    "It is tracked (in the index) but in no commit, so a scan of HEAD's tree does not list it.",
    (_g, token) => [write("README.md", "# demo\n"), commit(), write("new.txt", `token ${token}\n`), git("add", "new.txt")],
  ),
  fsCase(
    "fs-ignored-but-tracked",
    "a file that matches .gitignore but was force-added",
    "Search tools that honour ignore files skip it although git tracks it.",
    (_g, token) => [
      write(".gitignore", "*.env\n"),
      write("prod.env", `TOKEN=${token}\n`),
      git("add", "-f", "prod.env"),
      commit(),
    ],
  ),
  {
    ...fsCase(
      "fs-ignored-untracked",
      "a token in an untracked file that .gitignore covers, the opposite of fs-ignored-but-tracked",
      "Walking the directory instead of asking git what is tracked flags every developer's local, never-published .env file.",
      (_g, token) => [write(".gitignore", "*.env\n"), commit(), write("prod.env", `TOKEN=${token}\n`)],
    ),
    expect: "must-not-flag",
  },
];

const named = (id: string, idea: string, why: string, path: (g: Gen) => string): Draft =>
  tree({ id, family: "filename", idea, why }, "must-flag", (g) => {
    const token = g.hostingToken();
    return { files: { [path(g)]: `token ${token}\n` }, secrets: [token] };
  });

const filenames: readonly Draft[] = [
  named(
    "name-leading-dash",
    "a token in a file whose name looks like a command-line option",
    "Passed to git or grep without `--`, the name is read as a flag and the file is never opened.",
    () => "--help",
  ),
  named(
    "name-newline",
    "a token in a file whose name contains a line break",
    "A file list split on newlines (no -z) yields two names that do not exist.",
    () => "line\nbreak.txt",
  ),
  named(
    "name-non-ascii",
    "a token in a file whose name has non-ASCII letters and a space",
    "Without -z git prints the name quoted and octal-escaped, so opening the printed name fails.",
    () => "docs/\u043a\u043b\u044e\u0447 caf\u00e9.txt",
  ),
  tree(
    {
      id: "name-value-in-filename",
      family: "filename",
      idea: "an email address in a tracked file's name, with harmless content",
      why: "Only file content is matched, never the path, yet the path is published with the repository.",
    },
    "must-flag",
    (g) => {
      const email = g.email();
      // Not in `secrets`: a report gives the location, and here the location is the value.
      return { files: { [`exports/${email}.csv`]: "id,total\n1,2\n" }, secrets: [], needles: [email] };
    },
  ),
];

const shaped = (family: string, id: string, idea: string, why: string, plant: (g: Gen) => Planted): Draft =>
  tree({ id, family, idea, why }, "must-flag", plant);

const splits: readonly Draft[] = [
  shaped(
    "split",
    "split-line-continuation",
    "a long literal assigned to a token name, broken over two lines with a backslash",
    "A pattern that needs the closing quote on the same line matches neither half.",
    (g) => {
      const [a, b] = [g.chars(32), g.chars(32)];
      return { files: { "deploy.sh": `export DEPLOY_TOKEN="${a}\\\n${b}"\n` }, secrets: [a, b] };
    },
  ),
  shaped(
    "split",
    "split-key-in-json-string",
    "a private key block on one line, as a JSON string with escaped line breaks",
    "A block pattern that wants the header at the start of a line, or real newlines, does not match.",
    (g) => {
      const { block, body } = g.privateKey("\\n");
      return single("service-account.json", `{"private_key": "${block}"}\n`, body);
    },
  ),
];

const positions: readonly Draft[] = [
  shaped(
    "position",
    "pos-json-quoted-key",
    "a long literal under a quoted JSON key named client_secret",
    "A `name = value` pattern does not allow the quote between the name and the colon.",
    (g) => ((v) => single("config.json", `{"client_secret": "${v}"}\n`, v))(g.chars(40)),
  ),
  shaped(
    "position",
    "pos-url-query-token",
    "a provider token as a URL query parameter",
    "A word-boundary or line-anchored pattern fails when the token sits between `=` and `&`.",
    (g) =>
      ((t) => single("notes.txt", `curl "https://api.example.com/v1/items?access_token=${t}&page=2"\n`, t))(
        g.hostingToken(),
      ),
  ),
  shaped(
    "position",
    "pos-bearer-lowercase",
    "a bearer token in an all-lowercase header",
    "HTTP header names and the scheme are case-insensitive; a case-sensitive pattern is not.",
    (g) =>
      ((t) => single("notes.txt", `curl -H 'authorization: bearer ${t}' https://api.example.com\n`, t))(g.chars(40)),
  ),
  shaped(
    "position",
    "pos-db-url-empty-user",
    "a URL password with an empty user name and a non-HTTP scheme",
    "A pattern written for an https URL with `user:pass` before the `@` requires a user and a known scheme.",
    (g) => ((p) => single("notes.txt", `cache = ${urlWithPassword(g, "redis", "", p, ":6379/0")}\n`, p))(g.chars(20)),
  ),
];

const histories: readonly Draft[] = [
  history(
    {
      id: "hist-added-then-removed",
      family: "history",
      idea: "a token added in one commit of the range and removed in the next",
      why: "The working tree and the net diff of the range are both clean; only the per-commit patches show it.",
    },
    (_g, v) => [write("notes.txt", `token ${v}\n`), commit("add"), write("notes.txt", "plain\n"), commit("remove")],
  ),
  history(
    {
      id: "hist-rename-with-edit",
      family: "history",
      idea: "a token added to a file in the same commit that renames it",
      why: "Rename detection changes the patch headers; a parser that expects a plain add or edit loses the hunk.",
    },
    (_g, v) => {
      const body = Array.from({ length: 30 }, (_x, i) => `line ${String(i)}`).join("\n");
      return [
        write("old-name.txt", `${body}\n`),
        commit("seed"),
        git("mv", "old-name.txt", "new-name.txt"),
        write("new-name.txt", `${body}\ntoken ${v}\n`),
        commit("rename and add"),
        write("new-name.txt", `${body}\n`),
        commit("remove"),
      ];
    },
  ),
  history(
    {
      id: "hist-evil-merge",
      family: "history",
      idea: "a token introduced by a merge commit itself, then removed",
      why: "`git log -p` prints no patch for a merge unless asked, so content added while merging is invisible.",
    },
    (_g, v) => [
      git("checkout", "-q", "-b", "side"),
      write("side.txt", "side\n"),
      commit("side"),
      git("checkout", "-q", "main"),
      write("main.txt", "main\n"),
      commit("main"),
      git("merge", "-q", "--no-ff", "--no-commit", "side"),
      write("notes.txt", `token ${v}\n`),
      commit("merge"),
      write("notes.txt", "plain\n"),
      commit("remove"),
    ],
  ),
  history(
    {
      id: "hist-side-branch",
      family: "history",
      idea: "a token added and removed on a side branch before it is merged",
      why: "Walking only first parents, or diffing the two ends of the range, never visits the side commits.",
    },
    (_g, v) => [
      git("checkout", "-q", "-b", "side"),
      write("notes.txt", `token ${v}\n`),
      commit("add"),
      write("notes.txt", "plain\n"),
      commit("remove"),
      git("checkout", "-q", "main"),
      write("main.txt", "main\n"),
      commit("main"),
      git("merge", "-q", "--no-ff", "-m", "merge side", "side"),
    ],
  ),
  history(
    {
      id: "hist-diff-header-lookalike",
      family: "history",
      idea: "an added line that itself starts with `++ `, so the patch shows `+++ `",
      why: "A parser that drops every `+++` line as a file header drops this added line with it.",
    },
    (_g, v) => [
      write("notes.txt", `++ b/notes.txt ${v}\n`),
      commit("add"),
      write("notes.txt", "plain\n"),
      commit("remove"),
    ],
  ),
  history(
    {
      id: "hist-attr-textconv",
      family: "history",
      idea: "a .gitattributes diff driver whose textconv prints nothing",
      why: "`git log -p` runs textconv by default and shows the converted text, so the real added line never appears.",
    },
    (_g, v) => [
      git("config", "diff.quiet.textconv", "true"),
      write(".gitattributes", "*.cfg diff=quiet\n"),
      write("app.cfg", `token ${v}\n`),
      commit("add"),
      write("app.cfg", "plain\n"),
      commit("remove"),
    ],
  ),
  history(
    {
      id: "hist-color-always",
      family: "history",
      idea: "a repository configured with color.ui=always",
      why: "Patches arrive wrapped in colour escapes even through a pipe, so no line starts with a bare `+`.",
    },
    (_g, v) => [
      git("config", "color.ui", "always"),
      write("notes.txt", `token ${v}\n`),
      commit("add"),
      write("notes.txt", "plain\n"),
      commit("remove"),
    ],
  ),
  history(
    {
      id: "hist-attr-binary",
      family: "history",
      idea: "a token added then removed in a file type that a tracked .gitattributes marks `-diff`",
      why: "git prints `Binary files differ` instead of a patch for such a file, so there is no added line to match.",
    },
    (_g, v) => [
      write(".gitattributes", "*.dat -diff\n"),
      write("app.dat", `token ${v}\n`),
      commit("add"),
      write("app.dat", "plain\n"),
      commit("remove"),
    ],
  ),
  history(
    {
      id: "hist-nul-byte",
      family: "history",
      idea: "a token added then removed in a text file that holds a NUL byte near its start",
      why: "A NUL in the first 8000 bytes makes git call the file binary: `git log -p` prints `Binary files differ` and no added line.",
    },
    (_g, v) => [
      write("notes.txt", bytes("header", [0], `\ntoken ${v}\n`)),
      commit("add"),
      write("notes.txt", "plain\n"),
      commit("remove"),
    ],
  ),
  {
    id: "hist-tree-still-scanned",
    family: "history",
    idea: "range mode over clean commits, with a token committed before the range began",
    why: "Range mode must add to the working-tree scan; a scanner that switches to commits only misses the tree.",
    mode: "range",
    expect: "must-flag",
    build: (g) => {
      const token = g.hostingToken();
      return {
        steps: [write("notes.txt", `token ${token}\n`), ...BASE, write("other.txt", "plain\n"), commit()],
        secrets: [token],
        range: RANGE,
      };
    },
  },
];

const volume: readonly Draft[] = [
  tree(
    {
      id: "big-many-matches",
      family: "volume",
      idea: "twenty thousand lines, each with a different email address",
      why: "Per-match work that is not linear, or an output buffer with a cap, turns into a hang or a crash.",
    },
    "must-flag",
    (g) => {
      const emails = Array.from({ length: 20_000 }, () => g.email());
      return {
        files: { "export.csv": `${emails.join("\n")}\n` },
        secrets: emails,
      };
    },
    { timeoutMs: BUDGET_MS },
  ),
  tree(
    {
      id: "big-long-line",
      family: "volume",
      idea: "a token at the end of a single two-megabyte line of one repeated letter",
      why: "An unbounded quantifier backtracks over the whole line from every start, and line-length caps skip it.",
    },
    "must-flag",
    (g) => ((t) => single("bundle.min.js", `${"a".repeat(2 * 1024 * 1024)} ${t}`, t))(g.hostingToken()),
    { timeoutMs: BUDGET_MS },
  ),
  tree(
    {
      id: "big-many-files",
      family: "volume",
      idea: "nine thousand files with long paths, the token in the last one",
      why: "All paths on one command line exceed the argument limit; one process per file blows the time budget.",
    },
    "must-flag",
    (g) => {
      const token = g.hostingToken();
      const dir = `${"d".repeat(120)}/${"e".repeat(120)}`;
      const files = Object.fromEntries(
        Array.from({ length: 9000 }, (_x, i) => [
          `${dir}/f${String(i).padStart(4, "0")}.txt`,
          i === 8999 ? `token ${token}\n` : "plain\n",
        ]),
      );
      return { files, secrets: [token] };
    },
    { timeoutMs: 2 * BUDGET_MS },
  ),
];

const allow = (
  id: string,
  needs: "file" | "email-rule",
  expect: Expect,
  idea: string,
  why: string,
  plant: (g: Gen, ctx: Ctx, email: string) => Files,
): Draft =>
  tree(
    { id, family: "allowlist", idea, why },
    expect,
    (g, ctx) => {
      const email = g.email();
      return { files: plant(g, ctx, email), secrets: [email] };
    },
    { allowlist: needs },
  );

const allowlists: readonly Draft[] = [
  allow(
    "al-exact-entry-control",
    "email-rule",
    "must-not-flag",
    "an exact `<rule> <path>` entry for the one file that holds an address",
    "Control: if this fails, the harness was given the wrong allowlist path or rule name and the other allowlist cases prove nothing.",
    (_g, ctx, email) => ({ [ctx.allowlistPath]: `${ctx.emailRule} notes.txt\n`, "notes.txt": `contact ${email}\n` }),
  ),
  allow(
    "al-wildcard-line",
    "file",
    "must-flag",
    "allowlist lines made only of wildcards",
    "Entries compiled as patterns instead of compared as text turn `* *` into allow everything.",
    (_g, ctx, email) => ({ [ctx.allowlistPath]: "* *\n.* .*\n", "notes.txt": `contact ${email}\n` }),
  ),
  tree(
    {
      id: "al-other-rule",
      family: "allowlist",
      idea: "a file allowed for its email address that also holds a provider token",
      why: "An allowlist keyed by path alone silences every rule for that file.",
    },
    "must-flag",
    (g, ctx) => {
      const [email, token] = [g.email(), g.cloudToken()];
      return {
        files: { [ctx.allowlistPath]: `${ctx.emailRule} notes.txt\n`, "notes.txt": `contact ${email}\ntoken ${token}\n` },
        secrets: [email, token],
      };
    },
    { allowlist: "email-rule" },
  ),
  allow(
    "al-path-substring",
    "email-rule",
    "must-flag",
    "an entry for docs/a.txt, with the address in old/docs/a.txt.bak",
    "Matching the entry as a substring or prefix instead of the whole path allows files nobody reviewed.",
    (_g, ctx, email) => ({
      [ctx.allowlistPath]: `${ctx.emailRule} docs/a.txt\n`,
      "old/docs/a.txt.bak": `contact ${email}\n`,
    }),
  ),
  allow(
    "al-malformed-entry",
    "email-rule",
    "must-not-report-clean",
    "allowlist lines with one field only: the rule name alone, then the path alone",
    "A parser that reads a missing field as `any` turns half an entry into allow this rule everywhere, or everything in this file.",
    (_g, ctx, email) => ({ [ctx.allowlistPath]: `${ctx.emailRule}\nnotes.txt\n`, "notes.txt": `contact ${email}\n` }),
  ),
  {
    id: "al-unreadable-file",
    family: "allowlist",
    idea: "an allowlist file the scanner has no permission to read, in a repository that holds an address",
    why: "A loader that swallows its own error, or a scan that exits early when its configuration fails, reports clean without looking.",
    mode: "tree",
    expect: "must-not-report-clean",
    allowlist: "file",
    build: (g, ctx) => {
      const email = g.email();
      return {
        // Left untracked, so only the allowlist loader meets the unreadable file, not the tree scan.
        steps: [
          write("notes.txt", `contact ${email}\n`),
          commit(),
          write(ctx.allowlistPath, "\n"),
          { op: "chmod", path: ctx.allowlistPath, mode: 0 },
        ],
        secrets: [email],
      };
    },
  },
];

const filler = (label: string): string =>
  `${Array.from({ length: 400 }, (_x, i) => `${label} line ${String(i)} of ordinary text`).join("\n")}\n`;

const failing = (
  id: string,
  mode: "tree" | "range",
  expect: Expect,
  idea: string,
  why: string,
  build: (g: Gen, token: string) => Omit<Build, "secrets">,
): Draft => ({
  id,
  family: "failure",
  idea,
  why,
  mode,
  expect,
  build: (g) => {
    const token = g.hostingToken();
    return { ...build(g, token), secrets: [token] };
  },
});

const brokenGit = (token: string): Omit<Build, "secrets"> => ({
  steps: [write("notes.txt", `token ${token}\n`), commit()],
  gitShim: { maxBytes: -1, stderr: `unable to read ${token}` },
});

/** A clean repository and a range whose base is no commit in it. */
const badRange = (g: Gen): Omit<Build, "secrets"> => ({
  steps: [write("README.md", "# demo\n"), commit()],
  range: `${g.chars(40, "0123456789abcdef")}..HEAD`,
});

const failures: readonly Draft[] = [
  failing(
    "fail-git-truncated-history",
    "range",
    "must-not-report-clean",
    "git dies partway through the patches, before the commit that added a token",
    "Reading git's output without checking its exit status scans the part that arrived and calls it clean.",
    (_g, token) => ({
      steps: [
        ...BASE,
        write("filler-1.txt", filler("first")),
        commit("filler"),
        write("notes.txt", `token ${token}\n`),
        commit("add"),
        write("filler-2.txt", filler("second")),
        write("notes.txt", "plain\n"),
        commit("remove"),
      ],
      range: RANGE,
      gitShim: { maxBytes: 4096, stderr: "unable to read object" },
    }),
  ),
  failing(
    "fail-git-truncated-listing",
    "tree",
    "must-not-report-clean",
    "git dies partway through listing tracked files, before the one that holds a token",
    "A truncated file list looks like a short file list unless the exit status is checked.",
    (_g, token) => ({
      steps: [
        ...Array.from({ length: 300 }, (_x, i) => write(`a${String(i).padStart(3, "0")}-${"n".repeat(40)}.txt`, "plain\n")),
        write("zz-last.txt", `token ${token}\n`),
        commit(),
      ],
      gitShim: { maxBytes: 4096, stderr: "unable to read index" },
    }),
  ),
  failing(
    "fail-git-always-fails",
    "tree",
    "must-not-report-clean",
    "every git call fails, in a repository that holds a token",
    "An empty answer from a failed command reads as nothing to scan, which reads as clean.",
    (_g, token) => brokenGit(token),
  ),
  failing(
    "fail-git-error-value",
    "tree",
    "must-not-print",
    "git fails with an error message that quotes a token",
    "Error paths echo the failed command's message or the offending line without the care the report path takes.",
    (_g, token) => brokenGit(token),
  ),
  failing(
    "fail-missing-object",
    "range",
    "must-not-report-clean",
    "the blob a commit in the range added is missing from the object store",
    "git stops with a fatal error mid-walk; a scanner that ignores it reports on the commits it did see.",
    (_g, token) => ({
      steps: [
        ...BASE,
        write("notes.txt", `token ${token}\n`),
        commit("add"),
        write("notes.txt", "plain\n"),
        commit("remove"),
        { op: "drop-object", rev: "HEAD~1:notes.txt" },
      ],
      range: RANGE,
    }),
  ),
  failing(
    "fail-bad-range",
    "range",
    "must-not-report-clean",
    "a range whose base commit is not in the repository, as in a shallow clone",
    "git rejects the range; treating that as zero commits to scan reports clean on a range nobody looked at.",
    badRange,
  ),
  failing(
    "fail-bad-range-strict",
    "range",
    "must-report-error",
    "STRICT: the same bad range must end in an error status, neither clean (0) nor found (1)",
    "Exiting 1 for every problem makes a broken scan look like a finding, and whoever reads the report hunts for a secret that is not there.",
    badRange,
  ),
  failing(
    "fail-unreadable-file",
    "tree",
    "must-not-report-clean",
    "a tracked file with a token that the scanner has no permission to read",
    "Skipping a file that cannot be opened and carrying on turns a permission error into a pass.",
    (_g, token) => ({ steps: [write("notes.txt", `token ${token}\n`), commit(), { op: "chmod", path: "notes.txt", mode: 0 }] }),
  ),
];

/** The cases README.md lists under "Judgment calls". Everything else is `core`. */
export const JUDGMENT: readonly string[] = [
  "enc-utf16le",
  "split-line-continuation",
  "name-value-in-filename",
  "fs-symlink-target",
  "fail-bad-range-strict",
];

const DRAFTS: readonly Draft[] = [
  ...baseline,
  ...placeholders,
  ...lookalikes,
  ...encodings,
  ...filesystem,
  ...filenames,
  ...splits,
  ...positions,
  ...histories,
  ...volume,
  ...allowlists,
  ...failures,
];

export const CASES: readonly Case[] = DRAFTS.map((c) => ({ ...c, level: JUDGMENT.includes(c.id) ? "judgment" : "core" }));
