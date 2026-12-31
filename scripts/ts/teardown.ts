// Undo setup.sh: remove this repo's symlinks from ~/.claude/ and restore
// ~/.claude/CLAUDE.md from ~/.claude/CLAUDE.personal.md. Run via the
// ./teardown.sh shim at the repo root.
//
// Safe to re-run: only touches symlinks that point into this repo; skips
// anything that has already been removed. Every path is derived from the
// `home` and `repoRoot` arguments, so tests run against a temp directory.
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deregisterHook, hookIs, isRecord, type JsonObject } from "./hook-settings.ts";
import { allHookForms, HOOK_TABLE_FILE, parseHookTable } from "./hook-table.ts";
import { EXIT_FAILURE, EXIT_OK, EXIT_USAGE } from "./lib/exit-codes.ts";

// Must match scripts/claude-md-lib.sh (teardown.test.ts asserts they do).
export const MANAGED_BEGIN = "# >>> agent-config managed begin <<<";
export const MANAGED_END = "# >>> agent-config managed end <<<";

// The value setup.sh gives core.hooksPath; teardown unsets it only when it matches.
const HOOKS_PATH = "scripts/hooks";

export const USAGE = `Usage: ./teardown.sh [--commands] [--plugins] [--claude-md] [--git-hooks]

Removes this repo's symlinks from ~/.claude and restores ~/.claude/CLAUDE.md
from ~/.claude/CLAUDE.personal.md (the inverse of setup.sh). With no flags,
does the full teardown. Pass one or more flags to remove only that part;
flags are combinable.

  --commands    Only unlink ~/.claude/commands/* entries pointing into this repo.
  --plugins     Only unlink ~/.claude/skills/* entries pointing into this repo's plugins/,
                and the gateway wrapper (~/.local/bin/claude-eval) if "gateway" was selected.
                Also removes gateway-delegate/ in the Claude config folder (that plugin's state).
  --claude-md   Only restore ~/.claude/CLAUDE.md / CLAUDE.personal.md.
  --git-hooks   Only unset this checkout's git core.hooksPath, and only if it is scripts/hooks.
  -h, --help    Show this message and exit.
`;

type Log = (line: string) => void;

const isSymlink = (p: string): boolean => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};

const exists = (p: string): boolean => existsSync(p) || isSymlink(p);

/**
 * Absolute form of a symlink's stored target, or undefined when its parent
 * directory is unreachable (the caller then leaves the link alone). Works for
 * a target that no longer exists.
 */
const resolveTarget = (target: string, linkDir: string): string | undefined => {
  if (target.startsWith("/")) return target;
  const full = resolve(linkDir, target);
  try {
    return statSync(dirname(full)).isDirectory() ? full : undefined;
  } catch {
    return undefined;
  }
};

/** Remove a symlink only if it points exactly to `src`. */
export const unlinkIfOwned = (dest: string, src: string, log: Log): void => {
  if (!isSymlink(dest)) return;
  if (resolveTarget(readlinkSync(dest), dirname(dest)) !== src) return;
  rmSync(dest);
  log(`Removed symlink: ${dest}`);
};

/** Remove symlinks in `destDir` whose targets fall anywhere under `srcDir`. */
export const unlinkDirContents = (destDir: string, srcDir: string, log: Log): void => {
  if (!existsSync(destDir)) return;
  for (const name of readdirSync(destDir).sort()) {
    const entry = join(destDir, name);
    if (!isSymlink(entry)) continue;
    const target = resolveTarget(readlinkSync(entry), destDir);
    if (target?.startsWith(`${srcDir}/`) === true) {
      rmSync(entry);
      log(`Removed symlink: ${entry}`);
    }
  }
};

/** `text` without its managed section, leading blank lines and trailing newlines. */
export const stripManagedSection = (text: string): string => {
  const out: string[] = [];
  let inSection = false;
  for (const line of text.split("\n")) {
    if (line === MANAGED_BEGIN) inSection = true;
    else if (line === MANAGED_END) inSection = false;
    else if (!inSection) out.push(line);
  }
  return out.join("\n").replace(/^\n+/, "").replace(/\n+$/, "");
};

/**
 * Undo `setup.sh --browser`: drop the saved choice and the permissions.deny
 * rules it wrote. Only when the choice file exists, so a deny rule the user
 * wrote themselves is never touched without setup having been asked for one.
 */
export const removeBrowserChoice = (claudeDir: string, log: Log): void => {
  const file = join(claudeDir, "agent-config.browser");
  if (!existsSync(file)) return;
  rmSync(file);
  log(`Removed ${file}`);
  const settings = join(claudeDir, "settings.json");
  if (!existsSync(settings)) return;
  try {
    const data: unknown = JSON.parse(readFileSync(settings, "utf8"));
    if (!isRecord(data) || !isRecord(data["permissions"])) return;
    const { deny, ...perms } = data["permissions"];
    if (!Array.isArray(deny)) return;
    const ours = ["mcp__Claude_Browser__*", "mcp__claude-in-chrome__*"];
    const rest: unknown[] = deny.filter((r) => !ours.includes(String(r)));
    if (rest.length === deny.length) return;
    const nextPerms = rest.length > 0 ? { ...perms, deny: rest } : perms;
    const others = Object.fromEntries(Object.entries(data).filter(([k]) => k !== "permissions"));
    const next = Object.keys(nextPerms).length > 0 ? { ...others, permissions: nextPerms } : others;
    writeFileSync(settings, `${JSON.stringify(next, null, 4)}\n`);
    log(`Removed browser deny rules from ${settings}`);
  } catch {
    process.stderr.write(`Warning: ${settings} is not valid JSON; deny rules left in place\n`);
  }
};

/**
 * Undo setup.sh's seeded `model`. Only when setup recorded that it added it, and
 * only while the value is unchanged; a model the user picked is left alone.
 */
export const removeSeededModel = (claudeDir: string, log: Log): void => {
  const file = join(claudeDir, "agent-config.model");
  if (!existsSync(file)) return;
  const seeded = readFileSync(file, "utf8").trim();
  const settings = join(claudeDir, "settings.json");
  if (existsSync(settings)) {
    const text = readFileSync(settings, "utf8");
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      process.stderr.write(`Warning: ${settings} is not valid JSON; model left in place\n`);
      return;
    }
    // A failed write throws, which keeps the record for a retry.
    if (isRecord(data) && data["model"] === seeded) {
      const next = Object.fromEntries(Object.entries(data).filter(([k]) => k !== "model"));
      writeFileSync(settings, `${JSON.stringify(next, null, 4)}\n`);
      log(`Removed seeded model from ${settings}`);
    }
  }
  rmSync(file);
  log(`Removed ${file}`);
};

/**
 * Restore CLAUDE.md. Handles the legacy symlink format (remove the repo link)
 * and the current generated file (strip the managed section, keep user
 * additions). Then a non-empty CLAUDE.personal.md moves back to CLAUDE.md; an
 * empty one with a .setup-managed sidecar is removed; a user-owned empty one
 * is left alone.
 */
export const restoreClaudeMd = (claudeDir: string, repoRoot: string, log: Log): void => {
  const link = join(claudeDir, "CLAUDE.md");
  const personal = join(claudeDir, "CLAUDE.personal.md");
  const marker = `${personal}.setup-managed`;

  // The opt-in conventions list setup.sh saved feeds the managed section
  // stripped below, so it goes with it.
  const optIn = join(claudeDir, "agent-config.conventions");
  if (existsSync(optIn)) {
    rmSync(optIn);
    log(`Removed ${optIn}`);
  }

  removeBrowserChoice(claudeDir, log);
  removeSeededModel(claudeDir, log);

  if (isSymlink(link)) {
    unlinkIfOwned(link, join(repoRoot, "claude", "CLAUDE.md"), log);
  } else if (existsSync(link) && statSync(link).isFile()) {
    const text = readFileSync(link, "utf8");
    if (text.includes(MANAGED_BEGIN)) {
      const rest = stripManagedSection(text);
      if (rest === "") {
        rmSync(link);
        log(`Removed empty ${link}`);
      } else {
        writeFileSync(link, `${rest}\n`);
        log(`Removed managed section from ${link}`);
      }
    }
  }

  if (!existsSync(personal)) return;
  if (statSync(personal).size > 0) {
    if (exists(link)) {
      process.stderr.write(`Skipping restore: ${link} already exists\n`);
    } else {
      renameSync(personal, link);
      rmSync(marker, { force: true });
      log(`Restored ${personal} → ${link}`);
    }
  } else if (existsSync(marker)) {
    rmSync(personal);
    rmSync(marker);
    log(`Removed empty ${personal} (placeholder created by setup.sh)`);
  }
};

/**
 * Deregister every hook-table hook from settings.json, in every form it has
 * been registered in: exec (current), shell, and the retired .sh path.
 */
export const deregisterPluginHooks = (claudeDir: string, repoRoot: string, log: Log): number => {
  const settings = join(claudeDir, "settings.json");
  if (!existsSync(settings)) return EXIT_OK;
  const table = parseHookTable(readFileSync(join(repoRoot, HOOK_TABLE_FILE), "utf8"));
  if (table.tag === "err") {
    process.stderr.write(`${HOOK_TABLE_FILE}: ${table.error}\n`);
    return EXIT_FAILURE;
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(settings, "utf8"));
  } catch {
    process.stderr.write(`Warning: ${settings} is not valid JSON; hooks not deregistered\n`);
    return EXIT_FAILURE;
  }
  if (!isRecord(data)) return EXIT_OK;
  let current: JsonObject = data;
  for (const row of table.value) {
    for (const form of allHookForms(row, claudeDir)) {
      const next = deregisterHook(current, row.event, (h) => hookIs(h, form));
      if (next !== undefined) {
        current = next;
        writeFileSync(settings, `${JSON.stringify(current, null, 4)}\n`);
        log(`Deregistered ${row.event} hook from ${settings}`);
      }
    }
  }
  return EXIT_OK;
};

/**
 * Undo setup.sh's `git config core.hooksPath scripts/hooks` in `repoRoot`,
 * only when it still has exactly that value (anything else is the user's).
 * Never throws: a missing git or a non-git `repoRoot` just means nothing to do.
 */
export const unsetHooksPath = (repoRoot: string, log: Log): void => {
  const git = (...args: string[]) =>
    spawnSync("git", ["-C", repoRoot, ...args], { encoding: "utf8" });
  // One call, so the value check and the unset cannot be split by a concurrent edit: git removes the
  // key only if its value matches the anchored pattern (exactly scripts/hooks, no trimming, no
  // substring match) and exits non-zero otherwise. --local: setup wrote the repo's own config, so a
  // global or system value is never touched.
  const pattern = `^${HOOKS_PATH.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`;
  if (git("config", "--local", "--unset", "core.hooksPath", pattern).status === 0) {
    log(`Unset core.hooksPath (${HOOKS_PATH})`);
  }
};

export interface Options {
  readonly commands: boolean;
  readonly plugins: boolean;
  readonly claudeMd: boolean;
  readonly gitHooks: boolean;
}

/** `Options`, or the offending argument. No flags selects everything. */
export const parseArgs = (argv: readonly string[]): Options | { readonly bad: string } | "help" => {
  let o = { commands: false, plugins: false, claudeMd: false, gitHooks: false };
  for (const a of argv) {
    if (a === "-h" || a === "--help") return "help";
    else if (a === "--commands") o = { ...o, commands: true };
    else if (a === "--plugins") o = { ...o, plugins: true };
    else if (a === "--claude-md") o = { ...o, claudeMd: true };
    else if (a === "--git-hooks") o = { ...o, gitHooks: true };
    else return { bad: a };
  }
  return o.commands || o.plugins || o.claudeMd || o.gitHooks
    ? o
    : { commands: true, plugins: true, claudeMd: true, gitHooks: true };
};

/**
 * Unlink the claude-eval wrapper, only if this config dir selected "gateway": the
 * link is one per machine, so tearing down another config dir must leave it.
 */
const removeGatewayLink = (home: string, claudeDir: string, repoRoot: string, log: Log): void => {
  const saved = join(claudeDir, "agent-config.plugins");
  if (!existsSync(saved) || !readFileSync(saved, "utf8").split("\n").includes("gateway")) return;
  unlinkIfOwned(join(home, ".local", "bin", "claude-eval"), join(repoRoot, "bin", "claude-eval"), log);
};

/** Delete the opt-in plugins list setup.sh saved (--include=<opt-in plugin>). */
export const removeSavedOptInPlugins = (claudeDir: string, log: Log): void => {
  const file = join(claudeDir, "agent-config.plugins");
  if (existsSync(file)) {
    rmSync(file);
    log(`Removed ${file}`);
  }
};

/**
 * Remove the opt-in gateway-delegate plugin's run-time state (the delegated
 * agent's config folder and transcripts). Only that exact directory, and only
 * a real one: a symlink there is left alone, so nothing outside it is deleted.
 * A state folder moved with DELEGATE_STATE_DIR is the user's to remove.
 */
export const removeDelegateState = (claudeDir: string, log: Log): void => {
  const dir = join(claudeDir, "gateway-delegate");
  try {
    if (!lstatSync(dir).isDirectory()) return;
  } catch {
    return;
  }
  rmSync(dir, { recursive: true });
  log(`Removed ${dir}`);
};

/** The whole teardown; returns the exit code. */
export const teardown = (
  opts: Options,
  home: string,
  claudeDir: string,
  repoRoot: string,
  log: Log,
): number => {
  if (opts.claudeMd) restoreClaudeMd(claudeDir, repoRoot, log);
  if (opts.commands) {
    unlinkDirContents(join(claudeDir, "commands"), join(repoRoot, "claude", "commands"), log);
  }
  const rc = opts.plugins
    ? (unlinkDirContents(join(claudeDir, "skills"), join(repoRoot, "plugins"), log),
      removeGatewayLink(home, claudeDir, repoRoot, log),
      removeSavedOptInPlugins(claudeDir, log),
      removeDelegateState(claudeDir, log),
      deregisterPluginHooks(claudeDir, repoRoot, log))
    : EXIT_OK;
  if (opts.gitHooks) unsetHooksPath(repoRoot, log);
  log("Done.");
  return rc;
};

if (import.meta.main) {
  const parsed = parseArgs(process.argv.slice(2));
  const out: Log = (line) => {
    process.stdout.write(`${line}\n`);
  };
  if (parsed === "help") {
    process.stdout.write(USAGE);
  } else if ("bad" in parsed) {
    process.stderr.write(`Unknown argument: ${parsed.bad}\n${USAGE}`);
    process.exitCode = EXIT_USAGE;
  } else {
    const home = process.env["HOME"] ?? "";
    if (home === "") {
      process.stderr.write("teardown: HOME is not set\n");
      process.exit(EXIT_USAGE);
    }
    // Same default as setup.sh: CLAUDE_DIR, then CLAUDE_CONFIG_DIR, then ~/.claude.
    const claudeDir = process.env["CLAUDE_DIR"] || process.env["CLAUDE_CONFIG_DIR"] || join(home, ".claude");
    const repoRoot = realpathSync(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
    process.exitCode = teardown(parsed, home, claudeDir, repoRoot, out);
  }
}
