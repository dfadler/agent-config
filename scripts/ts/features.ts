// Per-feature overrides from ~/.claude/agent-config.json, for setup.sh. The file
// is optional; setup.sh only calls this when it exists. Each entry acts like the
// matching --skip / --include flag does, on every run:
//
//   { "features": { "plugin/<name>": false, "command/<name>": false,
//                   "convention/<name>": true | false } }
//
// Output, one tab-separated line each, for setup.sh to read:
//   skip <name>          leave a plugin or command unlinked (like --skip)
//   conv-include <name>  enable an opt-in convention (like --include)
//   conv-skip <name>     disable a convention (like --skip)
import { parseArgs, type Parsed } from "./lib/args.ts";
import { cliError, EXIT_CONFIG, EXIT_USAGE, type CliError } from "./lib/exit-codes.ts";
import { pipe } from "./lib/pipe.ts";
import { andThen, err, fromThrowable, ok, type Result } from "./lib/result.ts";
import { run, type Main } from "./lib/run.ts";

const USAGE = `Usage: features.ts overrides CONFIG_JSON DEFAULT_ENABLED
         --commands=a,b --plugins=a,b --conventions=a,b

Print the overrides CONFIG_JSON asks for, as tab-separated lines (skip,
conv-include, conv-skip). The three lists are the feature names this checkout
ships; DEFAULT_ENABLED is claude/conventions/DEFAULT_ENABLED.
`;

/** The feature names this checkout ships, and which conventions are on by default. */
export interface Known {
  readonly command: readonly string[];
  readonly plugin: readonly string[];
  readonly convention: readonly string[];
  readonly defaults: readonly string[];
}

const KINDS = ["command", "plugin", "convention"] as const;
type Kind = (typeof KINDS)[number];

const isKind = (s: string): s is Kind => KINDS.some((k) => k === s);

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Turn the config text and the known names into output lines, or one error naming every problem. */
export const overrides = (text: string, known: Known): Result<string, readonly string[]> => {
  const parsed = fromThrowable(
    (): unknown => JSON.parse(text),
    () => "not valid JSON",
  );
  if (parsed.tag === "err") return err(parsed.error);
  const features: unknown = isRecord(parsed.value) ? parsed.value["features"] : undefined;
  if (!isRecord(parsed.value) || (features !== undefined && !isRecord(features))) {
    return err('expected {"features": {"<kind>/<name>": true | false}}');
  }
  const entries = Object.entries(features ?? {});

  const problems = entries.flatMap(([id, value]): readonly string[] => {
    const [kind = "", name = "", ...rest] = id.split("/");
    if (typeof value !== "boolean") return [`${id}: value must be true or false`];
    if (!isKind(kind) || rest.length > 0) {
      return [`${id}: only plugin/<name>, command/<name> and convention/<name> are supported`];
    }
    return known[kind].includes(name) ? [] : [`${id}: no such ${kind}`];
  });
  if (problems.length > 0) return err(problems.join("; "));

  return ok(
    entries.flatMap(([id, on]): readonly string[] => {
      const [kind = "", name = ""] = id.split("/");
      if (kind === "convention") {
        const isDefault = known.defaults.includes(name);
        if (on === true) return isDefault ? [] : [`conv-include\t${name}`];
        return [`conv-skip\t${name}`];
      }
      return on === true ? [] : [`skip\t${name}`];
    }),
  );
};

/** Names from a DEFAULT_ENABLED-format file: `#` comments and blanks dropped, `.md` stripped. */
export const parseDefaults = (text: string): readonly string[] =>
  text
    .split("\n")
    .map((l) => l.replace(/#.*/, "").trim().replace(/\.md$/, ""))
    .filter((l) => l !== "");

const list = (v: string | true | undefined): readonly string[] =>
  typeof v === "string" ? v.split(",").filter((s) => s !== "") : [];

export const main: Main = (argv, _env, io) =>
  pipe(
    parseArgs(
      {
        usage: USAGE,
        flags: [
          { name: "commands", valued: true },
          { name: "plugins", valued: true },
          { name: "conventions", valued: true },
        ],
        minPositionals: 3,
        maxPositionals: 3,
      },
      argv,
    ),
    andThen((p: Parsed): Result<CliError, string> => {
      if (p.kind === "help") return ok(p.usage);
      const [verb, configPath = "", defaultsPath = ""] = p.positionals;
      if (verb !== "overrides") return err(cliError(EXIT_USAGE, USAGE));
      const config = io.readFile(configPath);
      const defaults = io.readFile(defaultsPath);
      if (config.tag === "err") return config;
      if (defaults.tag === "err") return defaults;
      const lines = overrides(config.value, {
        command: list(p.flags["commands"]),
        plugin: list(p.flags["plugins"]),
        convention: list(p.flags["conventions"]),
        defaults: parseDefaults(defaults.value),
      });
      return lines.tag === "err"
        ? err(cliError(EXIT_CONFIG, `${configPath}: ${lines.error}`))
        : ok(lines.value.map((l) => `${l}\n`).join(""));
    }),
  );

if (import.meta.main) run(main);
