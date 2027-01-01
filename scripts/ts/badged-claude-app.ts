// Build a second Claude desktop app on macOS with its own badge and profile: an
// untouched copy of Claude.app, a badge set as its Finder icon, and a launcher
// that opens the copy with its own data and config folders. The copy is never
// re-signed; docs/badged-claude-apps.md says why.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, normalize, resolve } from "node:path";
import { parseArgs, type Flags, type Parsed } from "./lib/args.ts";
import {
  cliError,
  EXIT_DEPENDENCY,
  EXIT_FAILURE,
  EXIT_USAGE,
  type CliError,
} from "./lib/exit-codes.ts";
import { pipe } from "./lib/pipe.ts";
import { andThen, err, fromThrowable, ok, type Result } from "./lib/result.ts";
import { run, type Main } from "./lib/run.ts";
import { describeThrown } from "./lib/thrown.ts";

const USAGE = `Usage: badged-claude-app.ts --name NAME --badge TEXT --data-dir DIR --config-dir DIR
                            [--color HEX] [--source APP] [--out-dir DIR]

Make a second Claude desktop app with a badge on its icon (macOS only):
  <out-dir>/NAME.app        an untouched copy of Claude.app, badged from outside
  <out-dir>/Open NAME.app   the launcher; always start the copy with this one

  --name NAME        App name, for example "Claude Work".
  --badge TEXT       One or two characters to draw on the icon.
  --data-dir DIR     Claude data folder for this copy (--user-data-dir).
  --config-dir DIR   Claude Code config folder for this copy (CLAUDE_CONFIG_DIR).
  --color HEX        Badge colour, six hex digits (default: 2563EB).
  --source APP       App to copy (default: /Applications/Claude.app).
  --out-dir DIR      Where both apps go (default: /Applications).
  -h, --help         Show this message and exit.

Nothing is overwritten: if either app exists, the script stops. Both folders must
be absolute paths and must not be Claude's default ones.
`;

const ANTHROPIC_SIGNED =
  '=anchor apple generic and certificate leaf[subject.OU] = "Q6L2SF6YDW"';
const BADGE_SWIFT = join(import.meta.dirname, "..", "badge-icon.swift");

/** The machine, injected so tests never touch a real app. */
export interface System {
  readonly platform: string;
  readonly home: string;
  /** Run a program without a shell; throws when it fails. */
  readonly exec: (file: string, args: readonly string[]) => void;
  readonly exists: (path: string) => boolean;
  readonly remove: (path: string) => void;
}

interface Options {
  readonly name: string;
  readonly badge: string;
  readonly color: string;
  readonly dataDir: string;
  readonly configDir: string;
  readonly source: string;
  readonly copy: string;
  readonly launcher: string;
}

const usageError = (message: string): Result<CliError, never> =>
  err(cliError(EXIT_USAGE, `${message}\n\n${USAGE}`));

const text = (flags: Flags, name: string, fallback = ""): string => {
  const value = flags[name];
  return typeof value === "string" ? value : fallback;
};

// Control characters would break the launcher's one-line AppleScript.
const CONTROL = /\p{Cc}/u;

const readOptions = (flags: Flags, home: string): Result<CliError, Options> => {
  const name = text(flags, "name");
  const badge = text(flags, "badge");
  const color = text(flags, "color", "2563EB");
  const folders = [text(flags, "data-dir"), text(flags, "config-dir")];
  const [dataDir = "", configDir = ""] = folders.map((d) =>
    d.startsWith("/") ? normalize(d).replace(/(.)\/+$/, "$1") : d,
  );
  if (!/^[^./:\p{Cc}][^/:\p{Cc}]*$/u.test(name)) {
    return usageError("--name is required and must be a plain file name");
  }
  if (!/^[^\s\p{Cc}]{1,2}$/u.test(badge)) {
    return usageError("--badge is required and must be one or two characters");
  }
  if (!/^[0-9a-f]{6}$/i.test(color)) {
    return usageError("--color must be six hex digits, for example 2563EB");
  }
  for (const [flag, dir] of [["--data-dir", dataDir], ["--config-dir", configDir]] as const) {
    if (!dir.startsWith("/") || CONTROL.test(dir)) {
      return usageError(`${flag} is required and must be an absolute path`);
    }
  }
  // macOS volumes are case-insensitive by default, so compare that way.
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  if (same(dataDir, join(home, "Library/Application Support/Claude"))) {
    return usageError("--data-dir is stock Claude's own data folder");
  }
  if (same(configDir, join(home, ".claude"))) {
    return usageError("--config-dir is Claude Code's default config folder");
  }
  const outDir = resolve(text(flags, "out-dir", "/Applications"));
  return ok({
    name,
    badge,
    color,
    dataDir,
    configDir,
    source: resolve(text(flags, "source", "/Applications/Claude.app")),
    copy: join(outDir, `${name}.app`),
    launcher: join(outDir, `Open ${name}.app`),
  });
};

const shellQuote = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;
const appleScriptString = (s: string): string =>
  `"${s.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/**
 * The launcher's AppleScript. `-n` because stock Claude has the same bundle id, and
 * macOS could otherwise bring that one forward. It does not start a second instance on
 * one data folder: Claude holds a lock there and shows the running window instead.
 */
export const launcherScript = (
  o: Pick<Options, "copy" | "dataDir" | "configDir">,
): string => {
  const command = [
    "/usr/bin/open -n -a",
    shellQuote(o.copy),
    "--env",
    shellQuote(`CLAUDE_CONFIG_DIR=${o.configDir}`),
    "--args",
    shellQuote(`--user-data-dir=${o.dataDir}`),
  ].join(" ");
  return `do shell script ${appleScriptString(command)}`;
};

const build = (o: Options, sys: System): Result<CliError, string> => {
  if (sys.platform !== "darwin") {
    return err(cliError(EXIT_DEPENDENCY, "this script only works on macOS"));
  }
  for (const path of [o.copy, o.launcher]) {
    if (sys.exists(path)) {
      return err(cliError(EXIT_FAILURE, `already exists, not replacing it: ${path}`));
    }
  }
  const step = (
    file: string,
    args: readonly string[],
    problem: string,
    code: CliError["code"] = EXIT_FAILURE,
  ) => (): Result<CliError, void> =>
    fromThrowable(
      () => {
        sys.exec(file, args);
      },
      (thrown) => cliError(code, `${problem}: ${describeThrown(thrown)}`),
    );

  const ready = pipe(
    step("/usr/bin/xcode-select", ["-p"], "needs the Xcode command line tools (xcode-select --install)", EXIT_DEPENDENCY)(),
    andThen(step("/usr/bin/codesign", ["--verify", "-R", ANTHROPIC_SIGNED, o.source], "not a valid Anthropic-signed app")),
  );
  if (ready.tag === "err") return ready;

  const built = pipe(
    // -c clones on APFS, so the copy takes almost no extra space.
    step("/bin/cp", ["-Rc", o.source, o.copy], "could not copy the app")(),
    andThen(step("/usr/bin/osacompile", ["-o", o.launcher, "-e", launcherScript(o)], "could not build the launcher")),
    andThen(step("/usr/bin/swift", [BADGE_SWIFT, o.source, o.badge, o.color, o.copy, o.launcher], "could not set the badge")),
    andThen(step("/usr/bin/codesign", ["--verify", "--deep", "-R", ANTHROPIC_SIGNED, o.copy], "the copy lost its Anthropic signature")),
  );
  if (built.tag === "err") {
    // Neither path existed before this run, so both are ours to remove.
    sys.remove(o.copy);
    sys.remove(o.launcher);
    return built;
  }
  return ok(
    `Built: ${o.copy}\nBuilt: ${o.launcher}\n\nStart it with "Open ${o.name}". Opening "${o.name}" directly uses Claude's default profile.\n`,
  );
};

export const makeMain =
  (sys: System): Main =>
  (argv) =>
    pipe(
      parseArgs(
        {
          usage: USAGE,
          maxPositionals: 0,
          flags: ["name", "badge", "data-dir", "config-dir", "color", "source", "out-dir"].map(
            (name) => ({ name, valued: true }),
          ),
        },
        argv,
      ),
      andThen((parsed: Parsed): Result<CliError, string> =>
        parsed.kind === "help"
          ? ok(parsed.usage)
          : pipe(
              readOptions(parsed.flags, sys.home),
              andThen((o: Options) => build(o, sys)),
            ),
      ),
    );

if (import.meta.main) {
  run(
    makeMain({
      platform: process.platform,
      home: homedir(),
      exec: (file, args) => {
        execFileSync(file, args, { stdio: ["ignore", "ignore", "pipe"] });
      },
      exists: existsSync,
      remove: (path) => {
        rmSync(path, { recursive: true, force: true });
      },
    }),
  );
}
