import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseCorpus } from "./build-ids-lock.ts";
import { CAPS, checkDisagreements, checkIdsIn, checkLens, main, parseLock } from "./check-lens-refs.ts";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string): string => readFileSync(join(FIX, name), "utf8");
const VALID = fixture("valid-lens.md");
const VALID_IDS = fixture("valid-lens.ids.md");
const LOCK = parseLock(
  [
    "DEMO-001 aaaaaaaa https://example.com/demo/small-steps",
    "DEMO-002 bbbbbbbb https://example.com/demo/short-functions",
    "DEMO-003 cccccccc https://example.com/demo/names",
    "OTHER-001 dddddddd https://example.com/other",
  ].join("\n"),
);
const codes = (lens = VALID, ids = VALID_IDS): string[] => [...new Set(checkLens("demo", lens, ids, LOCK).map((f) => f.code))];

describe("checkLens", () => {
  it("accepts the valid fixture", () => {
    expect(checkLens("demo", VALID, VALID_IDS, LOCK)).toEqual([]);
  });

  it("reports every rule the bad fixture breaks", () => {
    expect(codes(fixture("bad-lens.md"), fixture("bad-lens.ids.md")).sort()).toEqual(
      [
        "FIRST_PERSON",
        "FOCUS",
        "FOREIGN_ID",
        "HEADINGS",
        "ID_NOT_IN_TABLE",
        "ID_NOT_LOCKED",
        "MARK",
        "META_LINE",
        "PARAPHRASE_WORDS",
        "QUESTION_LABEL",
        "QUESTION_ORDER",
        "Q_ID_NOT_IN_TABLE",
        "ROW_DUPLICATE",
        "ROW_FOREIGN_ID",
        "ROW_N",
        "ROW_SHAPE",
        "ROW_URL",
      ].sort(),
    );
  });

  // One mutation of the valid fixture per rule, so each rule fails alone.
  const mutations: [string, string, (l: string, i: string) => [string, string]][] = [
    ["HEADINGS", "heading out of order", (l, i) => [l.replace("## Defers to", "## Zzz"), i]],
    ["META_LINE", "bad evidence class", (l, i) => [l.replace("class: primary", "class: rumour"), i]],
    ["CAP_LINES", "too many lines", (l, i) => [l + "- x\n".repeat(CAPS.lensLines), i]],
    ["CAP_CHARS", "too many characters", (l, i) => [l + "x".repeat(CAPS.lensChars), i]],
    ["CAP_ROWS", "too many rows", (l, i) => [l, i + "| DEMO-001 | p | - | 1 | https://e.com/x |\n".repeat(CAPS.idsRows)]],
    ["CAP_IDS_CHARS", "ids file too long", (l, i) => [l, i + "x".repeat(CAPS.idsChars)]],
    ["ID_NOT_LOCKED", "id missing from lock", (l, i) => [l, i.replace("DEMO-003 |", "DEMO-004 |")]],
    ["Q_ID_NOT_IN_TABLE", "question cites unlisted id", (l, i) => [l.replace("DEMO-003.", "DEMO-004."), i]],
    ["ID_NOT_IN_TABLE", "other section cites unlisted id", (l, i) => [l.replace("(DEMO-003)", "(DEMO-004)"), i]],
    ["FOREIGN_ID", "foreign id in lens file", (l, i) => [l.replace("(DEMO-003)", "(OTHER-001)"), i]],
    ["ROW_URL", "row without https", (l, i) => [l, i.replace("https://example.com/demo/names", "names")]],
    ["ROW_N", "row without n", (l, i) => [l, i.replace("| 1 |", "| - |")]],
    ["MARK", "mark outside set", (l, i) => [l, i.replace("| C, D |", "| Z |")]],
    ["FIRST_PERSON", "first person", (l, i) => [l.replace("Passes when: each", "Passes when: we say each"), i]],
  ];
  it.each(mutations)("%s: %s", (code, _why, mutate) => {
    const [l, i] = mutate(VALID, VALID_IDS);
    expect(codes(l, i)).toContain(code);
  });

  it("INSPIRATION_CLASS: wall must carry the inspiration class", () => {
    const l = VALID.replace("# Lens: demo", "# Lens: wall");
    expect(checkLens("wall", l, VALID_IDS, LOCK).map((f) => f.code)).toContain("INSPIRATION_CLASS");
    expect(checkLens("wall", l.replace("class: primary", "class: inspiration"), VALID_IDS, LOCK).map((f) => f.code)).not.toContain("INSPIRATION_CLASS");
  });

  it("exempts first person inside quotes and fences", () => {
    const l = VALID.replace("Passes when: each step ships alone.", 'Passes when: the author says "we ship small".\n```\nI ship small\n```');
    expect(codes(l)).not.toContain("FIRST_PERSON");
  });
});

describe("checkIdsIn", () => {
  it("accepts locked ids and names each unlocked one once", () => {
    expect(checkIdsIn("DEMO-001 and OTHER-001", LOCK)).toEqual([]);
    expect(checkIdsIn("DEMO-009 DEMO-009 DEMO-001", LOCK)).toEqual([{ code: "ID_NOT_LOCKED", detail: "DEMO-009 is not in ids.lock" }]);
  });
});

describe("checkDisagreements", () => {
  const block = (line: string): string =>
    `## DM01\naxis: size\ntags: structure-only\nsides: a | b\nmax-severity: note | concern\n\n${line}\n`;

  it("accepts locked ids with a URL on their line", () => {
    expect(checkDisagreements(block("Sides: demo, DEMO-001, -, https://example.com/demo/small-steps"), LOCK)).toEqual([]);
  });
  it("rejects an unlocked id", () => {
    expect(checkDisagreements(block("Sides: demo, DEMO-999, -, https://example.com/x"), LOCK).map((f) => f.code)).toContain("ID_NOT_LOCKED");
  });
  it("rejects an id with no URL", () => {
    expect(checkDisagreements(block("Sides: demo, DEMO-001, -"), LOCK).map((f) => f.code)).toContain("NO_URL");
  });
  it("accepts an id whose URL is on a separate position line", () => {
    const b = block("Not disputed: DEMO-001.\n- ref | demo | DEMO-001 | - | - | x | https://example.com/demo/small-steps");
    expect(checkDisagreements(b, LOCK)).toEqual([]);
  });
  it("rejects an unknown max-severity", () => {
    expect(checkDisagreements(block("x").replace("note | concern", "huge"), LOCK).map((f) => f.code)).toContain("DM_SEVERITY");
  });
  it("rejects a block missing a header field", () => {
    expect(checkDisagreements("## DM01\naxis: size\n", LOCK).map((f) => f.code)).toContain("DM_FIELD");
  });
});

describe("parseCorpus", () => {
  const entries = (t: string) => parseCorpus(t).map((e) => e.id);
  it("reads every heading format", () => {
    const text = [
      "### A-001 Title",
      "[s](https://e.com/1)",
      "#### B-002 - Title",
      "**C-003** Title",
      "**D-004. Title**",
      "**E-005 — Title**",
      "**F-006 Title.**",
    ].join("\n");
    expect(entries(text)).toEqual(["A-001", "B-002", "C-003", "D-004", "E-005", "F-006"]);
    expect(parseCorpus(text)[0]?.url).toBe("https://e.com/1");
  });
  it("skips withdrawn and merged stubs", () => {
    expect(entries("### A-001 (withdrawn) T\n### A-002 (merged into A-001) T\n**A-003. Merged into A-001.**\n### A-004 Live")).toEqual(["A-004"]);
  });
});

describe("main", () => {
  const run = (argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    return { code: main(argv, { out: (t) => out.push(t), err: (t) => err.push(t) }), out, err };
  };
  const refs = (): { dir: string; lock: string } => {
    const dir = mkdtempSync(join(tmpdir(), "lens-refs-"));
    writeFileSync(join(dir, "lens-demo.md"), VALID);
    writeFileSync(join(dir, "lens-demo.ids.md"), VALID_IDS);
    const lock = [...LOCK.entries()].map(([id, u]) => `${id} 00000000 ${u}`).join("\n") + "\n";
    writeFileSync(join(dir, "ids.lock"), lock);
    return { dir, lock: join(dir, "ids.lock") };
  };
  it("exits 2 without arguments", () => {
    expect(run([]).code).toBe(2);
  });
  it("--ids-in exits 0 for locked ids, 1 for an unlocked one and 2 for a missing file", () => {
    const { dir, lock } = refs();
    writeFileSync(join(dir, "good.md"), "cites DEMO-001");
    writeFileSync(join(dir, "bad.md"), "cites DEMO-009");
    expect(run(["--ids-in", join(dir, "good.md"), "--lock", lock]).code).toBe(0);
    const bad = run(["--ids-in", join(dir, "bad.md"), "--lock", lock]);
    expect(bad.code).toBe(1);
    expect(bad.out.join("\n")).toContain("ID_NOT_LOCKED: DEMO-009");
    expect(run(["--ids-in", join(dir, "missing.md"), "--lock", lock]).code).toBe(2);
  });
  it("exits 0 on --help", () => {
    expect(run(["--help"]).code).toBe(0);
  });
  it("exits 2 when the lock is missing", () => {
    expect(run(["demo", "--lock", "/nonexistent/ids.lock"]).code).toBe(2);
  });
  it("checks a lens and reports ok", () => {
    const { dir, lock } = refs();
    expect(run(["demo", "--refs", dir, "--lock", lock])).toMatchObject({ code: 0, out: ["demo: ok"] });
  });
  it("exits 2 for a lens with missing files", () => {
    const { dir, lock } = refs();
    expect(run(["nope", "--refs", dir, "--lock", lock]).code).toBe(2);
  });
  it("exits 1 and prints findings for a bad lens", () => {
    const { dir, lock } = refs();
    writeFileSync(join(dir, "lens-demo.md"), VALID.replace("## Defers to", "## Zzz"));
    const r = run(["demo", "--refs", dir, "--lock", lock]);
    expect(r.code).toBe(1);
    expect(r.out[0]).toContain("demo: HEADINGS");
  });
  it("checks disagreements.md, and exits 2 when it is missing", () => {
    const { dir, lock } = refs();
    expect(run(["--disagreements", "--refs", dir, "--lock", lock]).code).toBe(2);
    writeFileSync(join(dir, "disagreements.md"), "## DM01\naxis: a\ntags: t\nsides: a | b\nmax-severity: note\n");
    expect(run(["--disagreements", "--refs", dir, "--lock", lock]).code).toBe(0);
  });
});
