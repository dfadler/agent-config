import fc from "fast-check";
import { expect, it } from "vitest";
import { isGitCommit } from "./commit-branch-guard-hook.ts";

const word = fc.stringMatching(/^[a-z][a-z0-9./=-]{0,8}$/);
const before = fc.constantFrom("", "  ", "true && ", "true; ", "false || ", "echo x | ", "( ");
const rtk = fc.constantFrom("", "rtk ");
const options = fc
  .array(fc.tuple(fc.constantFrom("-C", "-c"), word), { maxLength: 3 })
  .map((pairs) => pairs.map(([flag, value]) => ` ${flag} ${value}`).join(""));
const args = fc.array(word, { maxLength: 4 }).map((w) => w.map((x) => ` ${x}`).join(""));

const command = (sub: fc.Arbitrary<string>): fc.Arbitrary<string> =>
  fc.tuple(before, rtk, options, sub, args).map(([b, r, o, s, a]) => `${b}${r}git${o} ${s}${a}`);

it("sees git commit in every supported form", () => {
  fc.assert(
    fc.property(command(fc.constant("commit")), (c) => {
      expect(isGitCommit(c)).toBe(true);
    }),
  );
});

it("ignores other git subcommands, including commit-prefixed ones", () => {
  const other = fc.constantFrom("status", "log", "push", "commit-tree", "commit-graph", "commits");
  fc.assert(
    fc.property(command(other), (c) => {
      expect(isGitCommit(c)).toBe(false);
    }),
  );
});
