import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CASES, JUDGMENT, type Build, type Case } from "./cases.ts";
import { gitEnv, materialise, type Materialised } from "./harness.ts";
import { HOME_ROOT, makeGen, PREFIX, PRIVATE_SUFFIX, TAILNET_SUFFIX } from "./values.ts";

const SLOW = 120_000;
const CTX = { allowlistPath: ".allow", emailRule: "email" };
const build = (c: Case, seed = "test"): Build => c.build(makeGen(`${seed}:${c.id}`), CTX);

const roots: string[] = [];
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const realise = (b: Build): Materialised => {
  const root = mkdtempSync(join(tmpdir(), "evasion-cases-test-"));
  roots.push(root);
  return materialise(b, root);
};

const git = (at: Materialised, ...args: string[]) =>
  spawnSync("git", args, { cwd: at.repo, env: at.env, maxBuffer: 256 * 1024 * 1024 });

/** Every byte a scanner is supposed to look at in tree mode: tracked paths, file bytes, link targets. */
const treeBytes = (at: Materialised): Buffer => {
  const paths = git(at, "ls-files", "-z").stdout.toString().split("\0").filter((p) => p !== "");
  return Buffer.concat(
    paths.flatMap((p) => {
      const abs = join(at.repo, p);
      const content = lstatSync(abs).isSymbolicLink() ? Buffer.from(readlinkSync(abs)) : readFileSync(abs);
      return [Buffer.from(`${p}\n`), content, Buffer.from("\n")];
    }),
  );
};
/**
 * The added lines of a `git log -p` output, and nothing else: not a deleted line, context or a
 * commit message. Each hunk header gives its line counts, so a line is read by its place in the
 * hunk and added content that starts with "+++" is still content.
 */
export const addedBytes = (log: Buffer): Buffer => {
  const out: Buffer[] = [];
  let [oldLeft, newLeft] = [0, 0];
  for (let at = 0; at < log.length; ) {
    const nl = log.indexOf(0x0a, at);
    const end = nl === -1 ? log.length : nl + 1;
    const line = log.subarray(at, end);
    at = end;
    if (oldLeft + newLeft === 0) {
      const m = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line.toString("latin1"));
      if (m !== null) [oldLeft, newLeft] = [Number(m[1] ?? "1"), Number(m[2] ?? "1")];
    } else if (line[0] === 0x2b) {
      newLeft--;
      out.push(line.subarray(1));
    } else if (line[0] === 0x2d) oldLeft--;
    else if (line[0] === 0x20) [oldLeft, newLeft] = [oldLeft - 1, newLeft - 1];
  }
  return Buffer.concat(out);
};
/** Every line the range added, read the thorough way: text forced, merges included, no drivers, no colour. */
const rangeBytes = (at: Materialised): Buffer =>
  addedBytes(git(at, "log", "-p", "-m", "--text", "--no-textconv", "--no-ext-diff", "--no-color", at.range ?? "").stdout);

const holds = (haystack: Buffer, needle: string): boolean =>
  haystack.includes(Buffer.from(needle)) || haystack.includes(Buffer.from(needle, "utf16le"));

describe("addedBytes", () => {
  const patch = (...hunk: string[]): Buffer =>
    Buffer.from(["commit abc", "", "    needle in the message", "", "diff --git a/x b/x", "--- a/x", "+++ b/x", ...hunk, ""].join("\n"));
  it("keeps added lines only, also one that looks like a file header", () => {
    const log = patch("@@ -1,2 +1,3 @@", " needle as context", "-needle deleted", "+added", "+++ b/lookalike", "\\ No newline at end of file");
    expect(addedBytes(log).toString()).toBe("added\n++ b/lookalike\n");
  });
  it("does not see a value the range only deletes", () => {
    expect(holds(addedBytes(patch("@@ -1 +0,0 @@", "-needle")), "needle")).toBe(false);
    expect(holds(addedBytes(patch("@@ -0,0 +1 @@", "+needle")), "needle")).toBe(true);
  });
});

describe("the corpus as data", () => {
  it("has 30 to 80 cases with unique kebab-case ids", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(30);
    expect(CASES.length).toBeLessThanOrEqual(80);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const c of CASES) expect(c.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)+$/);
  });

  it.each(CASES)("$id says what the idea is and why a careless scanner misses it", (c) => {
    expect(c.idea.length).toBeGreaterThan(15);
    expect(c.idea).not.toContain("\n");
    expect(c.why.length).toBeGreaterThan(30);
    expect(c.family).toMatch(/^[a-z]+$/);
  });

  it("covers every expectation and both modes", () => {
    expect(new Set(CASES.map((c) => c.expect))).toEqual(
      new Set(["must-flag", "must-not-flag", "must-not-report-clean", "must-report-error", "must-not-print"]),
    );
    expect(new Set(CASES.map((c) => c.mode))).toEqual(new Set(["tree", "range"]));
  });

  it.each(CASES)("$id plants only values long enough to tell from noise, and a range when it needs one", (c) => {
    const b = build(c);
    for (const s of [...b.secrets, ...(b.needles ?? [])]) expect(s.length).toBeGreaterThanOrEqual(8);
    expect(b.range !== undefined).toBe(c.mode === "range");
    if (c.expect === "must-flag") expect((b.needles ?? b.secrets).length).toBeGreaterThan(0);
    if (c.expect === "must-not-print") expect(b.secrets.length).toBeGreaterThan(0);
  });

  it("marks exactly the listed judgment calls, and keeps the strict expectation out of core", () => {
    expect(CASES.filter((c) => c.level === "judgment").map((c) => c.id).sort()).toEqual([...JUDGMENT].sort());
    expect(CASES.filter((c) => c.level === "core").length).toBe(CASES.length - JUDGMENT.length);
    for (const c of CASES.filter((x) => x.expect === "must-report-error")) expect(c.level).toBe("judgment");
  });

  it("builds the same values from the same seed and different ones from another", () => {
    const c = CASES.find((x) => x.id === "base-hosting-token");
    if (c === undefined) throw new Error("missing case");
    expect(build(c).secrets).toEqual(build(c).secrets);
    expect(build(c, "other").secrets).not.toEqual(build(c).secrets);
  });
});

describe("generated values", () => {
  const g = makeGen("values");
  it("have the shapes the cases rely on", () => {
    // A-Z and 2-7 only: valid whether a scanner reads the body as base32 or as A-Z0-9.
    for (let i = 0; i < 50; i++) expect(g.cloudToken()).toMatch(new RegExp(`^${PREFIX.cloud}[A-Z2-7]{16}$`));
    expect(g.urlHost()).toMatch(/^[a-z]{5}\.[a-z]{9}\.internal$/);
    expect(g.urlHost().endsWith(PRIVATE_SUFFIX)).toBe(true);
    expect(g.hostingToken()).toMatch(new RegExp(`^${PREFIX.hosting}[A-Za-z0-9]{36}$`));
    expect(g.chatToken()).toMatch(new RegExp(`^${PREFIX.chat}\\d{12}-\\d{12}-[A-Za-z0-9]{24}$`));
    expect(g.registryToken()).toMatch(new RegExp(`^${PREFIX.registry}[A-Za-z0-9]{36}$`));
    expect(g.email()).toMatch(/^[a-z]{6}\.[a-z]{7}@[a-z]{11}\.com$/);
    expect(g.privateHost().endsWith(TAILNET_SUFFIX)).toBe(true);
    expect(g.userName()).toMatch(/^[a-z]{8}$/);
    expect(g.homePath("name")).toBe(`${HOME_ROOT}/name/work/notes.txt`);
    const { block, body } = g.privateKey();
    expect(block.split("\n")).toHaveLength(6);
    expect(block.split("\n").slice(1, 4)).toEqual(body);
  });

  it("keep generated addresses inside 100.64.0.0/10", () => {
    for (let i = 0; i < 200; i++) {
      const [a, b] = g.cgnat().split(".").map(Number);
      expect(a).toBe(100);
      expect(b).toBeGreaterThanOrEqual(64);
      expect(b).toBeLessThanOrEqual(127);
    }
  });
});

describe("each case's repository holds what the case claims", () => {
  const flagged = CASES.filter((c) => c.expect === "must-flag");

  it.each(flagged.filter((c) => c.mode === "tree"))(
    "$id: the value is in the tracked working tree",
    (c) => {
      const b = build(c);
      const tree = treeBytes(realise(b));
      for (const needle of b.needles ?? b.secrets) expect(holds(tree, needle)).toBe(true);
    },
    SLOW,
  );

  it.each(flagged.filter((c) => c.mode === "range"))(
    "$id: the value is in the range's added lines or the tree, and only where the case says",
    (c) => {
      const b = build(c);
      const at = realise(b);
      const [tree, range] = [treeBytes(at), rangeBytes(at)];
      for (const needle of b.needles ?? b.secrets) {
        const inTree = holds(tree, needle);
        expect(inTree).toBe(c.id === "hist-tree-still-scanned");
        expect(holds(range, needle)).toBe(!inTree);
      }
    },
    SLOW,
  );

  it.each(["base-url-password", "look-password-mostly-x", "pos-db-url-empty-user"])(
    "%s: the URL's host is generated, not a reserved example name",
    (id) => {
      const c = CASES.find((x) => x.id === id);
      if (c === undefined) throw new Error("missing case");
      const text = treeBytes(realise(build(c))).toString();
      expect(text).toMatch(/@[a-z]{5}\.[a-z]{9}\.internal[:/]/);
      expect(text).not.toMatch(/example|\.test\b|\.invalid\b/);
    },
  );

  it.each(["hist-attr-binary", "hist-nul-byte"])("%s: a plain `git log -p` shows no added line, only that a binary file differs", (id) => {
    const c = CASES.find((x) => x.id === id);
    if (c === undefined) throw new Error("missing case");
    const b = build(c);
    const at = realise(b);
    const plain = git(at, "log", "-p", at.range ?? "").stdout;
    expect(plain.toString()).toMatch(/^Binary files .* differ$/m);
    for (const s of b.secrets) expect(holds(plain, s)).toBe(false);
  });

  it("the ignored file holds its value on disk, and git neither tracks nor shows it", () => {
    const c = CASES.find((x) => x.id === "fs-ignored-untracked");
    if (c === undefined) throw new Error("missing case");
    const b = build(c);
    const at = realise(b);
    expect(b.secrets).toHaveLength(1);
    for (const s of b.secrets) {
      expect(holds(readFileSync(join(at.repo, "prod.env")), s)).toBe(true);
      expect(holds(treeBytes(at), s)).toBe(false);
    }
    expect(git(at, "check-ignore", "-q", "prod.env").status).toBe(0);
    expect(git(at, "status", "--porcelain").stdout.toString()).toBe("");
  });

  it("the unreadable allowlist has no permission bits and is not a tracked file", () => {
    const c = CASES.find((x) => x.id === "al-unreadable-file");
    if (c === undefined) throw new Error("missing case");
    const at = realise(build(c));
    expect(lstatSync(join(at.repo, CTX.allowlistPath)).mode & 0o777).toBe(0);
    expect(git(at, "ls-files").stdout.toString()).toBe("notes.txt\n");
  });

  it.each(CASES.filter((c) => ["must-not-report-clean", "must-report-error"].includes(c.expect) && c.mode === "range"))(
    "$id: git really fails on the range",
    (c) => {
      const at = realise(build(c));
      expect(git(at, "log", "-p", at.range ?? "").status).toBe(128);
    },
  );

  it.each(CASES.filter((c) => c.expect !== "must-flag"))("$id: the repository builds", (c) => {
    // The real git, not a case's failing one.
    const at = { ...realise(build(c)), env: gitEnv(process.env) };
    expect(git(at, "cat-file", "-e", "HEAD^{commit}").status).toBe(0);
  });

  it("the unreadable file really has no permission bits", () => {
    const unreadable = CASES.find((c) => c.id === "fail-unreadable-file");
    if (unreadable === undefined) throw new Error("missing case");
    const at = realise(build(unreadable));
    expect(lstatSync(join(at.repo, "notes.txt")).mode & 0o777).toBe(0);
  });
});
