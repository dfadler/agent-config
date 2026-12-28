import { expect, it } from "vitest";
import { addedLines, findSecrets, main, parseAllow } from "./check-secrets.ts";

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
  "sk-this-is-not-a-key-just-words",
])("passes placeholders in %j", (text) => {
  expect(rules(text)).toEqual([]);
});

it("reports the 1-based line and never the value", () => {
  expect(findSecrets("ok\nok\nssh a.tail1a2b3c.ts.net\n")).toEqual([{ rule: "private-host", line: 3 }]);
});

it("parses allow lines, dropping comments and blanks", () => {
  expect([...parseAllow("# why\n\nemail  a/b.ts # note\n* c.ts\n")]).toEqual(["email a/b.ts", "* c.ts"]);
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

const run = (
  files: Record<string, string>,
  argv: string[] = [],
  log = "",
): { code: number; text: string } => {
  const lines: string[] = [];
  const code = main(argv, (s) => lines.push(s), {
    files: () => Object.keys(files).filter((f) => f !== ".secret-scan-allow" || files[f] !== undefined),
    read: (f) => {
      const text = files[f];
      if (text === undefined) throw new Error("ENOENT");
      return text;
    },
    log: () => log,
  });
  return { code, text: lines.join("\n") };
};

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

it("rejects bad arguments and an empty file set, and prints help", () => {
  expect(run({ "a.md": "x" }, ["--commits"]).code).toBe(2);
  expect(run({ "a.md": "x" }, ["--staged"]).code).toBe(2);
  expect(run({ "a.md": "x" }, ["--commits", "a..b", "extra"]).code).toBe(2);
  expect(run({}).code).toBe(2);
  const help = run({}, ["--help"]);
  expect(help.code).toBe(0);
  expect(help.text).toContain("Usage: check-secrets.ts");
});
