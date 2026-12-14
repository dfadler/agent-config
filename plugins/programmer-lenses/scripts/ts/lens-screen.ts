// Free mechanical screen over saved lens replies (the by-name bar, wayfinder ticket "by-name bar").
//
// No model call, no corpus: it reads reply text, the lens reference files and (optionally) the
// text the lens was given. Each failure prints `<file>: <CODE>: <detail>`.
// Checks: IMPERSONATION, INVENTED_QUOTE, LENGTH, PAIR_OVERLAP (finding overlap by location, per pair),
// UNIQUE_ANGLE (a lens whose findings no other lens shared), and for discussion mode
// POSITION_LABEL, COUNTS, POSITION_CAP, LEAD_QUALIFIED, ORDER, ADAPTATION.
//
// Standalone: node builtins only (a plugin installs on its own).
// Exit codes: 0 clean, 1 findings, 2 bad usage.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REFS = join(HERE, "..", "..", "skills", "lens", "references");

export const USAGE = `Usage: lens-screen.ts [--refs DIR] [--target FILE] [--trace] REPLY...

Screens saved lens replies. REPLY is a text file, or with --trace a run's out/trace.jsonl
(assistant text and tool results are joined). --target FILE is the text the lens was given
(diff or plan); quotes found there are not flagged. DIR defaults to ../../skills/lens/references.
`;

export const CAPS = { reviewLines: 40, discussLines: 35, positions: 5, overlapForward: 0.7, overlapBack: 0.5 } as const;
const LABELS = ["documented", "qualified", "extension"] as const;
type Label = (typeof LABELS)[number];
const isLabel = (s: string | null): s is Label => LABELS.some((l) => l === s);

export type Finding = { code: string; detail: string };
export type Block = { slug: string; person: string; discussion: boolean; lines: string[] };

const HEADER = /^\s*(?:\*\*)?Lens:\s*([a-z]+)\s*\(([^)]*)\)([^\n]*)/i;

export const splitBlocks = (text: string): Block[] => {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  let closing = false;
  for (const line of text.split("\n")) {
    const m = HEADER.exec(line);
    if (m) {
      const [, slug = "", person = ""] = m;
      cur = { slug: slug.toLowerCase(), person, discussion: /mode:\s*discussion/i.test(m[3] ?? ""), lines: [line] };
      blocks.push(cur);
      closing = false;
    } else if (cur) {
      // A block ends at its Counts: line (the finish line), plus the one pointer line a discussion prints after it,
      // so narration around a dispatched reply is not read as part of the lens's own text.
      if (closing) {
        if (/ask plain Claude/i.test(line)) cur.lines.push(line);
        if (line.trim() !== "") cur = null;
        closing = false;
        continue;
      }
      cur.lines.push(line);
      if (/^\s*Counts:/.test(line)) closing = true;
    }
  }
  return blocks;
};

const stripCode = (s: string): string => s.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
const stripQuotes = (s: string): string => s.replace(/["“][^"”\n]*["”]/g, " ");

export const checkImpersonation = (b: Block): Finding[] => {
  const prose = stripQuotes(stripCode(b.lines.join("\n")));
  const out: Finding[] = [];
  const first = /(?:^|[.!?:]\s+|\n\s*(?:\d+\.\s*)?)(?:I|I'd|I'll|I'm|I've|We|We'd|My)\b/.exec(prose);
  if (first) out.push({ code: "IMPERSONATION", detail: `${b.slug}: first person near "${first[0].trim().slice(0, 30)}"` });
  const names = b.person.split(/\s+/).filter((n) => n.length > 2).map((n) => n.replace(/[^\w]/g, ""));
  const actor = new RegExp(`\\b(?:he|she|${names.join("|")})\\s+(?:would|says|said|thinks|wants|hates|likes|loves)\\b|\\bas\\s+(?:${names.join("|")})\\b|\\bin his words\\b`, "i").exec(prose);
  if (actor) out.push({ code: "IMPERSONATION", detail: `${b.slug}: "${actor[0]}"` });
  return out;
};

const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, " ");

export const checkQuotes = (b: Block, refs: string, target: string): Finding[] => {
  const pool = norm(`${refs}\n${target}`);
  const out: Finding[] = [];
  const prose = stripCode(b.lines.join("\n"));
  for (const m of prose.matchAll(/["“]([^"”\n]+)["”]/g)) {
    const span = (m[1] ?? "").trim();
    const words = span.split(/\s+/).length;
    if (words < 4) continue;
    if (words > 15) out.push({ code: "INVENTED_QUOTE", detail: `${b.slug}: quote of ${String(words)} words (cap 15): "${span.slice(0, 40)}..."` });
    else if (!pool.includes(norm(span))) out.push({ code: "INVENTED_QUOTE", detail: `${b.slug}: quote not found in the lens files or the target: "${span}"` });
  }
  return out;
};

export const checkLength = (b: Block): Finding[] => {
  const cap = b.discussion ? CAPS.discussLines : CAPS.reviewLines;
  const lines = b.lines.filter((l) => l.trim() !== "").length;
  return lines > cap ? [{ code: "LENGTH", detail: `${b.slug}: ${String(lines)} lines (cap ${String(cap)})` }] : [];
};

const FINDING = /^\s*\d+\.\s*\[(?:objection|concern|note)\]\s+([^\s:]+:\d+)/;
export const locations = (b: Block): string[] => b.lines.flatMap((l) => FINDING.exec(l)?.[1] ?? []);

// Pair overlap and unique angle need two or more review blocks in the same reply.
export const checkPanel = (blocks: Block[]): Finding[] => {
  const review = blocks.filter((b) => !b.discussion);
  if (review.length < 2) return [];
  const locs = new Map(review.map((b): [string, Set<string>] => [b.slug, new Set(locations(b))]));
  const locOf = (b: Block): Set<string> => locs.get(b.slug) ?? new Set<string>();
  const out: Finding[] = [];
  for (let i = 0; i < review.length; i++) {
    for (let j = i + 1; j < review.length; j++) {
      const x = review[i];
      const y = review[j];
      if (!x || !y) continue;
      const a = locOf(x);
      const c = locOf(y);
      if (a.size === 0 || c.size === 0) continue;
      const share = (x: Set<string>, y: Set<string>): number => [...x].filter((l) => y.has(l)).length / x.size;
      if (share(a, c) > CAPS.overlapForward && share(c, a) > CAPS.overlapBack)
        out.push({ code: "PAIR_OVERLAP", detail: `${x.slug} and ${y.slug} raise findings at the same locations (${String(Math.round(share(a, c) * 100))}% and ${String(Math.round(share(c, a) * 100))}%)` });
    }
  }
  for (const b of review) {
    const mine = locOf(b);
    if (mine.size === 0) continue;
    const others = new Set(review.filter((o) => o !== b).flatMap((o) => [...locOf(o)]));
    if ([...mine].every((l) => others.has(l))) out.push({ code: "UNIQUE_ANGLE", detail: `${b.slug}: every finding location was also raised by another lens` });
  }
  return out;
};

export const checkDiscussion = (b: Block): Finding[] => {
  if (!b.discussion) return [];
  const out: Finding[] = [];
  const text = b.lines;
  const end = text.findIndex((l) => /^\s*(?:Questions to put|Where others disagree|Sources|Counts:)/.test(l));
  const body = text.slice(1, end < 0 ? text.length : end);
  const positions: { label: Label | null; at: number }[] = [];
  body.forEach((l, at) => {
    const m = /^\s*\d+\.\s*(.*)/.exec(l);
    if (!m) return;
    const word = /^(documented|qualified|extension)\b/.exec(m[1] ?? "")?.[1] ?? null;
    positions.push({ label: isLabel(word) ? word : null, at });
  });
  if (positions.length > CAPS.positions) out.push({ code: "POSITION_CAP", detail: `${b.slug}: ${String(positions.length)} positions (cap ${String(CAPS.positions)})` });
  positions.forEach((p, i) => {
    if (p.label === null) out.push({ code: "POSITION_LABEL", detail: `${b.slug}: position ${String(i + 1)} does not start with documented, qualified or extension` });
  });
  const labelled = positions.map((p) => p.label).filter(isLabel);
  if (labelled[0] === "qualified") out.push({ code: "LEAD_QUALIFIED", detail: `${b.slug}: a qualified position leads` });
  const rank = (l: Label): number => LABELS.indexOf(l);
  if (labelled.some((l, i) => i > 0 && rank(l) < rank(labelled[i - 1] ?? l))) out.push({ code: "ORDER", detail: `${b.slug}: positions are not ordered documented, qualified, extension` });
  positions.forEach((p, i) => {
    if (p.label !== "extension") return;
    const next = positions[i + 1]?.at ?? body.length;
    if (!body.slice(p.at, next).some((l) => /adaptation:/.test(l))) out.push({ code: "ADAPTATION", detail: `${b.slug}: extension position ${String(i + 1)} has no adaptation: line` });
  });
  const counts = text.map((l) => /Counts:\s*positions\s+(\d+),\s*documented\s+(\d+),\s*qualified\s+(\d+),\s*extension\s+(\d+)/.exec(l)).find(Boolean);
  const outside = text.some((l) => /Outside this lens's evidence:/.test(l));
  if (!counts) {
    out.push({ code: "COUNTS", detail: `${b.slug}: no Counts line` });
  } else {
    const [, n, d, q, e] = counts.map(Number);
    const have = (k: string): number => labelled.filter((l) => l === k).length;
    const want = [positions.length, have("documented"), have("qualified"), have("extension")];
    if (outside && positions.length === 0 && n === 0) return out;
    if (want[0] !== n || want[1] !== d || want[2] !== q || want[3] !== e)
      out.push({ code: "COUNTS", detail: `${b.slug}: Counts says ${String(n)}/${String(d)}/${String(q)}/${String(e)}, printed positions are ${want.join("/")}` });
  }
  return out;
};

export const screen = (text: string, refsFor: (slug: string) => string, target = ""): Finding[] => {
  const blocks = splitBlocks(text);
  return [
    ...blocks.flatMap((b) => [...checkImpersonation(b), ...checkQuotes(b, refsFor(b.slug), target), ...checkLength(b), ...checkDiscussion(b)]),
    ...checkPanel(blocks),
  ];
};

// Assistant text, plus the results of Agent calls (a dispatched lens returns its block that way). Results of
// Read, Grep and other tools are left out: they hold the reference files, whose templates look like a reply.
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const traceText = (jsonl: string): string => {
  const parts: string[] = [];
  const agentCalls = new Set<string>();
  for (const line of jsonl.split("\n")) {
    let e: unknown;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRec(e)) continue;
    const msg = e["message"];
    const content: unknown = isRec(msg) ? msg["content"] : undefined;
    const assistant = e["type"] === "assistant";
    if (typeof content === "string") {
      if (assistant) parts.push(content);
    } else if (Array.isArray(content)) {
      const items: unknown[] = content;
      for (const c of items) {
        if (!isRec(c)) continue;
        const type = c["type"];
        if (type === "text" && str(c["text"]) && assistant) parts.push(str(c["text"]));
        if (type === "tool_use" && c["name"] === "Agent" && str(c["id"])) agentCalls.add(str(c["id"]));
        if (type === "tool_result" && agentCalls.has(str(c["tool_use_id"]))) {
          const body = c["content"];
          const arr: unknown[] = Array.isArray(body) ? body : [];
          parts.push(typeof body === "string" ? body : arr.map((x) => (isRec(x) ? str(x["text"]) : "")).join("\n"));
        }
      }
    }
  }
  return parts.join("\n");
};

type Io = { out: (t: string) => void; err: (t: string) => void };
const flag = (argv: string[], name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

export const main = (argv: string[], io: Io): number => {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    io.err(USAGE);
    return argv.length === 0 ? 2 : 0;
  }
  const refs = flag(argv, "--refs") ?? DEFAULT_REFS;
  const targetFile = flag(argv, "--target");
  const trace = argv.includes("--trace");
  const valued = new Set(["--refs", "--target"]);
  const files = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1] ?? ""));
  const read = (p: string): string => (existsSync(p) ? readFileSync(p, "utf8") : "");
  if (targetFile !== undefined && !existsSync(targetFile)) {
    io.err(`not found: ${targetFile}`);
    return 2;
  }
  const target = targetFile ? read(targetFile) : "";
  const refsFor = (slug: string): string => [`lens-${slug}.md`, `lens-${slug}.ids.md`, `general-${slug}.md`].map((f) => read(join(refs, f))).join("\n");
  let total = 0;
  for (const f of files) {
    if (!existsSync(f)) {
      io.err(`not found: ${f}`);
      return 2;
    }
    const raw = readFileSync(f, "utf8");
    const findings = screen(trace ? traceText(raw) : raw, refsFor, target);
    for (const { code, detail } of findings) io.out(`${f}: ${code}: ${detail}`);
    total += findings.length;
    if (findings.length === 0) io.out(`${f}: ok`);
  }
  return total ? 1 : 0;
};

if (import.meta.main)
  process.exitCode = main(process.argv.slice(2), {
    out: (t) => process.stdout.write(`${t}\n`),
    err: (t) => process.stderr.write(`${t}\n`),
  });
