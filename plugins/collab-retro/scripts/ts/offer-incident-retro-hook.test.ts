import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run, type Deps, type Run } from "./offer-incident-retro-hook.ts";

const PRS = JSON.stringify([
  { number: 7, title: "Bad idea", url: "https://x/pull/7", mergedAt: null },
  { number: 8, title: "Shipped", url: "https://x/pull/8", mergedAt: "2026-10-22T00:00:00Z" },
]);

const SHA = "abc1234def5678900000000000000000000000ff";

const call = (runFn: Run, stdin = JSON.stringify({ cwd: "/r" }), env = {}) => {
  const out: string[] = [];
  const err: string[] = [];
  const deps: Deps = {
    env,
    stdin,
    run: runFn,
    now: new Date("2026-10-23T00:00:00Z"),
    out: (t) => out.push(t),
    err: (t) => err.push(t),
  };
  return { code: run(deps), out: out.join(""), err: err.join("") };
};

const fake =
  (o: { gh?: { status: number; stdout: string }; log?: string }): Run =>
  (cmd, args) => {
    if (cmd === "gh") return o.gh ?? { status: 0, stdout: "[]" };
    if (args[0] === "config") return { status: 0, stdout: "me@x.com\n" };
    return { status: 0, stdout: o.log ?? "" };
  };

describe("offer-incident-retro-hook", () => {
  it("offers for a closed-unmerged PR and ignores merged ones", () => {
    const r = call(fake({ gh: { status: 0, stdout: PRS } }));
    expect(r.out).toContain("PR #7 closed unmerged");
    expect(r.out).not.toContain("#8");
    expect(r.code).toBe(0);
  });

  it("offers for a recent revert", () => {
    const r = call(fake({ log: `${SHA} abc1234 Revert "x"\n` }));
    expect(r.out).toContain("trigger: revert");
    expect(r.out).toContain('abc1234 Revert "x"');
    expect(r.out).not.toContain(SHA);
  });

  it.each([
    ["the sha the note shows", "abc1234", ""],
    ["a longer abbreviation", "abc1234def56", ""],
    ["another commit", "abc1235", "trigger: revert"],
    ["too short a prefix", "abc123", "trigger: revert"],
  ])("matches a recorded revert sha: %s", (_name, subject, expected) => {
    const home = mkdtempSync(join(tmpdir(), "cr-home-"));
    mkdirSync(join(home, ".claude", "incidents"), { recursive: true });
    writeFileSync(join(home, ".claude", "incidents", "r.md"), `subject: ${subject}\n`);
    const r = call(fake({ log: `${SHA} abc1234 Revert "x"\n` }), undefined, { HOME: home });
    rmSync(home, { recursive: true, force: true });
    if (expected === "") expect(r.out).toBe("");
    else expect(r.out).toContain(expected);
  });

  it("is silent when nothing happened", () => {
    expect(call(fake({})).out).toBe("");
  });

  it("fails open with one stderr line when gh fails", () => {
    const r = call(fake({ gh: { status: 1, stdout: "" } }));
    expect(r.code).toBe(0);
    expect(r.out).toBe("");
    expect(r.err.trim().split("\n")).toHaveLength(1);
  });

  it("skips remote sessions and bad stdin", () => {
    expect(call(fake({ gh: { status: 0, stdout: PRS } }), "{}", { CLAUDE_CODE_REMOTE: "true" }).out).toBe("");
    expect(call(fake({ gh: { status: 0, stdout: PRS } }), "not json").out).toBe("");
  });
});

describe("entrypoint (spawned)", () => {
  const entry = join(import.meta.dirname, "offer-incident-retro-hook.ts");
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "cr-offer-"));
    // A gh shim first on PATH answers `gh pr list` with the PRS fixture.
    writeFileSync(join(tmp, "gh"), `#!/bin/sh\ncat <<'J'\n${PRS}\nJ\n`);
    chmodSync(join(tmp, "gh"), 0o755);
  });
  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });
  // cwd is not a git repo, so the revert check is skipped and only the gh path runs.
  const hook = (input: string) =>
    spawnSync(process.execPath, [entry], {
      input,
      cwd: tmp,
      encoding: "utf8",
      env: { PATH: `${tmp}:${process.env["PATH"] ?? ""}`, HOME: tmp },
    });

  it("offers a retro for a closed-unmerged PR", () => {
    const r = hook(JSON.stringify({ cwd: tmp }));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("PR #7 closed unmerged");
    expect(r.stdout).not.toContain("#8");
  });

  const record = (subject: string) => {
    const dir = join(tmp, ".claude", "incidents");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "r.md"), `class: x\nsubject: ${subject}\n`);
  };

  it("skips a PR that an incident record names as its subject", () => {
    record("https://x/pull/7");
    expect(hook(JSON.stringify({ cwd: tmp }))).toMatchObject({ status: 0, stdout: "" });
  });

  it("still offers when a record only names a longer PR number", () => {
    record("https://x/pull/70");
    expect(hook(JSON.stringify({ cwd: tmp })).stdout).toContain("PR #7 closed");
  });

  it("fails open on garbage stdin", () => {
    expect(hook("not json")).toMatchObject({ status: 0, stdout: "" });
  });
});
