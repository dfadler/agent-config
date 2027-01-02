import fc from "fast-check";
import { expect, it } from "vitest";
import { findLeaks, redact } from "./redact.ts";

// Every value is generated and fake. Prefixes are split so the repo's secret scan
// does not read this file as holding one.
const chars = (alphabet: string, minLength: number, maxLength = minLength + 12): fc.Arbitrary<string> =>
  fc.string({ unit: fc.constantFrom(...Array.from(alphabet)), minLength, maxLength });
const ALNUM = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const name = chars(LOWER, 5, 10).map((n) => `q${n}`);
const dirs = fc.array(name, { minLength: 1, maxLength: 3 });

/** `[text to embed, the part that must not survive]`. */
const leak: fc.Arbitrary<readonly [string, string]> = fc.oneof(
  chars(ALNUM, 24).map((s) => ["gh" + "p_" + s, s] as const),
  chars(ALNUM, 20).map((s) => ["s" + "k-" + s, s] as const),
  chars(UPPER, 16, 16).map((s) => ["AK" + "IA" + s, s] as const),
  chars(ALNUM, 12).map((s) => ["Bearer " + s, s] as const),
  chars(ALNUM, 8).map((s) => ["api_" + "key=" + s, s] as const),
  chars(ALNUM, 8).map((s) => ["pass" + "word: " + s, s] as const),
  fc.tuple(name, name).map(([u, h]) => [`${u}@${h}.com`, u] as const),
  fc.tuple(name, dirs).map(([u, d]) => [["", "Users", u, ...d].join("/"), u] as const),
  fc.tuple(name, dirs).map(([u, d]) => [["C:", "Users", u, ...d].join("\\"), u] as const),
  dirs.map((d) => [["~", ...d].join("/"), d.join("/")] as const),
);
const filler = fc.constantFrom("the", "run", "then", "see", "ok.", "(done)", "file:");
const gap = fc.constantFrom(" ", "\n", "\n\n", "\t");
const joined = (piece: fc.Arbitrary<string>): fc.Arbitrary<string> =>
  fc.array(fc.tuple(piece, gap), { maxLength: 6 }).map((p) => p.map((x) => x.join("")).join(""));

it("never lets a generated secret or path survive", () => {
  fc.assert(
    fc.property(joined(filler), leak, gap, joined(filler), (head, [text, secret], g, tail) => {
      expect(redact(`${head}${text}${g}${tail}`)).not.toContain(secret);
    }),
    { numRuns: 500 },
  );
});

it("leaves nothing findLeaks reports", () => {
  const piece = fc.oneof(filler, leak.map(([text]) => text));
  fc.assert(
    fc.property(joined(piece), (s) => {
      expect(findLeaks(redact(s))).toEqual([]);
    }),
    { numRuns: 500 },
  );
});
