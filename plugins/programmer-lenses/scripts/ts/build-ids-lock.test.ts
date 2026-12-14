import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main, parseCorpus, USAGE } from "./build-ids-lock.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ids-lock-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const slug = (name: string, text: string): void => {
  mkdirSync(join(dir, name), { recursive: true });
  writeFileSync(join(dir, name, "principles.md"), text);
};
const run = (argv: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const code = main(argv, { out: (t) => out.push(t), err: (t) => err.push(t) });
  return { code, out, err };
};

describe("parseCorpus", () => {
  it("hashes the title, takes the first URL, strips trailing punctuation", () => {
    const [e] = parseCorpus("### A-001 Title\nsee https://e.com/one, and https://e.com/two\n");
    const hash = createHash("sha1").update("Title").digest("hex").slice(0, 8);
    expect(e).toEqual({ id: "A-001", titleHash: hash, url: "https://e.com/one" });
  });
  it("uses '-' when a principle has no URL and ends a block at any heading", () => {
    const out = parseCorpus("### A-001 T\nno link\n## Other\nhttps://e.com/x\n### A-002 U\n");
    expect(out.map((x) => [x.id, x.url])).toEqual([
      ["A-001", "-"],
      ["A-002", "-"],
    ]);
  });
});

describe("main", () => {
  it("prints usage for --help and exits 0", () => {
    expect(run(["--help"])).toMatchObject({ code: 0, out: [USAGE] });
  });
  it("exits 2 for missing, extra or nonexistent arguments", () => {
    expect(run([]).code).toBe(2);
    expect(run([dir, "a", "b"]).code).toBe(2);
    expect(run([join(dir, "nope")]).code).toBe(2);
  });
  it("exits 1 when the corpus has no ids", () => {
    mkdirSync(join(dir, "empty"));
    const r = run([dir, join(dir, "out.lock")]);
    expect(r.code).toBe(1);
    expect(r.err[0]).toContain("no ids found");
  });
  it("writes a sorted lock, skipping stubs and slugs without principles.md", () => {
    slug("b", "### B-002 Two\nhttps://e.com/2\n### B-003 (withdrawn) Gone\n");
    slug("a", "### A-001 One\n");
    mkdirSync(join(dir, "c"));
    const lock = join(dir, "out.lock");
    const r = run([dir, lock]);
    expect(r.code).toBe(0);
    expect(r.out[0]).toContain("wrote 2 ids");
    const lines = readFileSync(lock, "utf8").trimEnd().split("\n");
    expect(lines.map((l) => l.split(" ")[0])).toEqual(["A-001", "B-002"]);
    expect(lines[0]?.endsWith(" -")).toBe(true);
    expect(lines[1]?.endsWith(" https://e.com/2")).toBe(true);
  });
  it("still writes the lock but exits 1 on a duplicate live id", () => {
    slug("a", "### X-001 One\n");
    slug("b", "### X-001 Again\n");
    const lock = join(dir, "out.lock");
    const r = run([dir, lock]);
    expect(r.code).toBe(1);
    expect(r.err[0]).toContain("duplicate live id X-001");
    expect(readFileSync(lock, "utf8")).toContain("X-001");
  });
});
