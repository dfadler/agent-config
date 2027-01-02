import fc from "fast-check";
import { expect, it } from "vitest";
import { checkCommand, type Run } from "./protected-remote-hook.ts";

// `origin` belongs to "me"; every other remote name resolves to `owner`.
const runFor =
  (owner: string): Run =>
  (cmd, args) => {
    if (cmd !== "git") return { status: 0, stdout: owner };
    if (args.includes("@{push}")) return { status: 1, stdout: "" };
    const who = args.at(-1) === "origin" ? "me" : owner;
    return { status: 0, stdout: `git@github.com:${who}/repo.git` };
  };

const owner = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{2,12}$/).filter((o) => o.toLowerCase() !== "me");
const before = fc.constantFrom("", "true && ", "false || ", "true; ", "echo x | ");
const gh = fc.constantFrom("gh pr create", "gh issue create", "gh issue comment 1");
const flag = fc.constantFrom("-R ", "--repo ", "--repo=");
const publish = (target: string): fc.Arbitrary<string> =>
  fc
    .tuple(
      before,
      fc.oneof(
        fc.tuple(gh, flag).map(([g, f]) => `${g} ${f}${target}/repo`),
        fc.constantFrom(
          `git push https://github.com/${target}/repo.git main`,
          `git push git@github.com:${target}/repo.git`,
          `git push --repo=https://github.com/${target}/repo.git`,
        ),
      ),
    )
    .map(([b, c]) => `${b}${c}`);

const foreign = owner.chain((o) => fc.tuple(fc.constant(o), publish(o)));

it("asks, naming the owner, when publishing to a foreign repo", () => {
  fc.assert(
    fc.property(foreign, ([o, command]) => {
      expect(checkCommand(command, runFor(o), {})).toContain(`'${o}'`);
    }),
  );
});

it("stays silent for an allowlisted owner, in any case, or with the override", () => {
  fc.assert(
    fc.property(foreign, ([o, command]) => {
      const run = runFor(o);
      expect(checkCommand(command, run, { GH_PROTECTED_REMOTE_ALLOW: ` ${o.toUpperCase()} ` })).toBeUndefined();
      expect(checkCommand(command, run, { GH_PROTECTED_REMOTE_OVERRIDE: "1" })).toBeUndefined();
    }),
  );
});

it("stays silent for commands that do not publish", () => {
  const harmless = fc.constantFrom("git status", "git fetch upstream", "gh pr view 1", "gh issue list", "ls");
  fc.assert(
    fc.property(fc.array(harmless, { minLength: 1, maxLength: 4 }), owner, (parts, o) => {
      expect(checkCommand(parts.join(" && "), runFor(o), {})).toBeUndefined();
    }),
  );
});
