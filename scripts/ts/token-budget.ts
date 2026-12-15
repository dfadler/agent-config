// Report real token counts for the text every session loads: claude/CLAUDE.md,
// claude/conventions/*.md and the frontmatter of every SKILL.md. Uses the free
// count_tokens endpoint (https://platform.claude.com/docs/en/build-with-claude/token-counting).
//
// Report only: size never fails the run, so a contributor without a key is not blocked.
// Counts are specific to --model, and each request adds a few tokens of message framing.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

export const API_URL = "https://api.anthropic.com/v1/messages/count_tokens";
export const API_VERSION = "2026-10-21";
/** The repo's default eval model (run-evals/tiers.ts); override with --model. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

const USAGE = `Usage: token-budget.ts [--model <id>] [--max-total <tokens>]

Print token counts for always-loaded text. Needs ANTHROPIC_API_KEY (a Console API key);
without one it prints a notice and exits 0. --max-total adds a warning, never a failure.
`;

export interface Target {
  readonly group: string;
  readonly file: string;
  readonly text: string;
}

/** The `---` block a session loads for a skill (name, description, hints). */
export const frontmatter = (text: string): string => /^---\n[\s\S]*?\n---\n/.exec(text)?.[0] ?? "";

const read = (path: string): string => readFileSync(path, "utf8");

const dirs = (path: string): string[] =>
  existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];

export const collectTargets = (root: string): Target[] => {
  const targets: Target[] = [];
  const add = (group: string, file: string, text: string): void => {
    targets.push({ group, file, text });
  };
  add("CLAUDE.md", "claude/CLAUDE.md", read(join(root, "claude/CLAUDE.md")));
  const conventions = join(root, "claude/conventions");
  for (const f of readdirSync(conventions).filter((n) => n.endsWith(".md")).sort()) {
    add("conventions", `claude/conventions/${f}`, read(join(conventions, f)));
  }
  for (const plugin of dirs(join(root, "plugins")).sort()) {
    const candidates = [
      `plugins/${plugin}/SKILL.md`,
      ...dirs(join(root, "plugins", plugin, "skills")).sort().map((s) => `plugins/${plugin}/skills/${s}/SKILL.md`),
    ];
    for (const rel of candidates) {
      if (existsSync(join(root, rel))) add("skill frontmatter", rel, frontmatter(read(join(root, rel))));
    }
  }
  return targets;
};

export type Count = (text: string) => Promise<number>;

export const apiCounter =
  (fetchFn: typeof fetch, key: string, model: string): Count =>
  async (text) => {
    const res = await fetchFn(API_URL, {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": API_VERSION, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: text }] }),
    });
    // Status only: never print the response, and never the request headers (they carry the key).
    if (!res.ok) throw new Error(`count_tokens failed: HTTP ${String(res.status)}`);
    const data: unknown = await res.json();
    const n = typeof data === "object" && data !== null && "input_tokens" in data ? data.input_tokens : undefined;
    if (typeof n !== "number") throw new Error("count_tokens response has no input_tokens");
    return n;
  };

export interface Result {
  readonly code: number;
  readonly out: string;
}

export const main = async (
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  fetchFn: typeof fetch = fetch,
  root: string = process.cwd(),
): Promise<Result> => {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: { model: { type: "string" }, "max-total": { type: "string" }, help: { type: "boolean", short: "h" } },
    }));
  } catch (e) {
    return { code: 2, out: `${e instanceof Error ? e.message : String(e)}\n${USAGE}` };
  }
  if (values.help === true) return { code: 0, out: USAGE };
  const maxRaw = values["max-total"];
  if (maxRaw !== undefined && !/^[0-9]+$/.test(maxRaw)) {
    return { code: 2, out: `--max-total must be a whole number: '${maxRaw}'\n${USAGE}` };
  }
  const key = env["ANTHROPIC_API_KEY"];
  if (key === undefined || key === "") {
    return { code: 0, out: "token-budget: ANTHROPIC_API_KEY is not set, skipping (needs a Console API key).\n" };
  }
  const model = values.model ?? DEFAULT_MODEL;
  const count = apiCounter(fetchFn, key, model);
  const totals = new Map<string, number>();
  let out = `Token counts for ${model} (each includes a few tokens of request framing)\n`;
  try {
    for (const t of collectTargets(root)) {
      const n = await count(t.text);
      totals.set(t.group, (totals.get(t.group) ?? 0) + n);
      out += `${String(n).padStart(7)}  ${t.file}\n`;
    }
  } catch (e) {
    return { code: 1, out: `${out}::error::${e instanceof Error ? e.message : String(e)}\n` };
  }
  let total = 0;
  for (const [group, n] of totals) {
    total += n;
    out += `${String(n).padStart(7)}  ${group} total\n`;
  }
  out += `${String(total).padStart(7)}  all always-loaded text\n`;
  if (maxRaw !== undefined && total > Number(maxRaw)) {
    out += `::warning::always-loaded text is ${String(total)} tokens, over the ${maxRaw}-token budget.\n`;
  }
  return { code: 0, out };
};

if (import.meta.main) {
  const { code, out } = await main(process.argv.slice(2), process.env);
  (code === 0 ? process.stdout : process.stderr).write(out);
  process.exitCode = code;
}
