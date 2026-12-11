import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// TLDR_EVALS_DIR lets the test be pointed at a copy of the evals tree.
const EVALS = process.env.TLDR_EVALS_DIR ?? join(import.meta.dirname, "..", "..", "evals");

const cases = readdirSync(EVALS, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(EVALS, d.name, "case.yaml")))
  .map((d) => ({ name: d.name, text: readFileSync(join(EVALS, d.name, "case.yaml"), "utf8") }))
  .filter((c) => /at_most_\d+_words/.test(c.text));

it("finds the word-limit cases", () => {
  expect(cases.length).toBeGreaterThan(0);
});

it.each(cases.map((c) => [c.name, c.text]))("%s: word limit matches its # facts count", (name, text) => {
  const facts = /^# facts: (\d+)\s*$/m.exec(text)?.[1];
  const named = Number(/name: at_most_(\d+)_words/.exec(text)?.[1]);
  const pattern = Number(/\{0,(\d+)\}\\S\*/.exec(text)?.[1]);
  expect(facts, `${name}: add a first-line "# facts: N" comment`).toBeDefined();
  const expected = Math.max(35 + 30 * Number(facts), 185);
  const want = String(expected);
  const msg = `${name}: declares ${facts ?? "no"} facts, expected limit ${want}, found ${String(named)} (pattern {0,${String(pattern)}}). Set at_most_${want}_words and {0,${String(expected - 1)}}.`;
  expect(named === expected && pattern === expected - 1, msg).toBe(true);
});
