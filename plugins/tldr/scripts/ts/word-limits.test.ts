import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Every case without a user-named length shares one limit: the skill's 230-word maximum (a
// 30-word lead plus five 40-word points) plus room for bullet markers and the one-sentence note.
const LIMIT = 250;

// TLDR_EVALS_DIR lets the test be pointed at a copy of the evals tree.
const EVALS = process.env.TLDR_EVALS_DIR ?? join(import.meta.dirname, "..", "..", "evals");

const cases = readdirSync(EVALS, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(EVALS, d.name, "case.yaml")))
  .map((d) => ({ name: d.name, text: readFileSync(join(EVALS, d.name, "case.yaml"), "utf8") }))
  .filter((c) => /at_most_\d+_words/.test(c.text));

it("finds the word-limit cases", () => {
  expect(cases.length).toBeGreaterThan(0);
});

it.each(cases.map((c) => [c.name, c.text]))("%s: word limit is the shared limit", (name, text) => {
  const named = Number(/name: at_most_(\d+)_words/.exec(text)?.[1]);
  const pattern = Number(/\{0,(\d+)\}\\S\*/.exec(text)?.[1]);
  const want = String(LIMIT);
  const msg = `${name}: found ${String(named)} (pattern {0,${String(pattern)}}). Set at_most_${want}_words and {0,${String(LIMIT - 1)}}.`;
  expect(named === LIMIT && pattern === LIMIT - 1, msg).toBe(true);
});
