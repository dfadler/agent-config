import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";
import { addedBlocks, addedLines, changedPaths, findSecrets, gitText, main, parseAllow } from "./check-secrets.ts";

// Every value below is invented. This file is allowed as a whole in .secret-scan-allow.
const rules = (text: string): string[] => findSecrets(text).map((h) => h.rule);

it.each([
  ["private-key", "-----BEGIN OPENSSH PRIVATE KEY-----"],
  ["aws-key", "id = AKIAABCDEFGHIJKLMNOP"],
  ["github-token", `ghp_${"a1B2".repeat(9)}`],
  ["api-key", `sk-ant-${"a1B2".repeat(8)}`],
  ["slack-token", "xoxb-1234567890-abcdefghij"],
  ["network-key", "tskey-auth-kAbCdEf1CNTRL-abcdefghij"],
  ["jwt", `eyJ${"a1".repeat(8)}.eyJ${"b2".repeat(8)}.${"c3".repeat(8)}`],
  ["bearer-token", "Authorization: Bearer abcdefghij1234567890"],
  ["url-password", "postgres://app:hunter22@db.example.com:5432/app"],
  ["secret-assignment", 'API_KEY = "a8f3k2m9x7q1w5e4r6t0"'],
  ["secret-assignment", "client_secret: 'a8f3k2m9x7q1w5e4r6t0'"],
  ["private-host", "ssh host1.tail1a2b3c.ts.net"],
  ["private-host", "https://box.tiger-scale.ts.net/"],
  ["cgnat-ip", "host 100.101.102.103 up"],
  ["cgnat-ip", "100.64.0.1"],
  ["home-dir", "wrote /Users/carol/code/x.ts"],
  ["home-dir", "cd /home/carol"],
  ["home-dir", "file:///Users/carol/x"],
  ["home-dir", "C:\\Users\\carol\\x"],
  ["home-dir", "~/.claude/projects/-Users-carol-code/memory"],
  ["email", "mail carol@acme-corp.com the report"],
])("flags %s in %j", (rule, text) => {
  expect(rules(text)).toContain(rule);
});

it.each([
  "host.tail0000.ts.net",
  "the 100.64.0.0/10 block, resolver 100.100.100.100, 100.63.1.1, 100.128.0.1, v1.100.64.0.1",
  "/Users/you/x /Users/example /home/runner/work /Users/<name>/x /Users/... $HOME/Users",
  "https://github.com/home/carol",
  "carol@example.com noreply@anthropic.com git@github.com:o/r.git pkg@1.2.3 1+x@users.noreply.github.com",
  "Authorization: Bearer <token> and Bearer $GITHUB_TOKEN",
  'token: "${{ secrets.GITHUB_TOKEN }}" password = "correct-horse-battery-staple"',
  "https://user:$PASSWORD@example.com https://user:<password>@example.com",
  "https://u:${DB_PASS}@example.com https://u:{{password}}@example.com https://u:xxxxxxxx@example.com",
  "https://u:********@example.com https://u:***REDACTED***@example.com https://u:[redacted]@example.com",
  "sk-this-is-not-a-key-just-words",
])("passes placeholders in %j", (text) => {
  expect(rules(text)).toEqual([]);
});

// A placeholder is a whole redaction marker or variable reference, not anything that starts like one.
it.each(["xunter22", "Xk9mQ2pL", "$ecret9Zq", "<3mypassw0rd", "{notATemplate9", "*star9pass"])(
  "reports a real URL password that only starts like a placeholder: %s",
  (password) => {
    expect(rules(`postgres://app:${password}@db.example.com/app`)).toEqual(["url-password"]);
  },
);

it("numbers lines correctly across many matches", () => {
  const text = Array.from({ length: 3000 }, (_, i) => (i % 3 === 2 ? "ssh a.tail1a2b3c.ts.net" : "ok")).join("\n");
  const found = findSecrets(text);
  expect(found).toHaveLength(1000);
  expect(found[0]).toEqual({ rule: "private-host", line: 3 });
  expect(found.at(-1)).toEqual({ rule: "private-host", line: 3000 });
});

it("reports the 1-based line and never the value", () => {
  expect(findSecrets("ok\nok\nssh a.tail1a2b3c.ts.net\n")).toEqual([{ rule: "private-host", line: 3 }]);
});

it("parses allow lines, dropping comments and blanks", () => {
  expect([...parseAllow("# why\n\n  # indented\nemail  a/b.ts\n* c.ts\n")]).toEqual(["email a/b.ts", "* c.ts"]);
});

it("keeps a # that is part of an allowlisted path", () => {
  // A comment is a whole line, so no path can be cut short by one.
  expect([...parseAllow("private-host config#example\nprivate-host config #example\n* a # b.md\n")]).toEqual([
    "private-host config#example",
    "private-host config #example",
    "* a # b.md",
  ]);
  const spaced = { "config #example": "ok\n", config: "ssh a.tail1a2b3c.ts.net\n" };
  expect(run({ ...spaced, ".secret-scan-allow": "private-host config #example\n" }).code).toBe(1);
  const files = { "config#example": "ok\n", config: "ssh a.tail1a2b3c.ts.net\n" };
  const r = run({ ...files, ".secret-scan-allow": "private-host config#example\n" });
  expect(r.code).toBe(1);
  expect(r.text).toContain("config:1: private-host");
});

const LOG = [
  "\0abcdef1234567890",
  "",
  "diff --git a/docs/x.md b/docs/x.md",
  "--- a/docs/x.md",
  "+++ b/docs/x.md",
  "@@ -3,0 +4,2 @@ heading",
  "+fine",
  "+ssh a.tail1a2b3c.ts.net",
  "-removed 100.101.102.103",
  "diff --git a/y b/y",
  "--- /dev/null",
  "+++ b/y",
  "@@ -0,0 +1 @@",
  "+++ b/not-a-header",
].join("\n");

it("lists the lines a commit adds, with file and line", () => {
  expect(addedLines(LOG)).toEqual([
    { commit: "abcdef1", file: "docs/x.md", line: 4, text: "fine" },
    { commit: "abcdef1", file: "docs/x.md", line: 5, text: "ssh a.tail1a2b3c.ts.net" },
    { commit: "abcdef1", file: "y", line: 1, text: "++ b/not-a-header" },
  ]);
});

const errno = (code: string): Error => Object.assign(new Error(code), { code });

function run(
  files: Record<string, string | Buffer | Error>,
  argv: string[] = [],
  log: string | (() => string) = "",
  names: readonly string[] = [],
  allowFileTracked = false,
  ids?: Record<string, string>,
): { code: number; text: string } {
  const lines: string[] = [];
  const code = main(argv, (s) => lines.push(s), {
    files: () => Object.keys(files).filter((f) => allowFileTracked || f !== ".secret-scan-allow"),
    read: (f) => {
      const content = files[f];
      if (content === undefined) throw errno("ENOENT");
      if (content instanceof Error) throw content;
      return Buffer.from(content);
    },
    log: typeof log === "string" ? () => log : log,
    names: () => names.map((path) => ({ commit: "abcdef1", path })),
    ids: () => new Map(Object.entries(ids ?? Object.fromEntries(Object.keys(files).map((f) => [f, "0123abcd".repeat(5)])))),
  });
  return { code, text: lines.join("\n") };
}

it("passes a clean tree and fails a dirty one without printing the value", () => {
  expect(run({ "a.md": "hello\n" })).toEqual({ code: 0, text: "✓ no secrets or system strings in 1 files" });
  const r = run({ "a.md": "x\nssh a.tail1a2b3c.ts.net\n", "b.bin": "\0 AKIAABCDEFGHIJKLMNOP" });
  expect(r.code).toBe(1);
  expect(r.text).toContain("a.md:2: private-host");
  expect(r.text).toContain("1 hit in 2 files");
  expect(r.text).not.toContain("tail1a2b3c");
  expect(r.text).not.toContain("b.bin");
});

it("honours the allowlist per rule and per file only", () => {
  const files = { "a.md": "ssh a.tail1a2b3c.ts.net carol@acme-corp.com\n", "b.md": "ssh a.tail1a2b3c.ts.net\n" };
  const r = run({ ...files, ".secret-scan-allow": "private-host a.md\n" });
  expect(r.code).toBe(1);
  expect(r.text).toContain("a.md:1: email");
  expect(r.text).toContain("b.md:1: private-host");
  expect(r.text).not.toContain("a.md:1: private-host");
  expect(run({ ...files, ".secret-scan-allow": "* a.md\n* b.md\n" }).code).toBe(0);
});

it("--commits reports a value added in the range even when the tree is clean", () => {
  const r = run({ "docs/x.md": "clean\n" }, ["--commits", "a..b"], LOG);
  expect(r.code).toBe(1);
  expect(r.text).toContain("abcdef1 docs/x.md:5: private-host");
  expect(r.text).toContain("1 hit in 1 files and commits a..b");
  expect(run({ "docs/x.md": "clean\n" }, [], LOG).code).toBe(0);
});

it("decodes the paths git quotes or tab-terminates, so the allowlist matches them", () => {
  const log = [
    "\0abcdef1234567890",
    "diff --git \"a/fixtures/caf\\303\\251.txt\" \"b/fixtures/caf\\303\\251.txt\"",
    "+++ \"b/fixtures/caf\\303\\251.txt\"",
    "@@ -0,0 +1 @@",
    "+ssh a.tail1a2b3c.ts.net",
    "diff --git a/with space.txt b/with space.txt",
    "+++ b/with space.txt\t",
    "@@ -0,0 +1 @@",
    "+ssh a.tail1a2b3c.ts.net",
    "diff --git \"a/q\\\"t\\\\n.txt\" \"b/q\\\"t\\\\n.txt\"",
    "+++ \"b/q\\\"t\\\\n.txt\"",
    "@@ -0,0 +1 @@",
    "+fine",
    // With core.quotePath=false git leaves non-ASCII as it is inside the quotes.
    "diff --git \"a/e\\tmoji-😀.txt\" \"b/e\\tmoji-😀.txt\"",
    "+++ \"b/e\\tmoji-😀.txt\"",
    "@@ -0,0 +1 @@",
    "+fine",
  ].join("\n");
  expect(addedLines(log).map((a) => a.file)).toEqual([
    "fixtures/café.txt",
    "with space.txt",
    'q"t\\n.txt',
    "e\tmoji-😀.txt",
  ]);
  const allow = "private-host fixtures/café.txt\nprivate-host with space.txt\n";
  expect(run({ "a.md": "ok\n", ".secret-scan-allow": allow }, ["--commits", "a..b"], log).code).toBe(0);
  expect(run({ "a.md": "ok\n" }, ["--commits", "a..b"], log).code).toBe(1);
});

it("counts context lines inside a hunk when numbering added lines", () => {
  const log = [
    "\0abcdef1234567890",
    "diff --git a/f b/f",
    "+++ b/f",
    "@@ -10,3 +10,5 @@",
    "+first",
    " context",
    " context",
    "-gone",
    "+second",
    "\\ No newline at end of file",
  ].join("\n");
  expect(addedLines(log).map((a) => [a.line, a.text])).toEqual([
    [10, "first"],
    [13, "second"],
  ]);
});

it("--commits reports an assignment split across added lines, at the line it starts on", () => {
  const value = "a1B2".repeat(8);
  const log = [
    "\0abcdef1234567890",
    "diff --git a/c.ts b/c.ts",
    "+++ b/c.ts",
    "@@ -0,0 +7,2 @@",
    "+const apiKey =",
    `+  "${value}";`,
  ].join("\n");
  expect(addedBlocks(addedLines(log))).toEqual([
    { commit: "abcdef1", file: "c.ts", line: 7, text: `const apiKey =\n  "${value}";` },
  ]);
  const r = run({ "c.ts": "clean\n" }, ["--commits", "a..b"], log);
  expect(r.code).toBe(1);
  expect(r.text).toContain("abcdef1 c.ts:7: secret-assignment");
  expect(r.text).not.toContain(value);
});

it("keeps lines that are not adjacent, or not in the same file or commit, in separate blocks", () => {
  const at = (commit: string, file: string, line: number) => ({ commit, file, line, text: "t" });
  const blocks = addedBlocks([at("c1", "a", 1), at("c1", "a", 2), at("c1", "a", 4), at("c1", "b", 5), at("c2", "b", 6)]);
  expect(blocks.map((b) => [b.commit, b.file, b.line, b.text])).toEqual([
    ["c1", "a", 1, "t\nt"],
    ["c1", "a", 4, "t"],
    ["c1", "b", 5, "t"],
    ["c2", "b", 6, "t"],
  ]);
});

it("a failed git call throws a fixed message and carries none of git's output", () => {
  const patch = "+token = ghp_" + "a1B2".repeat(9);
  const failing = (): string => {
    throw Object.assign(new Error(`Command failed: git log\n${patch}`), { stdout: patch, stderr: patch, output: [patch] });
  };
  let thrown: unknown;
  try {
    gitText(["log", "-p", "a..b"], failing);
  } catch (e) {
    thrown = e;
  }
  expect(thrown).toBeInstanceOf(Error);
  expect(thrown).toMatchObject({ message: "git log failed" });
  for (const key of ["cause", "stdout", "stderr", "output"]) expect(thrown).not.toHaveProperty(key);
  expect(thrown instanceof Error ? String(thrown.stack) : "").not.toContain("ghp_");
  expect(gitText(["x"], () => "ok")).toBe("ok");
});

it("a real failing git prints nothing of its own: stderr is not passed through", () => {
  const script = `import("${new URL("./check-secrets.ts", import.meta.url).href}").then((m) => { try { m.gitText(["log", "no-such-rev-zz..nor-this"]); } catch (e) { console.log(e.message); } });`;
  const child = spawnSync(process.execPath, ["-e", script], { encoding: "utf8" });
  expect(child.stdout.trim()).toBe("git log failed");
  expect(child.stderr).toBe("");
});

it("exits 2 with a value-free line when git fails during --commits", () => {
  const r = run({ "a.md": "ok\n" }, ["--commits", "a..b"], () => gitText(["log"], () => {
    throw Object.assign(new Error("boom ghp_" + "a1B2".repeat(9)), { stdout: "+secret" });
  }));
  expect(r).toEqual({ code: 2, text: "check-secrets: git log failed" });
});

it("fails when a tracked file exists but cannot be read, and still skips a deleted one", () => {
  const r = run({ "a.md": "ok\n", "locked.md": errno("EACCES") });
  expect(r.code).toBe(2);
  expect(r.text).toContain("locked.md: cannot be read (EACCES)");
  expect(r.text).not.toContain("✓");
  expect(run({ "a.md": "ok\n", "gone.md": errno("ENOENT") }).code).toBe(0);
  expect(run({ "a.md": "ok\n", ".secret-scan-allow": errno("EACCES") }).code).toBe(2);
  // Something found and something unreadable: both are reported, and unreadable wins the exit code.
  const both = run({ "a.md": "ssh a.tail1a2b3c.ts.net\n", "locked.md": errno("EACCES") });
  expect(both.code).toBe(2);
  expect(both.text).toContain("a.md:1: private-host");
});

it("treats a file as binary only when a NUL is in its first 8000 bytes, as git does", () => {
  const key = "AKIAABCDEFGHIJKLMNOP";
  const late = Buffer.concat([Buffer.alloc(8000, "a"), Buffer.from(`\0\nid = ${key}\n`)]);
  expect(run({ "late.txt": late }).text).toContain("late.txt:2: aws-key");
  const early = Buffer.concat([Buffer.alloc(7999, "a"), Buffer.from(`\0\nid = ${key}\n`)]);
  expect(run({ "early.bin": early }).code).toBe(0);
  // 5000 two-byte characters are 10000 bytes: the NUL sits past byte 8000 but before character 8000.
  const multibyte = Buffer.from(`${"é".repeat(5000)}\0\nid = ${key}\n`);
  expect(run({ "wide.txt": multibyte }).text).toContain("wide.txt:2: aws-key");
});

it("rejects bad arguments and an empty file set, and prints help", () => {
  expect(run({ "a.md": "x" }, ["--commits"]).code).toBe(2);
  expect(run({ "a.md": "x" }, ["--staged"]).code).toBe(2);
  expect(run({ "a.md": "x" }, ["--commits", "a..b", "extra"]).code).toBe(2);
  expect(run({}).code).toBe(2);
  const help = run({}, ["--help"]);
  expect(help.code).toBe(0);
  expect(help.text).toContain("Usage: check-secrets.ts");
});

// A path is content: one that matches a rule is a finding, and is never printed.
const tokenName = `ghp_${"a1B2".repeat(9)}.txt`;
const BLOB = "tracked file with blob";

it("reports a path that matches a rule without printing it, in every message", () => {
  const found = run({ "a.md": "ok\n", [tokenName]: "carol@acme-corp.com\n" });
  expect(found.code).toBe(1);
  expect(found.text).toMatch(new RegExp(`^\\(${BLOB} [0-9a-f]{12}, name withheld\\) \\(name\\): github-token$`, "mu"));
  expect(found.text).toMatch(new RegExp(`^\\(${BLOB} [0-9a-f]{12}, name withheld\\):1: email$`, "mu"));
  expect(found.text).not.toContain("ghp_");

  const unreadable = run({ [tokenName]: errno("EACCES") });
  expect(unreadable.code).toBe(2);
  expect(unreadable.text).toContain(`(${BLOB} 0123abcd0123, name withheld): cannot be read (EACCES)`);
  expect(unreadable.text).not.toContain("ghp_");
});

it("names the withheld file by the id the index holds, not by a hash of the bytes on disk", () => {
  // `printf 'hello\n' | git hash-object --stdin` is ce013625030b…: the label must not be that.
  const r = run({ [tokenName]: "hello\n" }, [], "", [], false, { [tokenName]: "feedc0de".repeat(5) });
  expect(r.text).toContain("(tracked file with blob feedc0defeed, name withheld) (name): github-token");
  // No index entry to point at: the plain label.
  const none = run({ [tokenName]: "hello\n" }, [], "", [], false, {});
  expect(none.text).toContain("(a tracked file, name withheld) (name): github-token");
});

it("reads each changed path with the newest commit that touches it", () => {
  const log = '\0aaaaaaa1111\n\nplain.md\n"q\\303\\251.md"\n\0bbbbbbb2222\n\nplain.md\n b/lead.md\n\0ccccccc3333\n';
  expect(changedPaths(log)).toEqual([
    { commit: "aaaaaaa", path: "plain.md" },
    { commit: "aaaaaaa", path: "qé.md" },
    { commit: "bbbbbbb", path: " b/lead.md" },
  ]);
});

it("fails on a path that could act on the log even when the file is empty", () => {
  const tree = run({ "::error::x": "" });
  expect(tree).toEqual({
    code: 1,
    text: [
      `(${BLOB} 0123abcd0123, name withheld) (name): unsafe-path`,
      "1 hit in 1 files. Remove the value (and rotate a real secret),",
      "or allow a false positive in .secret-scan-allow: see docs/contributing.md#secret-scan",
    ].join("\n"),
  });
  // Added and deleted again inside the range: only git's name list holds it.
  const ranged = run({ "a.md": "ok\n" }, ["--commits", "a..b"], "\0abcdef1234\n", ["::error::x"]);
  expect(ranged.code).toBe(1);
  expect(ranged.text).toContain("abcdef1 (a path in this commit, name withheld) (name): unsafe-path");
  const excused = run({ "docs/Foo::Bar.md": "", ".secret-scan-allow": "unsafe-path docs/Foo::Bar.md\n" }, [], "", [], true);
  expect(excused.code).toBe(0);
});

it("excuses a path in the allow file only on a line that names a rule", () => {
  // An empty tracked file whose name is a bearer value: "Bearer" is no rule, so the line allows
  // nothing and must not hide the token it spells.
  const value = "a1B2".repeat(9);
  const r = run({ [value]: "", ".secret-scan-allow": `Bearer ${value}\n` }, [], "", [], true);
  expect(r.code).toBe(1);
  expect(r.text).toContain(".secret-scan-allow:1: bearer-token");
  const log = `\0abcdef1234\ndiff --git a/x b/x\n+++ b/.secret-scan-allow\n@@ -0,0 +1 @@\n+Bearer ${value}\n`;
  const ranged = run({ "a.md": "ok\n" }, ["--commits", "a..b"], log, [".secret-scan-allow", value]);
  expect(ranged.text).toContain("abcdef1 .secret-scan-allow:1: bearer-token");
});

it("reports a rule-matching path in the range from git's name list, with or without a hunk", () => {
  const log = `\0abcdef1234\ndiff --git a/x b/x\n+++ b/${tokenName}\n@@ -0,0 +1,2 @@\n+carol@acme-corp.com\n+fine\n`;
  const ranged = run({ "a.md": "ok\n" }, ["--commits", "a..b"], log, [tokenName]);
  expect(ranged.code).toBe(1);
  expect(ranged.text).toContain("abcdef1 (a path in this commit, name withheld) (name): github-token");
  expect(ranged.text).toContain("abcdef1 (a file in this commit, name withheld):1: email");
  expect(ranged.text).not.toContain("ghp_");
  // An empty or binary file, or a pure rename: git lists the name, the patch has no hunk.
  const bare = run({ "a.md": "ok\n" }, ["--commits", "a..b"], "\0abcdef1234\n", [tokenName]);
  expect(bare.code).toBe(1);
  expect(bare.text).toContain("abcdef1 (a path in this commit, name withheld) (name): github-token");
  expect(bare.text).not.toContain("ghp_");
});

it("does not hold a path to the email rule, and lets the allow file name a tracked path", () => {
  expect(run({ "assets/logo@2x.png": "ok\n", "pkg/lodash@4.17.21.tgz": "ok\n" }).code).toBe(0);
  const allowedName = run({ [tokenName]: "ok\n", ".secret-scan-allow": `github-token ${tokenName}\n` }, [], "", [], true);
  expect(allowedName).toEqual({ code: 0, text: "✓ no secrets or system strings in 2 files" });
  // Only a tracked path is excused there: any other text in the allow file is still scanned.
  const hidden = run({ "a.md": "ok\n", ".secret-scan-allow": `github-token ${tokenName}\n` }, [], "", [], true);
  expect(hidden.code).toBe(1);
  expect(hidden.text).toContain(".secret-scan-allow:1: github-token");
  // The commit that adds the entry: the same excuse, for a path the range names.
  const log = `\0abcdef1234\ndiff --git a/x b/x\n+++ b/.secret-scan-allow\n@@ -0,0 +1,2 @@\n+github-token ${tokenName}\n+github-token other-${tokenName}\n`;
  const ranged = run({ "a.md": "ok\n" }, ["--commits", "a..b"], log, [".secret-scan-allow", tokenName]);
  expect(ranged.text).not.toContain(".secret-scan-allow:1:");
  expect(ranged.text).toContain("abcdef1 .secret-scan-allow:2: github-token");
});

it.each(["::stop-commands::x.md", " ::error::x.md", "sub/::warning::x", "##[error]x", "a\u202egnp.md", "a\nb.md", "a\u009bb", "a\u2028b", "a\u061cb", "a\u200bb"])(
  "withholds a path that could act on the log: %j",
  (name) => {
    const r = run({ [name]: "carol@acme-corp.com\n" });
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/^\(tracked file with blob [0-9a-f]{12}, name withheld\):1: email$/mu);
    expect(r.text).not.toContain(name);
  },
);

it("does not print the range back when it matches a rule or could act on the log", () => {
  const ref = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
  for (const range of [`main..${ref}`, "main..x\u001b[31m", "main..::error::x"]) {
    const clean = run({ "a.md": "x" }, ["--commits", range], "\0abcdef1234\n");
    expect(clean).toEqual({ code: 0, text: "✓ no secrets or system strings in 1 files and commits (the given range)" });
    const dirty = run({ "a.md": "carol@acme-corp.com\n" }, ["--commits", range], "\0abcdef1234\n");
    expect(dirty.text).toContain("1 hit in 1 files and commits (the given range).");
  }
});

it.each(["..", "...", "a..", "..b", "a", "a b..c", "-x..y", "--help", "-h"])("rejects the range %j as bad arguments", (range) => {
  const r = run({ "a.md": "x" }, ["--commits", range], "\0abcdef1234\n");
  expect(r.code).toBe(2);
  expect(r.text).toContain("Usage: check-secrets.ts");
});

it("fails when the range holds no commits, and passes one that changes nothing", () => {
  const empty = run({ "a.md": "x" }, ["--commits", "b..a"], "");
  expect(empty).toEqual({ code: 2, text: "check-secrets: the commit range holds no commits, so nothing was scanned" });
  expect(run({ "a.md": "x" }, ["--commits", "a...b"], "\0abcdef1234\n").code).toBe(0);
});
