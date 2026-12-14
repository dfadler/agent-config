// Builds ids.lock from the private principle corpus, for check-lens-refs.ts.
//
// Local only: the corpus is not in this repo, so CI checks reference files
// against the committed ids.lock instead. One line per live id, space-separated:
//
//   <PERSON-nnn> <first 8 hex of SHA-1 of the title> <first source URL>
//
// No titles and no text are written. A URL-less principle gets "-".
//
// Standalone: node builtins only (a plugin installs on its own).
// Exit codes: 0 ok, 1 corpus problem (no ids, duplicate id), 2 bad usage.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const USAGE = `Usage: build-ids-lock.ts <corpus-dir> [out-file]

Reads <corpus-dir>/<slug>/principles.md for every slug and writes ids.lock
(default: next to this script). Withdrawn and merged stubs are skipped.
`;

const ID = String.raw`([A-Z]+-\d{3})`;

/** One heading regex per corpus format. Group 1 = id, group 2 = rest of the line. */
export const HEADING_RES: readonly RegExp[] = [
  new RegExp(String.raw`^#{3,4} ${ID}(?:\s+[-–—])?\s+(.*)$`), // ### X-nnn Title / #### X-nnn - Title
  new RegExp(String.raw`^\*\*${ID}\*\*\s*(.*)$`), //                      **X-nnn** Title
  new RegExp(String.raw`^\*\*${ID}\.\s+(.*)$`), //                        **X-nnn. Title**
  new RegExp(String.raw`^\*\*${ID}\s+[—–-]\s+(.*)$`), //        **X-nnn — Title**
  new RegExp(String.raw`^\*\*${ID}\s+(.*)$`), //                          **X-nnn Title.**
];

const STUB = /withdrawn|merged into/i;
const URL_RE = /https?:\/\/[^\s)\]>]+/;
const ANY_HEADING = /^#{1,6} /;

export type Entry = { id: string; titleHash: string; url: string };

const headingOf = (line: string): { id: string; title: string } | null => {
  for (const re of HEADING_RES) {
    const m = re.exec(line);
    if (m?.[1] !== undefined) return { id: m[1], title: (m[2] ?? "").replace(/[\s*]+$/, "").trim() };
  }
  return null;
};

const sha8 = (s: string): string => createHash("sha1").update(s).digest("hex").slice(0, 8);

/** Live entries of one principles.md. A block runs to the next heading. */
export const parseCorpus = (text: string): Entry[] => {
  const out: Entry[] = [];
  let cur: { id: string; title: string; url: string } | null = null;
  const flush = (): void => {
    if (cur) out.push({ id: cur.id, titleHash: sha8(cur.title), url: cur.url || "-" });
    cur = null;
  };
  for (const line of text.split("\n")) {
    const h = headingOf(line);
    if (h) {
      flush();
      if (!STUB.test(line)) cur = { ...h, url: "" };
    } else if (ANY_HEADING.test(line)) {
      flush();
    } else if (cur && !cur.url) {
      cur.url = URL_RE.exec(line)?.[0].replace(/[.,;]+$/, "") ?? "";
    }
  }
  flush();
  return out;
};

export type Io = { out: (t: string) => void; err: (t: string) => void };

export const main = (argv: string[], io: Io): number => {
  if (argv.includes("-h") || argv.includes("--help")) {
    io.out(USAGE);
    return 0;
  }
  const [corpus, outFile = join(dirname(fileURLToPath(import.meta.url)), "ids.lock")] = argv;
  if (!corpus || argv.length > 2 || !existsSync(corpus)) {
    io.err(USAGE);
    return 2;
  }
  const seen = new Map<string, Entry>();
  let bad = 0;
  for (const slug of readdirSync(corpus).sort()) {
    const file = join(corpus, slug, "principles.md");
    if (!existsSync(file)) continue;
    for (const e of parseCorpus(readFileSync(file, "utf8"))) {
      if (seen.has(e.id)) {
        io.err(`duplicate live id ${e.id} in ${file}`);
        bad++;
      } else seen.set(e.id, e);
    }
  }
  if (seen.size === 0) {
    io.err(`no ids found under ${corpus}`);
    return 1;
  }
  const lines = [...seen.values()].sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(outFile, lines.map((e) => `${e.id} ${e.titleHash} ${e.url}`).join("\n") + "\n");
  io.out(`wrote ${String(lines.length)} ids to ${outFile}`);
  return bad ? 1 : 0;
};

if (import.meta.main)
  process.exitCode = main(process.argv.slice(2), {
    out: (t) => process.stdout.write(`${t}\n`),
    err: (t) => process.stderr.write(`${t}\n`),
  });
