import fc from "fast-check";
import { expect, it } from "vitest";
import { parseYaml, type YNode } from "./yaml.ts";

type Value = string | number | boolean | null | Value[] | { [key: string]: Value };

// \b and \f are left out: JSON.stringify writes them as escapes outside the subset.
const text = fc.string({ unit: "binary", maxLength: 12 }).filter((s) => !/[\b\f]/.test(s));
const { value } = fc.letrec<{ value: Value }>((tie) => ({
  value: fc.oneof(
    { depthSize: "small" },
    fc.constant(null),
    fc.boolean(),
    fc.integer(),
    text,
    fc.array(tie("value"), { maxLength: 4 }),
    fc.dictionary(text, tie("value"), { maxKeys: 4, noNullPrototype: true }),
  ),
}));

const isEmptyOrScalar = (v: Value): boolean =>
  typeof v !== "object" || v === null || Object.keys(v).length === 0;

/** Block-style YAML; scalars and empty collections are written as JSON. */
const emit = (v: Value, pad = ""): string => {
  if (isEmptyOrScalar(v) || typeof v !== "object" || v === null) return `${pad}${JSON.stringify(v)}`;
  const entries: [string, Value][] = Array.isArray(v)
    ? v.map((x) => ["-", x])
    : Object.entries(v).map(([k, x]) => [`${JSON.stringify(k)}:`, x]);
  return entries
    .map(([head, x]) =>
      isEmptyOrScalar(x) ? `${pad}${head} ${JSON.stringify(x)}` : `${pad}${head}\n${emit(x, `${pad}  `)}`,
    )
    .join("\n");
};

const plain = (node: YNode): Value => {
  if (node.kind === "scalar") return node.value;
  if (node.kind === "seq") return node.items.map(plain);
  return Object.fromEntries(node.entries.map((e) => [e.key, plain(e.value)]));
};

it("round-trips the supported subset", () => {
  fc.assert(
    fc.property(value, (v) => {
      const result = parseYaml(emit(v));
      expect(result.ok).toBe(true);
      if (result.ok && result.value !== undefined) expect(plain(result.value)).toStrictEqual(v);
      else expect.unreachable();
    }),
    { numRuns: 500 },
  );
});

it("never throws, whatever the input", () => {
  const token = fc.constantFrom(
    "a", "1", " ", "  ", "\n", "\t", "\r", ":", ": ", "-", "- ", "[", "]", "{", "}", ",",
    '"', "'", "\\", "\\u", "#", "|", ">", "+", "&", "*", "!", "%", "@", "`", "---",
  );
  const input = fc.oneof(
    fc.string({ unit: "binary" }),
    fc.array(token, { maxLength: 60 }).map((t) => t.join("")),
  );
  fc.assert(
    fc.property(input, (s) => {
      expect(typeof parseYaml(s).ok).toBe("boolean");
    }),
    { numRuns: 2000 },
  );
});
