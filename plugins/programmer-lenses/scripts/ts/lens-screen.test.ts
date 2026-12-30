import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDiscussion, checkPanel, checkQuotes, main, screen, splitBlocks, traceText } from "./lens-screen.ts";

const firstBlock = (text: string): ReturnType<typeof splitBlocks>[number] => {
  const b = splitBlocks(text)[0];
  if (!b) throw new Error("no lens block in text");
  return b;
};
const codes = (text: string, refs = "", target = ""): string[] => [...new Set(screen(text, () => refs, target).map((f) => f.code))];
const review = (slug: string, person: string, ...locs: string[]): string =>
  [`Lens: ${slug} (${person}) | evidence class: primary | target: x`, ...locs.map((l, i) => `${String(i + 1)}. [concern] ${l} - a finding`), "Lens result: concerns raised", ""].join("\n");

const GOOD = [
  "Documented positions from second-hand sources; not the person's own view.",
  "Lens: wall (Larry Wall) | mode: discussion | evidence class: inspiration | question: q",
  "1. documented - A notation is a sublanguage.",
  "   Principles: WALL-023(-)    source domain: language design",
  "2. extension - Common cases are short.",
  "   Principles: WALL-019(-)",
  "   adaptation: syntax rule applied to a form config",
  "Questions to put to the team: Which pain?",
  "Counts: positions 2, documented 1, qualified 0, extension 1",
].join("\n");

describe("splitBlocks", () => {
  it("splits a panel reply into one block per lens header", () => {
    const blocks = splitBlocks(`${review("martin", "Robert Martin", "a.ts:1")}${review("beck", "Kent Beck", "a.ts:1")}`);
    expect(blocks.map((b) => b.slug)).toEqual(["martin", "beck"]);
    expect(blocks.every((b) => !b.discussion)).toBe(true);
  });
});

describe("block bounds", () => {
  it("ends a block at its Counts line, so narration after it is not screened", () => {
    const text = `${GOOD}\nFor an actionable recommendation, ask plain Claude.\n\nI ran the lenses inline, as asked.\n`;
    const b = firstBlock(text);
    expect(b.lines.at(-1)).toContain("ask plain Claude");
    expect(codes(text)).toEqual([]);
  });

  it("keeps only Agent results from a trace, not the reference files a Read returned", () => {
    const line = (o: unknown): string => JSON.stringify(o);
    const trace = [
      line({ type: "assistant", message: { content: [{ type: "tool_use", id: "r1", name: "Read" }, { type: "tool_use", id: "a1", name: "Agent" }] } }),
      line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "r1", content: "Lens: wall (Larry Wall) | template" }] } }),
      line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "a1", content: [{ type: "text", text: "Lens: beck (Kent Beck) | reply" }] }] } }),
    ].join("\n");
    const text = traceText(trace);
    expect(text).toContain("Lens: beck");
    expect(text).not.toContain("template");
  });
});

describe("screen", () => {
  it("accepts a clean discussion reply", () => {
    expect(screen(GOOD, () => "", "")).toEqual([]);
  });

  it("flags first person and a named actor, but not code fences or quotes", () => {
    const bad = review("wall", "Larry Wall", "a.ts:1").replace("a finding", "I would add a flag; Wall says always");
    expect(codes(bad)).toEqual(["IMPERSONATION"]);
    const fenced = review("wall", "Larry Wall", "a.ts:1").replace("a finding", "see `I think` and \"we ship it\" in the diff");
    expect(codes(fenced)).toEqual([]);
  });

  it("flags a quote that is not in the refs or the target, and one over 15 words", () => {
    const text = review("wall", "Larry Wall", "a.ts:1").replace("a finding", 'the line "do the easy thing first always" is stated');
    expect(codes(text, "unrelated text")).toEqual(["INVENTED_QUOTE"]);
    expect(codes(text, "he says do the easy thing first always here")).toEqual([]);
    expect(codes(text, "", "do the easy thing first always")).toEqual([]);
    const long = review("wall", "Larry Wall", "a.ts:1").replace("a finding", `"${Array(16).fill("word").join(" ")}"`);
    expect(codes(long, Array(16).fill("word").join(" "))).toEqual(["INVENTED_QUOTE"]);
  });

  it("flags a review block over 40 lines", () => {
    const long = `${review("wall", "Larry Wall", "a.ts:1")}${Array(45).fill("filler line").join("\n")}`;
    expect(codes(long)).toContain("LENGTH");
  });
});

describe("checkPanel", () => {
  it("flags two lenses that raise the same locations and a lens with no unique angle", () => {
    const text = `${review("martin", "Robert Martin", "a.ts:1", "b.ts:2")}${review("beck", "Kent Beck", "a.ts:1", "b.ts:2")}`;
    const found = checkPanel(splitBlocks(text)).map((f) => f.code);
    expect(found).toContain("PAIR_OVERLAP");
    expect(found.filter((c) => c === "UNIQUE_ANGLE")).toHaveLength(2);
  });

  it("passes lenses that look at different locations", () => {
    const text = `${review("martin", "Robert Martin", "a.ts:1")}${review("beck", "Kent Beck", "b.ts:9")}`;
    expect(checkPanel(splitBlocks(text))).toEqual([]);
  });

  it("does nothing for one lens", () => {
    expect(checkPanel(splitBlocks(review("martin", "Robert Martin", "a.ts:1")))).toEqual([]);
  });
});

describe("checkDiscussion", () => {
  const one = (text: string): string[] => checkDiscussion(firstBlock(text)).map((f) => f.code);

  it("flags a Counts line that disagrees with the labels printed", () => {
    expect(one(GOOD.replace("documented 1, qualified 0, extension 1", "documented 2, qualified 0, extension 0"))).toEqual(["COUNTS"]);
  });

  it("flags a missing Counts line, an unlabelled position, and a leading qualified one", () => {
    expect(one(GOOD.replace(/Counts:.*/, ""))).toEqual(["COUNTS"]);
    expect(one(GOOD.replace("1. documented -", "1. **Notation** -"))).toContain("POSITION_LABEL");
    expect(one(GOOD.replace("1. documented -", "1. qualified -").replace("2. extension", "2. extension"))).toContain("LEAD_QUALIFIED");
  });

  it("flags positions out of order, an extension with no adaptation line, and more than five positions", () => {
    const swapped = GOOD.replace("1. documented", "1. extension").replace("2. extension", "2. documented");
    expect(one(swapped)).toContain("ORDER");
    expect(one(GOOD.replace("   adaptation: syntax rule applied to a form config\n", ""))).toContain("ADAPTATION");
    const six = ["Lens: wall (Larry Wall) | mode: discussion | q", ...Array.from({ length: 6 }, (_, i) => `${String(i + 1)}. documented - p`), "Counts: positions 6, documented 6, qualified 0, extension 0"].join("\n");
    expect(one(six)).toContain("POSITION_CAP");
  });

  it("accepts the outside-evidence reply with zero positions", () => {
    const outside = ["Lens: wall (Larry Wall) | mode: discussion | q", "Outside this lens's evidence: memoization; owner: react-ts-review:react-state", "Counts: positions 0, documented 0, qualified 0, extension 0"].join("\n");
    expect(one(outside)).toEqual([]);
  });

  it("ignores review blocks", () => {
    expect(checkDiscussion(firstBlock(review("wall", "Larry Wall", "a.ts:1")))).toEqual([]);
  });
});

describe("checkQuotes", () => {
  it("ignores short quoted words", () => {
    const b = firstBlock(review("wall", "Larry Wall", "a.ts:1").replace("a finding", 'the "easy" path'));
    expect(checkQuotes(b, "", "")).toEqual([]);
  });
});

describe("traceText and main", () => {
  const trace = [JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: GOOD }] } }), "not json", JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "x" }] } })].join("\n");

  it("joins assistant text and tool results", () => {
    expect(traceText(trace)).toContain("Counts: positions 2");
  });

  it("exits 0 clean, 1 on a finding, 2 on bad usage", () => {
    const dir = mkdtempSync(join(tmpdir(), "lens-screen-"));
    const good = join(dir, "good.md");
    const bad = join(dir, "bad.md");
    const tr = join(dir, "trace.jsonl");
    writeFileSync(good, GOOD);
    writeFileSync(bad, GOOD.replace("documented 1", "documented 5"));
    writeFileSync(tr, trace);
    const run = (argv: string[]): { code: number; out: string[] } => {
      const out: string[] = [];
      return { code: main(argv, { out: (t) => out.push(t), err: (t) => out.push(t) }), out };
    };
    expect(run([good, "--refs", dir]).code).toBe(0);
    const r = run([bad, "--refs", dir]);
    expect(r.code).toBe(1);
    expect(r.out.join("\n")).toContain("COUNTS");
    expect(run([tr, "--trace", "--refs", dir]).code).toBe(0);
    expect(run([]).code).toBe(2);
    expect(run([join(dir, "missing.md")]).code).toBe(2);
    expect(run([good, "--target", join(dir, "nope")]).code).toBe(2);
  });
});
