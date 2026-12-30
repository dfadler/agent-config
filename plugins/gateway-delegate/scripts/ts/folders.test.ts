import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cwdProblem } from "./folders.ts";

// <sandbox>/home is the home folder; .claude and state are protected.
let sandbox: string;
let home: string;
let protectedDirs: string[];

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), "delegate-folders-")));
  home = join(sandbox, "home");
  for (const d of [".claude/projects", ".claude-other", "proj/src", "state/child-config"]) {
    mkdirSync(join(home, d), { recursive: true });
  }
  protectedDirs = [join(home, ".claude"), join(home, "state"), join(home, "not-there")];
});

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

const problem = (cwd: string): string | undefined => cwdProblem(cwd, home, protectedDirs);

// Linux CI is case-sensitive: there a differently cased path names nothing.
const anyCase = existsSync(import.meta.filename.toUpperCase());

describe("cwdProblem", () => {
  it.skipIf(!anyCase)("refuses a protected folder or home spelled in another letter case", () => {
    expect(problem(join(home, ".CLAUDE"))).toMatch(/is in the protected folder/);
    expect(problem(join(home, ".Claude", "PROJECTS"))).toMatch(/is in the protected folder/);
    expect(problem(join(sandbox, "HOME"))).toMatch(/home folder or above/);
  });

  it("refuses a folder that contains a secret path, but not one around an internal folder", () => {
    const file = join(home, "proj", "key.json");
    writeFileSync(file, "{}");
    mkdirSync(join(home, "proj", "src", "private"));
    for (const secret of [file, join(home, "proj", "src", "private")]) {
      expect(cwdProblem(join(home, "proj"), home, [secret])).toMatch(/contains the protected path/);
    }
    const internal = join(home, "proj", "src");
    expect(cwdProblem(join(home, "proj"), home, [], [internal])).toBeUndefined();
    expect(cwdProblem(internal, home, [], [internal])).toMatch(/is in the protected folder/);
  });

  it("accepts a project folder under home, and a folder outside home", () => {
    mkdirSync(join(sandbox, "elsewhere"));
    expect(problem(join(home, "proj"))).toBeUndefined();
    expect(problem(join(home, "proj", "src"))).toBeUndefined();
    expect(problem(join(sandbox, "elsewhere"))).toBeUndefined();
  });

  it.each([
    ["the home folder", () => home],
    ["the home folder with a trailing separator", () => `${home}/`],
    ["the parent of home", () => dirname(home)],
    ["the root", () => "/"],
  ])("refuses %s", (_what, cwd) => {
    expect(problem(cwd())).toMatch(/is the home folder or above it/);
  });

  it("refuses a symlink that resolves to the home folder", () => {
    symlinkSync(home, join(sandbox, "homelink"));
    expect(problem(join(sandbox, "homelink"))).toMatch(/home folder/);
  });

  it.each([
    ["a protected folder", () => join(home, ".claude")],
    ["a folder inside one", () => join(home, ".claude", "projects")],
    ["a second protected folder", () => join(home, "state", "child-config")],
  ])("refuses %s", (_what, cwd) => {
    expect(problem(cwd())).toMatch(/is in the protected folder/);
  });

  it("refuses a symlink into a protected folder", () => {
    symlinkSync(join(home, ".claude", "projects"), join(home, "proj", "innocent"));
    expect(problem(join(home, "proj", "innocent"))).toMatch(/is in the protected folder/);
  });

  it("refuses the real folder when the protected one is named through a symlink", () => {
    symlinkSync(join(home, ".claude"), join(sandbox, "alias"));
    expect(cwdProblem(join(home, ".claude", "projects"), home, [join(sandbox, "alias")])).toMatch(
      /protected folder/,
    );
  });

  it("accepts a sibling whose name only starts like a protected folder", () => {
    expect(problem(join(home, ".claude-other"))).toBeUndefined();
  });

  it("skips a protected folder that does not exist", () => {
    mkdirSync(join(home, "not-there-really"));
    expect(problem(join(home, "not-there-really"))).toBeUndefined();
  });

  it("refuses a folder that does not exist, a file, and a relative path", () => {
    writeFileSync(join(home, "proj", "file.txt"), "x");
    expect(problem(join(home, "missing"))).toBe(`cwd not found: ${join(home, "missing")}`);
    expect(problem(join(home, "proj", "file.txt"))).toMatch(/^cwd not found/);
    expect(problem("proj")).toBe("cwd must be an absolute path: proj");
  });

  it("refuses everything when the home folder cannot be resolved", () => {
    expect(cwdProblem(join(home, "proj"), join(sandbox, "no-home"), [])).toMatch(/home folder/);
  });
});
