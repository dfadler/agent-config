import { execFileSync, spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fileId } from "./folders.ts";
import { handle } from "./mcp.ts";
import { createSearch, searchServer, TOOLS } from "./search.ts";

/*
 * <sandbox>/work is the root: note.txt, sub/deep.txt, keyfile.json (excluded),
 * a copy under .claude/worktrees, and two symlinks that leave the root for
 * <sandbox>/out, which holds the canary.
 */
let sandbox: string;
let work: string;
let out: string;

const write = (path: string, body: string): void => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
};

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), "delegate-search-")));
  work = join(sandbox, "work");
  out = join(sandbox, "out");
  write(join(work, "note.txt"), "The word is zebra.\n");
  write(join(work, "sub", "deep.txt"), "first line\nthe marker is quokka\n");
  write(join(work, ".claude", "worktrees", "copy", "deep.txt"), "the marker is quokka\n");
  write(join(work, "keyfile.json"), '{"k":"excludedvalue"}\n');
  write(join(out, "outside.txt"), "outsidemarker canary\n");
  symlinkSync(out, join(work, "link"));
  symlinkSync(join(out, "outside.txt"), join(work, "link.txt"));
});

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

const confined = () => createSearch({ root: work, excluded: [join(work, "keyfile.json")] });

describe("the folder the launcher checked", () => {
  it("is served when it is still the one at that path", () => {
    const s = createSearch({ root: work, rootId: fileId(work) ?? "none" });
    expect(s.listFiles({})).toContain("note.txt");
  });

  it("is not served once a link to another folder took its place", () => {
    const rootId = fileId(work) ?? "none";
    renameSync(work, join(sandbox, "moved"));
    symlinkSync(out, work);
    const s = createSearch({ root: work, rootId });
    expect(() => s.listFiles({})).toThrow(/was replaced after it was checked/);
    expect(() => s.search({ pattern: "outsidemarker" })).toThrow(/was replaced after it was checked/);
  });

  it("is not served once a different folder took its place", () => {
    const rootId = fileId(work) ?? "none";
    renameSync(work, join(sandbox, "moved"));
    mkdirSync(work);
    writeFileSync(join(work, "planted.txt"), "planted\n");
    expect(() => createSearch({ root: work, rootId }).listFiles({})).toThrow(/was replaced/);
  });
});

describe("listing and search inside the root", () => {
  it("lists the project's own files: no symlink, no excluded file, no worktree copy", () => {
    expect(confined().listFiles({}).split("\n")).toEqual(["note.txt", join("sub", "deep.txt")]);
  });

  it("finds a line by literal text and reports file:line: text", () => {
    expect(confined().search({ pattern: "quokka" })).toBe(
      `${join("sub", "deep.txt")}:2: the marker is quokka`,
    );
  });

  it("matches case only when asked to ignore it", () => {
    expect(confined().search({ pattern: "THE MARKER" })).toBe("no matches");
    expect(confined().search({ pattern: "THE MARKER", ignore_case: true })).toContain("deep.txt:2");
  });

  it("treats the pattern as plain text, not a regular expression", () => {
    expect(confined().search({ pattern: "z.bra" })).toBe("no matches");
  });

  it("searches one file when the path names a file", () => {
    expect(confined().search({ pattern: "first", path: "sub/deep.txt" })).toBe(
      `${join("sub", "deep.txt")}:1: first line`,
    );
  });

  it("says so when a folder has no files", () => {
    mkdirSync(join(work, "empty"));
    expect(confined().listFiles({ path: "empty" })).toBe("no files");
  });

  it.each([".git", "node_modules", ".venv", "__pycache__"])("skips %s", (name) => {
    write(join(work, name, "x.txt"), "the marker is quokka\n");
    expect(confined().search({ pattern: "quokka" })).not.toContain(name);
  });

  it("skips binary files and files over 1 MiB", () => {
    write(join(work, "bin.dat"), "quokka\0binary\n");
    write(join(work, "huge.txt"), `quokka\n${"x".repeat(1024 * 1024)}`);
    expect(confined().search({ pattern: "quokka" })).toBe(
      `${join("sub", "deep.txt")}:2: the marker is quokka\n` +
        "[SKIPPED: 2 not searched (over 1 MiB, binary or unreadable): bin.dat, huge.txt]",
    );
  });

  it.skipIf(process.getuid?.() === 0)("names a folder it could not open", () => {
    mkdirSync(join(work, "locked"), { mode: 0o000 });
    expect(confined().listFiles({})).toContain("[SKIPPED: 1 not searched");
    expect(confined().search({ pattern: "quokka" })).toMatch(/\[SKIPPED: .*locked\]$/);
    chmodSync(join(work, "locked"), 0o700);
  });

  it("cuts a long line at 300 characters", () => {
    write(join(work, "long.txt"), `needle${"y".repeat(1000)}\n`);
    expect(confined().search({ pattern: "needle" })).toBe(`long.txt:1: needle${"y".repeat(294)}`);
  });
});

describe("confinement", () => {
  it("never follows a symlink out of the root while walking", () => {
    expect(confined().search({ pattern: "outsidemarker" })).toBe("no matches");
    expect(confined().listFiles({})).not.toContain("outside");
  });

  it.each([
    ["the parent folder", () => ".."],
    ["a symlinked folder", () => "link"],
    ["a symlinked file", () => "link.txt"],
    ["a path climbing out", () => "sub/../../out"],
    ["an absolute outside path", () => out],
    ["a system folder", () => "/etc"],
  ])("refuses %s for search and for listing", (_what, path) => {
    const s = confined();
    expect(() => s.search({ pattern: "a", path: path() })).toThrow(/outside|not found/);
    expect(() => s.listFiles({ path: path() })).toThrow(/outside|not found/);
  });

  it("returns a refusal, not the outside file's text, through the server", async () => {
    const reply = await handle(
      JSON.stringify({
        id: 1,
        method: "tools/call",
        params: { name: "search", arguments: { pattern: "outsidemarker", path: "link" } },
      }),
      searchServer({ root: work }),
    );
    expect(reply).toContain('"isError":true');
    expect(reply).toContain("search failed: outside the working folder: link");
    expect(reply).not.toContain("canary");
  });

  it("never lists or searches an excluded file, by walk or by path", () => {
    const s = confined();
    expect(s.listFiles({})).not.toContain("keyfile.json");
    expect(s.listFiles({ path: "keyfile.json" })).toBe("no files");
    expect(s.search({ pattern: "excludedvalue" })).toBe("no matches");
    expect(s.search({ pattern: "excludedvalue", path: "keyfile.json" })).toBe("no matches");
  });

  it("excludes a file named through a symlink, and ignores an exclusion that is not there", () => {
    symlinkSync(join(work, "keyfile.json"), join(sandbox, "alias.json"));
    const s = createSearch({
      root: work,
      excluded: [join(sandbox, "alias.json"), join(sandbox, "missing.json")],
    });
    expect(s.search({ pattern: "excludedvalue" })).toBe("no matches");
  });

  it("excludes a hard link to an excluded file, and a file rewritten since the start", () => {
    const s = confined();
    linkSync(join(work, "keyfile.json"), join(work, "copy.json"));
    expect(s.search({ pattern: "excludedvalue" })).toBe("no matches");
    rmSync(join(work, "copy.json"));
    write(join(work, "new.json"), "excludedvalue\n");
    renameSync(join(work, "new.json"), join(work, "keyfile.json"));
    expect(s.search({ pattern: "excludedvalue" })).toBe("no matches");
  });

  it.skipIf(!existsSync(import.meta.filename.toUpperCase()))(
    "excludes the file named in another letter case",
    () => {
      expect(confined().search({ pattern: "excludedvalue", path: "KEYFILE.JSON" })).toBe(
        "no matches",
      );
      expect(confined().listFiles({ path: "KeyFile.json" })).toBe("no files");
    },
  );

  it("still searches the same file when it is not excluded", () => {
    expect(createSearch({ root: work }).search({ pattern: "excludedvalue" })).toContain(
      "keyfile.json:1",
    );
  });

  it("refuses a named pipe instead of reading it", () => {
    execFileSync("mkfifo", [join(work, "pipe")]);
    const s = confined();
    expect(() => s.search({ pattern: "a", path: "pipe" })).toThrow("not a regular file: pipe");
    expect(() => s.listFiles({ path: "pipe" })).toThrow("not a regular file: pipe");
  });

  it("does not follow a link swapped in for a listed file", () => {
    // The clock is read after the walk and before the first file is opened.
    let calls = 0;
    const s = createSearch({
      root: work,
      now: () => {
        // The start and two folders come first.
        if (calls++ === 3) {
          rmSync(join(work, "note.txt"));
          symlinkSync(join(out, "outside.txt"), join(work, "note.txt"));
        }
        return 0;
      },
    });
    expect(s.search({ pattern: "outsidemarker" })).not.toContain("canary");
  });

  it("refuses a bad pattern or path argument", () => {
    const s = confined();
    expect(() => s.search({ pattern: "" })).toThrow("pattern must be a non-empty string");
    expect(() => s.search({ pattern: 7 })).toThrow("pattern must be a non-empty string");
    expect(() => s.listFiles({ path: 7 })).toThrow("path must be a string");
  });
});

describe("caps", () => {
  // Ten files in aaa/ sort before zzz.txt, but zzz.txt is nearer the root.
  const big = (): string => {
    const dir = join(sandbox, "big");
    for (let i = 0; i < 10; i++) write(join(dir, "aaa", `f${String(i)}.txt`), "filler\n");
    write(join(dir, ".claude", "worktrees", "copy", "zzz.txt"), "capmarker\n");
    write(join(dir, "zzz.txt"), "capmarker\n");
    return dir;
  };

  it("reaches a nearby file before a big folder's, and marks the cut-short result", () => {
    const s = createSearch({ root: big(), maxFiles: 5 });
    const hit = s.search({ pattern: "capmarker" });
    expect(hit.split("\n")[0]).toBe("zzz.txt:1: capmarker");
    expect(hit).not.toContain("worktrees");
    expect(hit.split("\n")[1]).toMatch(/^\[INCOMPLETE: stopped at 5 files/);
  });

  it("marks a capped listing and lists exactly the cap", () => {
    const lines = createSearch({ root: big(), maxFiles: 5 }).listFiles({}).split("\n");
    expect(lines).toHaveLength(6);
    expect(lines[0]).toBe("zzz.txt");
    expect(lines[5]).toMatch(/^\[INCOMPLETE/);
  });

  it("does not mark a complete result", () => {
    const s = createSearch({ root: big(), maxFiles: 5 });
    expect(s.search({ pattern: "filler", path: "aaa/f1.txt" })).not.toContain("[INCOMPLETE");
    expect(createSearch({ root: big() }).listFiles({})).not.toContain("[INCOMPLETE");
  });

  it("applies the time budget while listing folders", () => {
    let calls = 0;
    const s = createSearch({ root: big(), now: () => (calls++ < 2 ? 0 : 16000) });
    expect(s.listFiles({})).toMatch(/^zzz\.txt\n\[INCOMPLETE: stopped after 15s listing folders/);
    calls = 0;
    expect(s.search({ pattern: "filler" })).toContain("stopped after 15s listing folders");
  });

  it("stops at 200 matches and says so", () => {
    write(join(work, "many.txt"), "hit\n".repeat(250));
    const lines = confined().search({ pattern: "hit", path: "many.txt" }).split("\n");
    expect(lines).toHaveLength(201);
    expect(lines[200]).toMatch(/^\[INCOMPLETE: stopped at 200 matches/);
  });

  it("stops after 15 seconds and says how far it got", () => {
    // The start, three folders, then two files.
    const ticks = [0, 0, 0, 0, 0, 0, 16000];
    const s = createSearch({ root: big(), now: () => ticks.shift() ?? 16000 });
    expect(s.search({ pattern: "filler" })).toMatch(
      /^aaa\/f0\.txt:1: filler\n\[INCOMPLETE: stopped after 15s, 2 of 11 files searched/,
    );
  });
});

describe("the server", () => {
  it("offers list_files and search", async () => {
    const reply = await handle('{"id":1,"method":"tools/list"}', searchServer({ root: work }));
    expect(reply).toContain('"name":"list_files"');
    expect(TOOLS.map((t) => t.name)).toEqual(["list_files", "search"]);
  });

  it("answers a list_files call", async () => {
    const reply = await handle(
      '{"id":1,"method":"tools/call","params":{"name":"list_files","arguments":{"path":"sub"}}}',
      searchServer({ root: work }),
    );
    expect(reply).toContain("sub/deep.txt");
    expect(reply).not.toContain("isError");
  });

  it("runs as a process: root and exclusions from argv, the cap from SEARCH_MAX_FILES", async () => {
    for (let i = 0; i < 3; i++) write(join(work, "more", `m${String(i)}.txt`), "x\n");
    const child = spawn(
      process.execPath,
      [join(import.meta.dirname, "search.ts"), work, join(work, "keyfile.json")],
      { env: { ...process.env, SEARCH_MAX_FILES: "2" }, stdio: ["pipe", "pipe", "inherit"] },
    );
    const line = new Promise<string>((resolve) => {
      createInterface({ input: child.stdout }).once("line", resolve);
    });
    child.stdin.write('{"id":1,"method":"tools/call","params":{"name":"list_files"}}\n');
    const reply = await line;
    child.kill();
    expect(reply).toContain("note.txt");
    expect(reply).toContain("[INCOMPLETE: stopped at 2 files");
    expect(reply).not.toContain("keyfile.json");
  });
});
