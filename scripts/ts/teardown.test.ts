import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { removeDelegateState,
  MANAGED_BEGIN,
  MANAGED_END,
  parseArgs,
  stripManagedSection,
  teardown,
  USAGE,
} from "./teardown.ts";

const REAL_ROOT = join(import.meta.dirname, "..", "..");

// Hermetic: home and repo are temp dirs; teardown() takes them as arguments.
let sandbox: string;
let home: string;
let repo: string;
let lines: string[];

const claude = (...p: string[]): string => join(home, ".claude", ...p);
const write = (path: string, text: string): void => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};
const isLink = (p: string): boolean => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};
const run = (flags: readonly string[] = []): number => {
  const o = parseArgs(flags);
  if (typeof o === "string" || "bad" in o) throw new Error("bad flags");
  return teardown(o, home, claude(), repo, (l) => lines.push(l));
};
const managed = (extra = ""): string =>
  `${MANAGED_BEGIN}\n@CLAUDE.personal.md\n@${repo}/claude/CLAUDE.md\n${MANAGED_END}\n${extra}`;
const installLinks = (): void => {
  write(claude("CLAUDE.md"), managed());
  mkdirSync(claude("commands"), { recursive: true });
  mkdirSync(claude("skills"), { recursive: true });
  symlinkSync(join(repo, "claude/commands/demo.md"), claude("commands/demo.md"));
  symlinkSync(join(repo, "plugins/demo-plugin"), claude("skills/demo-plugin"));
};
const settings = (data: unknown): void => {
  write(claude("settings.json"), JSON.stringify(data));
};
const readSettings = (): unknown => JSON.parse(readFileSync(claude("settings.json"), "utf8"));
// Shell form (what older setups registered) and exec form (what setup registers now).
const cmd = (script: string): string => `node "${home}/.claude/skills/${script}"`;
const execHookEntry = (script: string, matcher?: string): unknown => ({
  ...(matcher === undefined ? {} : { matcher }),
  hooks: [{ type: "command", command: "node", args: [`${home}/.claude/skills/${script}`] }],
});

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), "teardown-")));
  home = join(sandbox, "home");
  repo = join(sandbox, "repo");
  lines = [];
  mkdirSync(home, { recursive: true });
  write(join(repo, "claude/CLAUDE.md"), "# global\n");
  write(join(repo, "claude/commands/demo.md"), "# a command\n");
  mkdirSync(join(repo, "plugins/demo-plugin"), { recursive: true });
  write(
    join(repo, "scripts/plugin-hooks.tsv"),
    readFileSync(join(REAL_ROOT, "scripts/plugin-hooks.tsv"), "utf8"),
  );
});
afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

describe("constants", () => {
  it("managed markers match scripts/claude-md-lib.sh", () => {
    const lib = readFileSync(join(REAL_ROOT, "scripts/claude-md-lib.sh"), "utf8");
    expect(lib).toContain(`MANAGED_BEGIN="${MANAGED_BEGIN}"`);
    expect(lib).toContain(`MANAGED_END="${MANAGED_END}"`);
  });
});

describe("parseArgs", () => {
  it("selects everything with no flags and only the named parts otherwise", () => {
    expect(parseArgs([])).toEqual({
      commands: true,
      plugins: true,
      claudeMd: true,
      gitHooks: true,
    });
    expect(parseArgs(["--plugins", "--claude-md"])).toEqual({
      commands: false,
      plugins: true,
      claudeMd: true,
      gitHooks: false,
    });
    expect(parseArgs(["--git-hooks"])).toEqual({
      commands: false,
      plugins: false,
      claudeMd: false,
      gitHooks: true,
    });
  });
  it("documents --git-hooks in the usage text", () => {
    expect(USAGE).toContain("--git-hooks");
  });
  it("reports help and unknown arguments", () => {
    expect(parseArgs(["--help"])).toBe("help");
    expect(parseArgs(["--nope"])).toEqual({ bad: "--nope" });
  });
});

describe("stripManagedSection", () => {
  it("keeps user text and drops leading blanks and trailing newlines", () => {
    expect(stripManagedSection(managed("\nUser line\n"))).toBe("User line");
  });
});

describe("CLAUDE.md", () => {
  it("strips the managed section and restores a non-empty CLAUDE.personal.md", () => {
    write(claude("CLAUDE.md"), managed());
    write(claude("CLAUDE.personal.md"), "personal content\n");
    expect(run()).toBe(0);
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toBe("personal content\n");
    expect(existsSync(claude("CLAUDE.personal.md"))).toBe(false);
    expect(lines).toContain(`Removed empty ${claude("CLAUDE.md")}`);
  });

  it("removes the saved opt-in conventions file", () => {
    write(claude("CLAUDE.md"), managed());
    write(claude("agent-config.conventions"), "background-tasks.md\n");
    run();
    expect(existsSync(claude("agent-config.conventions"))).toBe(false);
    expect(lines).toContain(`Removed ${claude("agent-config.conventions")}`);
  });

  it.each([
    ["removes the model setup seeded", true, "sonnet", false],
    ["keeps a model the user changed", true, "opus", true],
    ["keeps a sonnet that setup did not add", false, "sonnet", true],
  ])("%s", (_name, seeded, model, kept) => {
    write(claude("settings.json"), JSON.stringify({ model, theme: "dark" }));
    if (seeded) write(claude("agent-config.model"), "sonnet\n");
    run(["--claude-md"]);
    const settings: unknown = JSON.parse(readFileSync(claude("settings.json"), "utf8"));
    expect(settings).toEqual(kept ? { model, theme: "dark" } : { theme: "dark" });
    expect(existsSync(claude("agent-config.model"))).toBe(false);
  });

  it("fails and keeps the record when settings.json cannot be written", () => {
    write(claude("settings.json"), JSON.stringify({ model: "sonnet" }));
    write(claude("agent-config.model"), "sonnet\n");
    chmodSync(claude("settings.json"), 0o444);
    expect(() => run(["--claude-md"])).toThrow(/EACCES|EPERM/);
    expect(existsSync(claude("agent-config.model"))).toBe(true);
  });

  it("preserves user additions below the managed section", () => {
    write(claude("CLAUDE.md"), managed("\nUser-added: custom\n"));
    run();
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toBe("User-added: custom\n");
    expect(lines.join("\n")).toContain("Removed managed section");
  });

  it("removes an empty placeholder only when the setup-managed sidecar exists", () => {
    write(claude("CLAUDE.md"), managed());
    write(claude("CLAUDE.personal.md"), "");
    write(claude("CLAUDE.personal.md.setup-managed"), "");
    run();
    expect(existsSync(claude("CLAUDE.md"))).toBe(false);
    expect(existsSync(claude("CLAUDE.personal.md"))).toBe(false);
    expect(existsSync(claude("CLAUDE.personal.md.setup-managed"))).toBe(false);
  });

  it("leaves a user-owned empty CLAUDE.personal.md untouched", () => {
    write(claude("CLAUDE.md"), managed());
    write(claude("CLAUDE.personal.md"), "");
    run();
    expect(existsSync(claude("CLAUDE.personal.md"))).toBe(true);
  });

  it("leaves a CLAUDE.md with no managed section alone", () => {
    write(claude("CLAUDE.md"), "standalone config\n");
    run();
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toBe("standalone config\n");
  });

  it("legacy: removes the repo symlink and restores CLAUDE.personal.md", () => {
    mkdirSync(claude(), { recursive: true });
    symlinkSync(join(repo, "claude/CLAUDE.md"), claude("CLAUDE.md"));
    write(claude("CLAUDE.personal.md"), "personal content\n");
    run();
    expect(isLink(claude("CLAUDE.md"))).toBe(false);
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toBe("personal content\n");
  });

  it("legacy: leaves a CLAUDE.md symlink pointing elsewhere", () => {
    mkdirSync(claude(), { recursive: true });
    write(join(sandbox, "elsewhere.md"), "x");
    symlinkSync(join(sandbox, "elsewhere.md"), claude("CLAUDE.md"));
    run();
    expect(isLink(claude("CLAUDE.md"))).toBe(true);
  });
});

describe("symlinks", () => {
  it("removes command and plugin links into the repo, but not foreign ones", () => {
    installLinks();
    mkdirSync(join(sandbox, "other"));
    symlinkSync(join(sandbox, "other"), claude("skills/someone-elses"));
    run();
    expect(isLink(claude("commands/demo.md"))).toBe(false);
    expect(isLink(claude("skills/demo-plugin"))).toBe(false);
    expect(readlinkSync(claude("skills/someone-elses"))).toBe(join(sandbox, "other"));
  });

  it("removes a dangling link into plugins/ and a relative link into the repo", () => {
    installLinks();
    symlinkSync(join(repo, "plugins/gone"), claude("skills/gone"));
    rmSync(claude("commands/demo.md"));
    symlinkSync("../../../repo/claude/commands/demo.md", claude("commands/demo.md"));
    run();
    expect(isLink(claude("skills/gone"))).toBe(false);
    expect(isLink(claude("commands/demo.md"))).toBe(false);
  });

  it("removes the saved opt-in plugins file with the plugin links", () => {
    installLinks();
    write(claude("agent-config.plugins"), "read-guard\n");
    run();
    expect(existsSync(claude("agent-config.plugins"))).toBe(false);
    expect(lines).toContain(`Removed ${claude("agent-config.plugins")}`);
  });

  it("removes the gateway-delegate state folder with the plugin links", () => {
    installLinks();
    write(claude("gateway-delegate/child-config/projects/session.jsonl"), "{}\n");
    mkdirSync(claude("gateway-delegate/empty-cwd"));
    write(claude("gateway-delegate-notes/mine.txt"), "keep\n");
    run(["--plugins"]);
    expect(existsSync(claude("gateway-delegate"))).toBe(false);
    expect(lines).toContain(`Removed ${claude("gateway-delegate")}`);
    expect(readFileSync(claude("gateway-delegate-notes/mine.txt"), "utf8")).toBe("keep\n");
  });

  it("leaves a gateway-delegate symlink or file alone, and what the link points at", () => {
    installLinks();
    write(join(sandbox, "elsewhere", "precious.txt"), "keep\n");
    symlinkSync(join(sandbox, "elsewhere"), claude("gateway-delegate"));
    run();
    expect(isLink(claude("gateway-delegate"))).toBe(true);
    expect(existsSync(join(sandbox, "elsewhere", "precious.txt"))).toBe(true);
    rmSync(claude("gateway-delegate"));
    write(claude("gateway-delegate"), "a file\n");
    run();
    expect(readFileSync(claude("gateway-delegate"), "utf8")).toBe("a file\n");
  });

  it("leaves the default install's state alone when tearing down another config folder", () => {
    const other = join(sandbox, "claude-other");
    mkdirSync(join(other, "gateway-delegate"), { recursive: true });
    mkdirSync(claude("gateway-delegate"), { recursive: true });
    removeDelegateState(other, () => undefined);
    expect(existsSync(join(other, "gateway-delegate"))).toBe(false);
    expect(existsSync(claude("gateway-delegate"))).toBe(true);
  });

  it("keeps the gateway-delegate state folder when plugins are not torn down", () => {
    installLinks();
    mkdirSync(claude("gateway-delegate"), { recursive: true });
    run(["--commands", "--claude-md"]);
    expect(existsSync(claude("gateway-delegate"))).toBe(true);
  });

  it("is idempotent: a second run reports nothing but Done.", () => {
    installLinks();
    write(claude("CLAUDE.personal.md"), "personal\n");
    run();
    lines = [];
    run();
    expect(lines).toEqual(["Done."]);
  });
});

describe("selective flags", () => {
  it("--commands leaves plugins and CLAUDE.md alone", () => {
    installLinks();
    run(["--commands"]);
    expect(isLink(claude("commands/demo.md"))).toBe(false);
    expect(isLink(claude("skills/demo-plugin"))).toBe(true);
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toContain(MANAGED_BEGIN);
  });

  it("--plugins unlinks plugins and deregisters hooks only", () => {
    installLinks();
    settings({
      hooks: { PreToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: cmd("worktree-core/scripts/ts/require-worktree-hook.ts") }] }] },
    });
    run(["--plugins"]);
    expect(isLink(claude("skills/demo-plugin"))).toBe(false);
    expect(isLink(claude("commands/demo.md"))).toBe(true);
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toContain(MANAGED_BEGIN);
    expect(readSettings()).toEqual({ hooks: {} });
  });

  it("--claude-md leaves symlinks alone", () => {
    installLinks();
    write(claude("CLAUDE.personal.md"), "personal content\n");
    run(["--claude-md"]);
    expect(readFileSync(claude("CLAUDE.md"), "utf8")).toBe("personal content\n");
    expect(isLink(claude("commands/demo.md"))).toBe(true);
    expect(isLink(claude("skills/demo-plugin"))).toBe(true);
  });
});

describe("core.hooksPath", () => {
  const git = (...args: string[]) =>
    spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  const hooksPath = (): string => git("config", "--get", "core.hooksPath").stdout.trim();
  const initRepo = (value?: string): void => {
    git("init", "-q");
    if (value !== undefined) git("config", "core.hooksPath", value);
  };
  const unsetMsg = "Unset core.hooksPath (scripts/hooks)";

  it("unsets scripts/hooks and logs one line", () => {
    initRepo("scripts/hooks");
    run();
    expect(hooksPath()).toBe("");
    expect(lines.filter((l) => l.includes("core.hooksPath"))).toEqual([unsetMsg]);
  });

  it("leaves any other value alone", () => {
    initRepo(".husky");
    run();
    expect(hooksPath()).toBe(".husky");
    expect(lines).toEqual(["Done."]);
  });

  it("leaves a value that differs only by edge whitespace alone", () => {
    initRepo(" scripts/hooks ");
    run();
    expect(git("config", "--get", "core.hooksPath").stdout).toBe(" scripts/hooks \n");
    expect(lines).toEqual(["Done."]);
  });

  it("leaves a value that merely contains scripts/hooks alone", () => {
    initRepo("vendor/scripts/hooks");
    run();
    expect(hooksPath()).toBe("vendor/scripts/hooks");
    expect(lines).toEqual(["Done."]);
  });

  it("tolerates a repo root that is not a git checkout", () => {
    expect(run()).toBe(0);
    expect(lines).toEqual(["Done."]);
  });

  it("a second run logs only Done.", () => {
    initRepo("scripts/hooks");
    run();
    lines = [];
    run();
    expect(lines).toEqual(["Done."]);
  });

  it("--commands, --plugins and --claude-md leave it set", () => {
    initRepo("scripts/hooks");
    installLinks();
    run(["--commands", "--plugins", "--claude-md"]);
    expect(isLink(claude("skills/demo-plugin"))).toBe(false);
    expect(hooksPath()).toBe("scripts/hooks");
  });

  it("--git-hooks alone leaves symlinks in place", () => {
    initRepo("scripts/hooks");
    installLinks();
    run(["--git-hooks"]);
    expect(hooksPath()).toBe("");
    expect(isLink(claude("skills/demo-plugin"))).toBe(true);
    expect(isLink(claude("commands/demo.md"))).toBe(true);
  });
});

describe("hook deregistration", () => {
  const entry = (command: string, matcher?: string): unknown => ({
    ...(matcher === undefined ? {} : { matcher }),
    hooks: [{ type: "command", command }],
  });

  it("removes every current hook-table command and the retired .sh paths", () => {
    settings({
      hooks: {
        PreToolUse: [entry(cmd("worktree-core/scripts/ts/require-worktree-hook.ts"), "Edit|Write")],
        SessionStart: [
          { hooks: [
            { type: "command", command: cmd("worktree-core/scripts/ts/check-worktree-symlinks-hook.ts") },
            { type: "command", command: cmd("worktree-core/scripts/ts/prune-merged-worktrees-hook.ts") },
          ] },
        ],
        Stop: [entry(`${home}/.claude/skills/memory-hygiene/hooks/scripts/memory-hygiene-stop-hook.sh`)],
      },
    });
    run();
    expect(readSettings()).toEqual({ hooks: {} });
  });

  it("removes exec-form hooks, and keeps a node hook with other args", () => {
    const other = entry("x");
    const foreignNode = {
      hooks: [{ type: "command", command: "node", args: ["/elsewhere/own-hook.ts"] }],
    };
    settings({
      hooks: {
        PreToolUse: [execHookEntry("worktree-core/scripts/ts/require-worktree-hook.ts", "Edit|Write")],
        Stop: [execHookEntry("memory-hygiene/scripts/ts/memory-hygiene-stop-hook.ts"), foreignNode, other],
      },
    });
    run();
    expect(readSettings()).toEqual({ hooks: { Stop: [foreignNode, other] } });
  });

  it("removes a migrated-from shell form and the exec form side by side", () => {
    settings({
      hooks: {
        Stop: [
          entry(cmd("memory-hygiene/scripts/ts/memory-hygiene-stop-hook.ts")),
          execHookEntry("memory-hygiene/scripts/ts/memory-hygiene-stop-hook.ts"),
        ],
      },
    });
    run();
    expect(readSettings()).toEqual({ hooks: {} });
  });

  it("keeps foreign hooks and entries, and the event's position", () => {
    const foreign = entry("rtk hook claude", "Bash");
    settings({
      model: "x",
      hooks: {
        PreToolUse: [foreign, entry(cmd("worktree-core/scripts/ts/require-worktree-hook.ts"), "Edit|Write")],
        Notification: [entry("notify")],
      },
    });
    run();
    expect(readSettings()).toEqual({
      model: "x",
      hooks: { PreToolUse: [foreign], Notification: [entry("notify")] },
    });
  });

  it("does not rewrite settings.json when nothing matches", () => {
    write(claude("settings.json"), '{"a":1}');
    run();
    expect(readFileSync(claude("settings.json"), "utf8")).toBe('{"a":1}');
  });

  it("is a no-op without a settings.json, and fails (exit 1) on invalid JSON", () => {
    expect(run()).toBe(0);
    write(claude("settings.json"), "{not json");
    expect(run()).toBe(1);
    expect(readFileSync(claude("settings.json"), "utf8")).toBe("{not json");
  });
});

describe("./teardown.sh end to end (spawns the shim)", () => {
  const sh = (args: readonly string[], env: Record<string, string> = {}) =>
    spawnSync("bash", [join(REAL_ROOT, "teardown.sh"), ...args], {
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", HOME: home, ...env },
    });

  it("--help prints usage and touches nothing", () => {
    const r = sh(["--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(USAGE);
    expect(existsSync(claude())).toBe(false);
  });

  it("an unknown argument exits 2 and touches nothing", () => {
    const r = sh(["--nope"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("Unknown argument: --nope");
    expect(existsSync(claude())).toBe(false);
  });

  it("exits 4 with a message when node is not on PATH", () => {
    const bash = spawnSync("bash", ["-c", "command -v bash"], { encoding: "utf8" }).stdout.trim();
    // A PATH holding only dirname (which the shim needs) and no node.
    const bin = join(sandbox, "bin");
    mkdirSync(bin);
    symlinkSync("/usr/bin/dirname", join(bin, "dirname"));
    const r = spawnSync(bash, [join(REAL_ROOT, "teardown.sh")], {
      encoding: "utf8",
      env: { PATH: bin, HOME: home },
    });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain("Node 22.18 or newer is required");
  });
});

describe("a separate config dir", () => {
  it("removes the gateway wrapper only when that dir had selected it", () => {
    const dest = join(home, ".local", "bin", "claude-eval");
    mkdirSync(join(dest, ".."), { recursive: true });
    symlinkSync(join(repo, "bin", "claude-eval"), dest);
    const o = { commands: false, plugins: true, claudeMd: false, gitHooks: false };
    const run = (dir: string): number => teardown(o, home, dir, repo, (l) => lines.push(l));
    run(join(home, ".claude-other"));
    expect(isLink(dest)).toBe(true);
    write(claude("agent-config.plugins"), "# saved\ngateway\n");
    run(claude());
    expect(isLink(dest)).toBe(false);
  });
  it("unlinks and restores under claudeDir and leaves HOME/.claude alone", () => {
    const other = join(sandbox, "other-config");
    write(join(other, "CLAUDE.personal.md"), "mine\n");
    write(join(other, "agent-config.conventions"), "x\n");
    write(claude("agent-config.conventions"), "x\n");
    const skills = join(other, "skills");
    mkdirSync(skills, { recursive: true });
    mkdirSync(join(repo, "plugins", "demo"), { recursive: true });
    symlinkSync(join(repo, "plugins", "demo"), join(skills, "demo"));
    const o = parseArgs([]);
    if (typeof o === "string" || "bad" in o) throw new Error("bad flags");
    expect(teardown(o, home, other, repo, (l) => lines.push(l))).toBe(0);
    expect(isLink(join(skills, "demo"))).toBe(false);
    expect(existsSync(join(other, "agent-config.conventions"))).toBe(false);
    expect(readFileSync(join(other, "CLAUDE.md"), "utf8")).toBe("mine\n");
    expect(existsSync(claude("agent-config.conventions"))).toBe(true);
  });

  it("./teardown.sh reads CLAUDE_CONFIG_DIR", () => {
    const other = join(sandbox, "other-config");
    write(join(other, "agent-config.conventions"), "x\n");
    write(claude("agent-config.conventions"), "x\n");
    const r = spawnSync("bash", [join(REAL_ROOT, "teardown.sh"), "--claude-md"], {
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", HOME: home, CLAUDE_CONFIG_DIR: other },
    });
    expect(r.status).toBe(0);
    expect(existsSync(join(other, "agent-config.conventions"))).toBe(false);
    expect(existsSync(claude("agent-config.conventions"))).toBe(true);
  });
});
