import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findClosing, main, parseCloses, USAGE } from "./closing-keywords.ts";

const refs = (text: string) => findClosing(text).map((m) => m.ref);
const reads = (text: string) => () => text;

describe("findClosing", () => {
  it.each(["close", "closes", "closed", "fix", "fixes", "fixed", "resolve", "resolves", "resolved"])(
    "matches the keyword %s",
    (kw) => {
      expect(findClosing(`${kw} #12`)).toEqual([{ line: 1, keyword: kw, ref: "#12" }]);
    },
  );

  it("matches uppercase and a colon after the keyword", () => {
    expect(refs("CLOSES #1\nFixes: #2\nResolved:  #3")).toEqual(["#1", "#2", "#3"]);
  });

  it("matches OWNER/REPO#N and normalizes its case", () => {
    expect(refs("fixes Octo-Org/octo-repo#12")).toEqual(["octo-org/octo-repo#12"]);
  });

  it("matches an issue or PR URL as owner/repo#N", () => {
    expect(refs("closes https://github.com/octo-org/octo-repo/pull/12 and fixes https://github.com/octo-org/octo-repo/issues/7"))
      .toEqual(["octo-org/octo-repo#12", "octo-org/octo-repo#7"]);
  });

  it("matches whatever words come before the keyword", () => {
    expect(refs("## Sequencing\n\nNothing here supersedes or closes #12.")).toEqual(["#12"]);
    expect(refs("This does not close #12 and won't fix #13.")).toEqual(["#12", "#13"]);
  });

  it("reports the line of the keyword, also when the reference is on the next line", () => {
    expect(findClosing("a\nb\nthis closes\n#12")).toEqual([{ line: 3, keyword: "closes", ref: "#12" }]);
  });

  it.each(["leaves PR 12 open", "see #12", "closes the gap in #12", "hotfix #12", "prefix #12", "closes #12abc", "fixes 12"])(
    "does not match %j",
    (text) => {
      expect(findClosing(text)).toEqual([]);
    },
  );

  it("needs the keyword before each reference", () => {
    expect(refs("closes #1, #2")).toEqual(["#1"]);
    expect(refs("closes #1, closes #2")).toEqual(["#1", "#2"]);
  });

  it("matches inside code spans and fences", () => {
    expect(refs("`fixes #4`\n```\ncloses #5\n```")).toEqual(["#4", "#5"]);
  });
});

describe("parseCloses", () => {
  it("accepts a bare number, #N, OWNER/REPO#N and a URL", () => {
    expect(parseCloses("12, #13,Octo-Org/octo-repo#14,https://github.com/octo-org/octo-repo/issues/15"))
      .toEqual(new Set(["#12", "#13", "octo-org/octo-repo#14", "octo-org/octo-repo#15"]));
  });

  it.each(["", "abc", "12,", "#12 #13"])("rejects %j", (value) => {
    expect(parseCloses(value)).toBeNull();
  });
});

describe("main", () => {
  it("prints usage for -h and --help", () => {
    expect(main(["-h"])).toEqual({ code: 0, out: USAGE, err: "" });
    expect(main(["body.md", "--help"]).code).toBe(0);
  });

  it("exits 0 with no output when nothing matches", () => {
    expect(main(["body.md"], reads("Leaves PR 12 open; see #12."))).toEqual({ code: 0, out: "", err: "" });
  });

  it("exits 1 and names the line for a match that is not in --closes", () => {
    const r = main(["body.md"], reads("Summary\n\nNothing here supersedes or closes #12.\n"));
    expect(r.code).toBe(1);
    expect(r.out).toBe("3: closes #12 (NOT intended)\n");
    expect(r.err).toContain('Rephrase ("leaves PR N open") or add to --closes');
  });

  it("allows only the references named in --closes", () => {
    const text = "Closes #1\nfixes octo-org/octo-repo#2\n";
    const one = main(["--closes", "1", "body.md"], reads(text));
    expect(one.code).toBe(1);
    expect(one.out).toBe("1: Closes #1 (intended)\n2: fixes octo-org/octo-repo#2 (NOT intended)\n");
    expect(one.err).toContain("1 reference(s)");
    expect(main(["body.md", "--closes", "#1,Octo-Org/octo-repo#2"], reads(text)).code).toBe(0);
  });

  it("does not let a bare number allow the same number in a named repo", () => {
    expect(main(["--closes", "2", "body.md"], reads("fixes octo-org/octo-repo#2")).code).toBe(1);
  });

  it("passes - to the reader for stdin", () => {
    const r = main(["-"], (path) => (path === "-" ? "resolves #9" : ""));
    expect(r.out).toBe("1: resolves #9 (NOT intended)\n");
  });

  it.each([[[]], [["a.md", "b.md"]], [["--closes"]], [["--closes", "x", "a.md"]], [["--unknown"]], [["--closes", "1"]]])(
    "exits 2 on bad arguments %j",
    (argv) => {
      const r = main(argv, reads(""));
      expect(r.code).toBe(2);
      expect(r.err).toContain(USAGE);
    },
  );

  it("exits 2 when the file cannot be read", () => {
    const r = main(["missing.md"], () => {
      throw new Error("ENOENT: missing.md");
    });
    expect(r.code).toBe(2);
    expect(r.err).toContain("ENOENT: missing.md");
  });

  it("reads real stdin when run as a script", () => {
    const script = fileURLToPath(new URL("./closing-keywords.ts", import.meta.url));
    const r = spawnSync(process.execPath, [script, "-"], { input: "does not close #12\n", encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("1: close #12 (NOT intended)\n");
  });
});
