// Checks a lens reference-file pair, and disagreements.md, against ids.lock.
//
// CI runs this without the private corpus: ids.lock (built locally by
// build-ids-lock.ts) is the only id source. Rules are in the plugin spec
// section 2.6; each failure prints `<target>: <CODE>: <detail>`.
//
// Standalone: node builtins only (a plugin installs on its own).
// Exit codes: 0 clean, 1 findings, 2 bad usage.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REFS = join(HERE, "..", "..", "skills", "lens", "references");
const DEFAULT_LOCK = join(HERE, "ids.lock");

export const USAGE = `Usage: check-lens-refs.ts <slug>... [--refs DIR] [--lock FILE]
       check-lens-refs.ts --disagreements [FILE] [--refs DIR] [--lock FILE]
       check-lens-refs.ts --ids-in FILE... [--lock FILE]   (every id cited in FILE is in ids.lock)

Checks DIR/lens-<slug>.md and DIR/lens-<slug>.ids.md against ids.lock, or
validates disagreements.md (every id is in ids.lock and has a URL on a line
of its block). Defaults: DIR = ../../skills/lens/references, FILE = DIR/disagreements.md,
lock = ids.lock beside this script.
`;

export const CAPS = { lensLines: 100, lensChars: 5500, idsRows: 40, idsChars: 9000, paraphraseWords: 25 } as const;
export const MARKS: ReadonlySet<string> = new Set(["C", "D", "S", "I", "K", "P", "T"]);
export const INSPIRATION_SLUGS: ReadonlySet<string> = new Set(["wall", "thompson"]);
const CLASSES = ["primary", "primary-digest", "inspiration"];
export const HEADINGS = ["## Questions", "## Lets pass", "## Contested and era-bound", "## Defers to", "## Disagreements"];
const Q_LABELS = ["Objects when:", "On a plan:", "Passes when:"];

export type Finding = { code: string; detail: string };
export type Lock = ReadonlyMap<string, string>; // id -> first source URL

export const parseLock = (text: string): Lock =>
  new Map(
    text
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [id = "", , url = ""] = l.split(" ");
        return [id, url] as const;
      }),
  );

const ID_RE = /\b[A-Z]{2,}-\d{3}\b/g;
const idsIn = (s: string): string[] => s.match(ID_RE) ?? [];

/** Drops fenced blocks, inline code and double-quoted spans (limit 1 exempts them). */
const stripQuoted = (s: string): string =>
  s
    .replace(/^```[\s\S]*?^```/gm, "")
    .replace(/`[^`\n]*`/g, "")
    .replace(/["“][^"”\n]*["”]/g, "");

const FIRST_PERSON = /\b(I|I'd|I'll|my|we)\b/i;

const section = (lines: string[], heading: string): string[] => {
  const start = lines.indexOf(heading);
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return end < 0 ? rest : rest.slice(0, end);
};

const tableRows = (idsText: string): string[][] =>
  idsText
    .split("\n")
    .filter((l) => l.startsWith("|") && !/^\|\s*(id\s*\||-)/.test(l))
    .map((l) => l.replace(/^\||\|\s*$/g, "").split("|").map((c) => c.trim()));

export const checkLens = (slug: string, lensText: string, idsText: string, lock: Lock): Finding[] => {
  const f: Finding[] = [];
  const add = (code: string, detail: string): number => f.push({ code, detail });
  const person = slug.toUpperCase();
  const lines = lensText.replace(/\n$/, "").split("\n");

  // Structure
  const headings = lines.filter((l) => /^#{1,2} /.test(l) && !l.startsWith("```"));
  const expectHead = `# Lens: ${slug} (`;
  if (!headings[0]?.startsWith(expectHead)) add("HEADINGS", `first heading must start with "${expectHead}"`);
  if (JSON.stringify(headings.slice(1)) !== JSON.stringify(HEADINGS))
    add("HEADINGS", `expected ${HEADINGS.join(" > ")}; found ${headings.slice(1).join(" > ") || "none"}`);
  const meta = /^Evidence class: (\S+)$/.exec(lines[1] ?? "");
  if (!meta || !CLASSES.includes(meta[1] ?? ""))
    add("META_LINE", `line 2 must be "Evidence class: <${CLASSES.join("|")}>"`);
  if (INSPIRATION_SLUGS.has(slug) && meta?.[1] !== "inspiration")
    add("INSPIRATION_CLASS", `${slug} is inspiration class; line 2 must say "Evidence class: inspiration"`);
  if (!/^Focus: \S/m.test(lensText)) add("FOCUS", "missing a `Focus:` line");

  // Questions: Q1.. sequential, each with its labels
  const qLines = section(lines, "## Questions");
  const qStarts = qLines.flatMap((l, i) => (/^Q\d\./.test(l) ? [i] : []));
  qStarts.forEach((s, k) => {
    const n = k + 1;
    const block = qLines.slice(s, qStarts[k + 1] ?? qLines.length);
    if (!block[0]?.startsWith(`Q${String(n)}.`)) add("QUESTION_ORDER", `expected Q${String(n)} at position ${String(n)}`);
    for (const label of Q_LABELS)
      if (!block.some((l) => l.includes(label))) add("QUESTION_LABEL", `Q${String(n)} lacks "${label}"`);
  });
  if (qStarts.length < 1 || qStarts.length > 6) add("QUESTION_COUNT", `need Q1..Q6, found ${String(qStarts.length)} questions`);

  // Caps
  if (lines.length > CAPS.lensLines) add("CAP_LINES", `${String(lines.length)} lines > ${String(CAPS.lensLines)}`);
  if (lensText.length > CAPS.lensChars) add("CAP_CHARS", `${String(lensText.length)} characters > ${String(CAPS.lensChars)}`);
  const rows = tableRows(idsText);
  if (rows.length > CAPS.idsRows) add("CAP_ROWS", `${String(rows.length)} rows > ${String(CAPS.idsRows)}`);
  if (idsText.length > CAPS.idsChars) add("CAP_IDS_CHARS", `${String(idsText.length)} characters > ${String(CAPS.idsChars)}`);

  // Id table
  const table = new Set<string>();
  for (const r of rows) {
    const [id = "", para = "", mark = "", n = "", url = ""] = r;
    if (r.length !== 5) {
      add("ROW_SHAPE", `row "${id}" has ${String(r.length)} cells, need 5`);
      continue;
    }
    if (!id.startsWith(`${person}-`)) add("ROW_FOREIGN_ID", `${id} in ${slug} ids table`);
    if (table.has(id)) add("ROW_DUPLICATE", id);
    table.add(id);
    if (!lock.has(id)) add("ID_NOT_LOCKED", `${id} is not in ids.lock`);
    if (!/^\d+$/.test(n)) add("ROW_N", `${id}: n must be a number, got "${n}"`);
    if (!/^https:\/\/\S+$/.test(url)) add("ROW_URL", `${id}: needs an https:// source URL, got "${url}"`);
    for (const m of mark === "-" ? [] : mark.split(/[\s,]+/).filter(Boolean))
      if (!MARKS.has(m)) add("MARK", `${id}: mark "${m}" is outside {${[...MARKS].join(",")}}; use "-" for none`);
    const words = para.split(/\s+/).filter(Boolean).length;
    if (words > CAPS.paraphraseWords) add("PARAPHRASE_WORDS", `${id}: ${String(words)} words > ${String(CAPS.paraphraseWords)}`);
  }

  // Ids cited in the lens file
  const inQuestions = new Set(idsIn(qLines.join("\n")));
  for (const id of new Set(idsIn(lensText))) {
    if (!id.startsWith(`${person}-`)) add("FOREIGN_ID", `${id} may appear only in disagreements.md`);
    else if (!table.has(id)) add(inQuestions.has(id) ? "Q_ID_NOT_IN_TABLE" : "ID_NOT_IN_TABLE", `${id} is not in lens-${slug}.ids.md`);
  }

  // Limit 1: no first person outside fences and quotes
  const fp = FIRST_PERSON.exec(stripQuoted(lensText));
  if (fp) add("FIRST_PERSON", `"${fp[0]}" outside a fence or quote`);
  return f;
};

const DM_FIELDS = ["axis:", "tags:", "sides:", "max-severity:"];

// Any file outside the lens references (a skill that cites ids) must cite locked ids only.
export const checkIdsIn = (text: string, lock: Lock): Finding[] =>
  [...new Set(idsIn(text))].filter((id) => !lock.has(id)).map((id) => ({ code: "ID_NOT_LOCKED", detail: `${id} is not in ids.lock` }));

export const checkDisagreements = (text: string, lock: Lock): Finding[] => {
  const f: Finding[] = [];
  const blocks = text.split(/^(?=## )/m).filter((b) => /^## DM\d+/.test(b));
  if (blocks.length === 0) f.push({ code: "NO_BLOCKS", detail: "no `## DMnn` blocks found" });
  for (const b of blocks) {
    const name = /^## (DM\d+)/.exec(b)?.[1] ?? "?";
    for (const field of DM_FIELDS)
      if (!new RegExp(`^${field}`, "m").test(b)) f.push({ code: "DM_FIELD", detail: `${name} lacks "${field}"` });
    const sev = /^max-severity:\s*(.*)$/m.exec(b)?.[1]?.trim();
    if (sev && !/^(objection|concern|note)(\s*\|\s*(objection|concern|note))?$/.test(sev))
      f.push({ code: "DM_SEVERITY", detail: `${name}: max-severity "${sev}"` });
    const lines = b.split("\n");
    for (const id of new Set(idsIn(b))) {
      if (!lock.has(id)) f.push({ code: "ID_NOT_LOCKED", detail: `${name}: ${id} is not in ids.lock` });
      if (!lines.some((l) => l.includes(id) && /https:\/\/\S+/.test(l)))
        f.push({ code: "NO_URL", detail: `${name}: ${id} has no line with a URL in its block` });
    }
  }
  return f;
};

export type Io = { out: (t: string) => void; err: (t: string) => void };

const flag = (argv: string[], name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i < 0 ? undefined : argv[i + 1];
};

export const main = (argv: string[], io: Io): number => {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    io.err(USAGE);
    return argv.length === 0 ? 2 : 0;
  }
  const refs = flag(argv, "--refs") ?? DEFAULT_REFS;
  const lockFile = flag(argv, "--lock") ?? DEFAULT_LOCK;
  if (!existsSync(lockFile)) {
    io.err(`ids.lock not found: ${lockFile}`);
    return 2;
  }
  const lock = parseLock(readFileSync(lockFile, "utf8"));
  const dis = argv.indexOf("--disagreements");
  const valued = new Set(["--refs", "--lock"]);
  const positional = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1] ?? ""));
  const targets: [string, Finding[]][] = [];
  const read = (p: string): string | null => (existsSync(p) ? readFileSync(p, "utf8") : null);
  if (argv.includes("--ids-in")) {
    for (const file of positional) {
      const text = read(file);
      if (text === null) {
        io.err(`not found: ${file}`);
        return 2;
      }
      targets.push([file, checkIdsIn(text, lock)]);
    }
  } else if (dis >= 0) {
    const file = positional[0] ?? join(refs, "disagreements.md");
    const text = read(file);
    if (text === null) {
      io.err(`not found: ${file}`);
      return 2;
    }
    targets.push([file, checkDisagreements(text, lock)]);
  } else {
    for (const slug of positional) {
      const lens = read(join(refs, `lens-${slug}.md`));
      const ids = read(join(refs, `lens-${slug}.ids.md`));
      if (lens === null || ids === null) {
        io.err(`missing lens-${slug}.md or lens-${slug}.ids.md in ${refs}`);
        return 2;
      }
      targets.push([slug, checkLens(slug, lens, ids, lock)]);
    }
  }
  let total = 0;
  for (const [name, findings] of targets) {
    for (const { code, detail } of findings) io.out(`${name}: ${code}: ${detail}`);
    total += findings.length;
    if (findings.length === 0) io.out(`${name}: ok`);
  }
  return total ? 1 : 0;
};

if (import.meta.main)
  process.exitCode = main(process.argv.slice(2), {
    out: (t) => process.stdout.write(`${t}\n`),
    err: (t) => process.stderr.write(`${t}\n`),
  });
