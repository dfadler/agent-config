// Validate the declarative metadata this repo ships: plugin manifests, skill
// frontmatter, and agent frontmatter.
//
// The files that MUST parse and MUST agree with each other are the plugin's
// JSON manifest and the YAML frontmatter Claude Code reads to discover skills
// and agents. A skill whose `name:` drifts from its directory, or a manifest
// that stops being valid JSON, fails silently at load time rather than loudly
// in review.
//
// Checks, per plugin under ROOT/plugins/*/:
//   * .claude-plugin/plugin.json parses as JSON, has name/version/description,
//     and its `name` matches the plugin directory.
//   * a root-level SKILL.md (single-skill plugin) has the same frontmatter,
//     with `name` matching the plugin directory.
//   * every skills/*/SKILL.md has delimited frontmatter carrying `name` and a
//     non-empty `description`, and `name` matches the skill directory.
//   * every agents/*.md has the same, with `name` matching the filename.
//   * every *.sh or *.py shipped under a skill's scripts/ is executable.
//   * hooks/hooks.json, if present, parses as JSON, its top level is an
//     object, and every command rooted at ${CLAUDE_PLUGIN_ROOT}/ names an
//     existing executable file.
//   * no .ts/.js file imports a relative path that resolves outside its plugin
//     directory (a plugin installs on its own).
//   * every row in scripts/plugin-hooks.tsv (what setup.sh registers in
//     ~/.claude/settings.json) resolves, via the ~/.claude/skills/<plugin>
//     link setup creates, to a file that exists under plugins/, and no
//     row's legacy path does (a retired path must not be live). The table
//     must parse. Skipped when ROOT has no scripts/plugin-hooks.tsv.
//
// Frontmatter is read with the flat `key: value` and block-scalar rules this
// repo uses (no YAML parser: zero runtime dependencies). Anything more
// structured belongs in a real YAML parser, not here.
import {
  accessSync,
  constants,
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import type TS from "typescript";
import { HOOK_TABLE_FILE, parseHookTable } from "./hook-table.ts";
import { cliError, EXIT_FAILURE, EXIT_USAGE } from "./lib/exit-codes.ts";
import { err, ok } from "./lib/result.ts";
import { run, type Main } from "./lib/run.ts";

export const USAGE = `Usage: check-plugin-structure.ts [-h|--help] [ROOT]

Validate plugin manifests, skill frontmatter, and agent frontmatter under
ROOT/plugins (default: .).

  -h, --help   Show this message and exit.
`;

const SUCCESS =
  "✓ Plugin manifests, skill frontmatter, and agent frontmatter are consistent.\n";

// ---------------------------------------------------------------- frontmatter

const SPACE = "[ \\t\\r\\n\\f\\v]";
const DELIMITER = new RegExp(`^---${SPACE}*$`);
const trim = (s: string): string => s.replace(new RegExp(`^${SPACE}+|${SPACE}+$`, "g"), "");

const lineList = (text: string): readonly string[] => {
  const lines = text.split("\n");
  return lines[lines.length - 1] === "" ? lines.slice(0, -1) : lines;
};

/**
 * True when the frontmatter carries `key` with a non-empty EFFECTIVE value.
 *
 * "Effective" is the subtlety: several YAML spellings look like a value but
 * resolve to null, and an empty description is exactly the silent drift this
 * check exists to catch. Rejected accordingly:
 *   key:                 (nothing)
 *   key: "" / key: ''    (explicit empty scalar)
 *   key: # comment       (a comment is not a value)
 *   key: |               (block opener with no indented body under it)
 *   key: null|Null|NULL|~   (the YAML Core schema's null spellings)
 *
 * The null match is deliberately case-SENSITIVE and exact: `NuLl` and
 * `nullable` are ordinary strings and must still pass.
 */
export const frontmatterHas = (text: string, key: string): boolean => {
  const lines = lineList(text);
  if (lines[0] !== "---") return false;
  const prefix = `${key}:`;
  let found = false;
  let inBlock = false;
  for (const line of lines.slice(1)) {
    if (DELIMITER.test(line)) return found;
    if (inBlock) {
      if (new RegExp(`^${SPACE}*$`).test(line)) continue;
      if (new RegExp(`^${SPACE}+`).test(line)) {
        found = true;
        inBlock = false;
        continue;
      }
      inBlock = false; // dedented back to a sibling key without any content
    }
    if (!line.startsWith(prefix)) continue;
    // In YAML a " #" (space-hash) begins a comment in a plain scalar.
    const value = trim(
      line.slice(prefix.length).replace(new RegExp(`${SPACE}+#.*$`), ""),
    );
    if (/^[|>][0-9+-]*$/.test(value)) {
      inBlock = true;
      continue;
    }
    if (["", '""', "''", "null", "Null", "NULL", "~"].includes(value)) continue;
    if (!value.startsWith("#")) found = true;
  }
  return found;
};

/** The trimmed raw text after `key:` on its first line in the frontmatter, or "". */
export const frontmatterValue = (text: string, key: string): string => {
  const lines = lineList(text);
  if (lines[0] !== "---") return "";
  const prefix = `${key}:`;
  for (const line of lines.slice(1)) {
    if (DELIMITER.test(line)) return "";
    if (line.startsWith(prefix)) return trim(line.slice(prefix.length));
  }
  return "";
};

// ----------------------------------------------------------------- filesystem

const kindOf = (path: string): "file" | "dir" | "other" => {
  try {
    const st = statSync(path); // follows symlinks, like bash -f / -d
    return st.isDirectory() ? "dir" : st.isFile() ? "file" : "other";
  } catch {
    return "other";
  }
};

const present = (path: string): boolean => {
  try {
    lstatSync(path); // a broken symlink is still a real, wrong entry
    return true;
  } catch {
    return false;
  }
};

const isExecutable = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

/** Visible entries of `dir` (bash globs skip dotfiles), sorted; [] if unreadable. */
const entries = (dir: string): readonly string[] => {
  try {
    return readdirSync(dir)
      .filter((e) => !e.startsWith("."))
      .sort();
  } catch {
    return [];
  }
};

const subdirs = (dir: string): readonly string[] =>
  entries(dir).filter((e) => kindOf(`${dir}/${e}`) === "dir");

const readText = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};

const STRERROR: Readonly<Record<string, string>> = {
  EISDIR: "Is a directory",
  ENOENT: "No such file or directory",
  EACCES: "Permission denied",
  ELOOP: "Too many levels of symbolic links",
};

const unreadable = (thrown: unknown): string => {
  const code =
    typeof thrown === "object" && thrown !== null && "code" in thrown
      ? String(thrown.code)
      : "";
  return `unreadable: ${STRERROR[code] ?? code}`;
};

// ------------------------------------------------------------------ JSON files

type Json = unknown;
const isRecord = (v: Json): v is Readonly<Record<string, Json>> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Parse a JSON object file; the `err` side is the one-line problem. */
const readJsonObject = (
  path: string,
): { readonly data: Readonly<Record<string, Json>> } | { readonly problem: string } => {
  const read = ((): { text: string } | { problem: string } => {
    try {
      return { text: readFileSync(path, "utf8") };
    } catch (thrown) {
      return { problem: unreadable(thrown) };
    }
  })();
  if ("problem" in read) return read;
  const parsed = ((): { v: Json } | undefined => {
    try {
      return { v: JSON.parse(read.text) };
    } catch {
      return undefined;
    }
  })();
  if (parsed === undefined) return { problem: "not valid JSON" };
  return isRecord(parsed.v)
    ? { data: parsed.v }
    : { problem: "top level is not a JSON object" };
};

/** Python-truthiness of a JSON value: null, false, 0, "", [] and {} are empty. */
const isEmpty = (v: Json): boolean =>
  v === undefined ||
  v === null ||
  v === false ||
  v === 0 ||
  v === "" ||
  (Array.isArray(v) && v.length === 0) ||
  (isRecord(v) && Object.keys(v).length === 0);

const repr = (v: Json): string =>
  typeof v === "string" ? `'${v}'` : JSON.stringify(v);

const checkManifest = (pluginDir: string, pluginName: string): readonly string[] => {
  const manifest = `${pluginDir}/.claude-plugin/plugin.json`;
  if (kindOf(manifest) !== "file") {
    return [`${pluginDir}: missing .claude-plugin/plugin.json`];
  }
  const r = readJsonObject(manifest);
  if ("problem" in r) return [`${manifest}: ${r.problem}`];
  const missing = ["name", "version", "description"].find((k) => isEmpty(r.data[k]));
  if (missing !== undefined) {
    return [`${manifest}: missing or empty '${missing}'`];
  }
  return r.data["name"] === pluginName
    ? []
    : [
        `${manifest}: name ${repr(r.data["name"])} does not match plugin directory '${pluginName}'`,
      ];
};

// Both command prefix forms Claude Code ships: quoted root (spaces-safe) and bare.
const ROOT_PREFIXES = ['"${CLAUDE_PLUGIN_ROOT}"/', "${CLAUDE_PLUGIN_ROOT}/"];

/**
 * Every "command" string anywhere in the tree. hooks.json nests commands at
 * arbitrary depth (the "hooks" wrapper, per-event groups, their inner lists),
 * so walk the whole tree instead of hard-coding the schema.
 */
const findCommands = (v: Json): readonly string[] =>
  Array.isArray(v)
    ? v.flatMap(findCommands)
    : isRecord(v)
      ? [
          ...(typeof v["command"] === "string" ? [v["command"]] : []),
          ...Object.values(v).flatMap(findCommands),
        ]
      : [];

const commandProblem = (pluginDir: string, cmd: string): string | undefined => {
  const prefix = ROOT_PREFIXES.find((p) => cmd.startsWith(p));
  if (prefix === undefined) return undefined;
  const rest = cmd.slice(prefix.length);
  const executable = rest.trim() === "" ? rest : (rest.trim().split(/\s+/)[0] ?? rest);
  const full = executable.startsWith("/") ? executable : `${pluginDir}/${executable}`;
  if (kindOf(full) !== "file") return `command path not found: ${cmd}`;
  if (!isExecutable(full)) return `command path not executable: ${cmd}`;
  return undefined;
};

const checkHooks = (pluginDir: string): readonly string[] => {
  const file = `${pluginDir}/hooks/hooks.json`;
  if (!present(file)) return [];
  const r = readJsonObject(file);
  if ("problem" in r) return [`${file}: ${r.problem}`];
  // Like the bash original, only the first bad command is reported.
  const problem = findCommands(r.data)
    .map((cmd) => commandProblem(pluginDir, cmd))
    .find((p) => p !== undefined);
  return problem === undefined ? [] : [`${file}: ${problem}`];
};

const checkFrontmatterDoc = (
  file: string,
  expected: string,
  label: string,
): readonly string[] => {
  const text = readText(file) ?? "";
  if (!frontmatterHas(text, "name")) {
    return [`${file}: frontmatter missing 'name' (or no leading '---' delimiter)`];
  }
  const declared = frontmatterValue(text, "name");
  return [
    ...(frontmatterHas(text, "description")
      ? []
      : [`${file}: frontmatter missing a non-empty 'description'`]),
    ...(declared === expected
      ? []
      : [`${file}: name '${declared}' does not match ${label} '${expected}'`]),
  ];
};

const checkScripts = (scriptsDir: string): readonly string[] =>
  [".sh", ".py"].flatMap((ext) =>
    entries(scriptsDir)
      .filter((e) => e.endsWith(ext))
      .map((e) => `${scriptsDir}/${e}`)
      .filter((s) => present(s) && kindOf(s) !== "other" && !isExecutable(s))
      .map((s) => `${s}: not executable (chmod +x)`),
  );

// ------------------------------------------------------------ import boundary

const SOURCE_FILE = /\.[cm]?[jt]s$/;

/** The compiler takes longer to load than the rest of the check, so only load it for a file that needs parsing. */
const loadTypeScript = (): typeof TS =>
  // `require` is untyped, and a synchronous main can't await a typed import().
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  createRequire(import.meta.url)("typescript") as typeof TS;

/** Module specifiers of the import nodes in a parsed file (not text in comments, strings or regexes). */
const specifiersIn = (ts: typeof TS, node: TS.Node): readonly string[] => {
  const own =
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier !== undefined &&
    ts.isStringLiteral(node.moduleSpecifier)
      ? [node.moduleSpecifier.text]
      : ts.isImportEqualsDeclaration(node) &&
          ts.isExternalModuleReference(node.moduleReference) &&
          ts.isStringLiteral(node.moduleReference.expression)
        ? [node.moduleReference.expression.text]
        : ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword &&
            node.arguments[0] !== undefined &&
            ts.isStringLiteralLike(node.arguments[0])
          ? [node.arguments[0].text]
          : [];
  return [...own, ...node.getChildren().flatMap((child) => specifiersIn(ts, child))];
};

/** Relative specifiers `file` imports, read from its syntax tree. */
const relativeImports = (file: string, text: string): readonly string[] => {
  const ts = loadTypeScript();
  return specifiersIn(
    ts,
    ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
  ).filter((spec) => spec.startsWith("./") || spec.startsWith("../"));
};

/** True when a relative specifier in `file` resolves outside the directory `base`. */
const leaves = (base: string, file: string, spec: string): boolean =>
  relative(base, resolve(dirname(file), spec)).startsWith("..");

const CONTINUATION = String.raw`(?:\\(?:\r\n|[\r\n\u2028\u2029]))*`;
const DOT = String.raw`(?:\.|\\(?:\.|x2e|u002e|u\{0*2e\}?|0?56))`;
const SLASH = String.raw`(?:\/|\\(?:\/|x2f|u002f|u\{0*2f\}?|0?57))`;

/**
 * Every quote that could open a string starting with "./" or "../" (group 2
 * runs to the next such quote), including characters spelled as escapes, with
 * or without line continuations. The lookahead keeps matches from hiding each
 * other.
 */
const RELATIVE_STRING = new RegExp(
  `(["'\`])(?=(${CONTINUATION}${DOT}${CONTINUATION}(?:${DOT}${CONTINUATION})?${SLASH}(?:(?!\\1)[^])*))`,
  "gi",
);

const RESERVED =
  "await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|function|if|implements|import|in|instanceof|interface|let|new|null|package|private|protected|public|return|static|super|switch|this|throw|true|try|typeof|var|void|while|with|yield";

/**
 * Code right before a quote that rules out a specifier, even in a file with
 * syntax errors, because the parser never skips these tokens to reach it:
 *   name("     an argument of a call to a name other than `import` or `require`
 *   .name, "   a later item of a list
 *   name \"    an escaped quote after a word, as in text inside a string
 *   (/"        a regex, or a division
 * A reserved word is not a name: after a syntax error the parser may skip it.
 * At most spaces and tabs may separate the tokens, so none of them can be the
 * tail of a comment.
 */
const NOT_A_SPECIFIER = new RegExp(
  [
    String.raw`[\s(,.=!:;](?!(?:import|require)\()[\w$]+\($`,
    String.raw`\.(?!(?:${RESERVED}),)[A-Za-z_$][\w$]*,[ \t]*$`,
    String.raw`[\s(,.=!:;](?!(?:${RESERVED})[ \t])[A-Za-z_$][\w$]*[ \t]+\\$`,
    String.raw`\(\/$`,
  ].join("|"),
);

/**
 * False only when no string in `text` can be a relative specifier that leaves
 * `base`, whatever the syntax around it. It can't tell strings from comments or
 * always see which strings are imports, so true means "parse the file to find out".
 */
const mayLeave = (base: string, file: string, text: string): boolean =>
  [...text.matchAll(RELATIVE_STRING)].some((match) => {
    const [, quote, body = ""] = match;
    // An unescaped newline ends a quoted string, closed or not.
    const raw = quote === "`" ? body : (body.split("\n", 1)[0] ?? "");
    const escaped = /[\\\r\u2028\u2029]/.test(raw);
    // A template with a substitution is never a specifier.
    const outside =
      escaped ||
      (raw.includes("..") &&
        !(quote === "`" && raw.includes("${")) &&
        leaves(base, file, raw));
    return (
      outside &&
      !NOT_A_SPECIFIER.test(text.slice(Math.max(0, match.index - 80), match.index))
    );
  });

/** Source files under `dir`, skipping dotdirs and node_modules. */
const sourceFiles = (dir: string): readonly string[] =>
  entries(dir).flatMap((e) => {
    const path = `${dir}/${e}`;
    if (kindOf(path) === "dir") return e === "node_modules" ? [] : sourceFiles(path);
    return SOURCE_FILE.test(e) ? [path] : [];
  });

/**
 * A plugin installs on its own (docs/testing.md), so a relative import that
 * resolves outside its directory (the repo's scripts/ts/lib/, another plugin)
 * breaks the installed copy. Bare package names are not checked.
 */
const checkImports = (pluginDir: string): readonly string[] => {
  const base = resolve(pluginDir);
  return sourceFiles(pluginDir).flatMap((file) => {
    const text = readText(file) ?? "";
    if (!mayLeave(base, file, text)) return [];
    return relativeImports(file, text)
      .filter((spec) => leaves(base, file, spec))
      .map((spec) => `${file}: imports '${spec}', outside the plugin (a plugin installs on its own)`);
  });
};

const checkPlugin = (pluginDir: string): readonly string[] => {
  const pluginName = pluginDir.slice(pluginDir.lastIndexOf("/") + 1);
  const rootSkill = `${pluginDir}/SKILL.md`;
  const skills = subdirs(`${pluginDir}/skills`).flatMap((name) => {
    const dir = `${pluginDir}/skills/${name}`;
    const md = `${dir}/SKILL.md`;
    return kindOf(md) === "file"
      ? [
          ...checkFrontmatterDoc(md, name, "skill directory"),
          ...checkScripts(`${dir}/scripts`),
        ]
      : [`${dir}: missing SKILL.md`];
  });
  const agents = entries(`${pluginDir}/agents`)
    .filter((e) => e.endsWith(".md"))
    .flatMap((e) =>
      checkFrontmatterDoc(`${pluginDir}/agents/${e}`, e.slice(0, -3), "filename"),
    );
  return [
    ...checkManifest(pluginDir, pluginName),
    ...checkHooks(pluginDir),
    ...checkImports(pluginDir),
    ...(kindOf(rootSkill) === "file"
      ? [
          ...checkFrontmatterDoc(rootSkill, pluginName, "plugin directory"),
          ...checkScripts(`${pluginDir}/scripts`),
        ]
      : []),
    ...skills,
    ...agents,
  ];
};

// ------------------------------------------------------------ hook table

/** Map a hook path (relative to ~/.claude/skills/) to its location in the repo. */
const repoPathOf = (root: string, skillsRelative: string): string =>
  `${root}/plugins/${skillsRelative}`;

const checkHookTable = (root: string): readonly string[] => {
  const file = `${root}/${HOOK_TABLE_FILE}`;
  if (!present(file)) return [];
  const t = parseHookTable(readFileSync(file, "utf8"));
  if (t.tag === "err") return [`${file}: ${t.error}`];
  const live = new Set(t.value.map((r) => repoPathOf(root, r.script)));
  return t.value.flatMap((row) => {
    const target = repoPathOf(root, row.script);
    const old = repoPathOf(root, row.legacy);
    return [
      ...(kindOf(target) === "file"
        ? []
        : [`${file}: registered hook has no file: ${row.script} (expected ${target})`]),
      ...(live.has(old) || kindOf(old) === "file"
        ? [`${file}: legacy command is still live (retire the file): ${row.legacy}`]
        : []),
    ];
  });
};

// ------------------------------------------------------------------------ CLI

export const main: Main = (argv) => {
  const first = argv[0];
  if (first === "-h" || first === "--help") return ok(USAGE);
  const root = first ?? ".";
  if (kindOf(root) !== "dir") {
    return err(cliError(EXIT_USAGE, `::error::ROOT does not exist: ${root}`));
  }
  const plugins = subdirs(`${root}/plugins`);
  if (plugins.length === 0) {
    return err(
      cliError(EXIT_FAILURE, `::error::no plugins found under ${root}/plugins/`),
    );
  }
  const errors = [
    ...plugins.flatMap((p) => checkPlugin(`${root}/plugins/${p}`)),
    ...checkHookTable(root),
  ];
  return errors.length > 0
    ? err(
        cliError(
          EXIT_FAILURE,
          `::error::Plugin structure validation failed:\n${errors.map((e) => `  ${e}`).join("\n")}`,
        ),
      )
    : ok(SUCCESS);
};

if (import.meta.main) run(main);
