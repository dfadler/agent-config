// Manual check against your real gateway; never run by CI or the test suite.
// It makes one small paid model call: the delegated agent reads a one-line file
// in a throwaway folder and must answer with the word in it.
//
//   node plugins/gateway-delegate/scripts/ts/gateway-check.ts [model]
//
// Prints PASS or FAIL and the line naming the model that ran. Prints no secret.
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { processDelegate, type Delegate } from "./server.ts";

/** Run the check with `delegate`; returns the lines to print and whether it passed. */
export const check = async (
  delegate: Delegate,
  model?: string,
): Promise<{ readonly ok: boolean; readonly lines: readonly string[] }> => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "gateway-check-")));
  const word = `zebra${String(Math.floor(Math.random() * 1e6))}`;
  try {
    writeFileSync(join(dir, "note.txt"), `The word is ${word}.\n`);
    const result = await delegate({
      prompt: "Read note.txt in the current folder and reply with only the word it names.",
      cwd: dir,
      ...(model !== undefined ? { model } : {}),
    });
    const [answer, ran] = result.content.map((c) => c.text);
    const ok = result.isError !== true && answer?.includes(word) === true;
    return {
      ok,
      lines: ok
        ? ["PASS: a delegated read came back through the gateway", ran ?? ""]
        : [`FAIL: ${(answer ?? "no answer").slice(0, 500)}`],
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

if (import.meta.main) {
  const { ok, lines } = await check(processDelegate(), process.argv[2]);
  process.stdout.write(`${lines.join("\n")}\n`);
  process.exitCode = ok ? 0 : 1;
}
