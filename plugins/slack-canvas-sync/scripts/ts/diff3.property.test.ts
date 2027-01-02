import fc from "fast-check";
import { expect, it } from "vitest";
import { diff3, diff3Scalar, type ChunkKind } from "./diff3.ts";

// A tiny alphabet, so the three sides share sections often.
const side = fc.array(fc.constantFrom("a", "b", "c", "d"), { maxLength: 12 });
const mirror: Record<ChunkKind, ChunkKind> = {
  same: "same",
  push: "pull",
  pull: "push",
  converged: "converged",
  conflict: "conflict",
};

it("partitions all three inputs, and each kind matches its contents", () => {
  fc.assert(
    fc.property(side, side, side, (base, local, remote) => {
      const chunks = diff3(base, local, remote);
      for (const [key, items] of [["base", base], ["local", local], ["remote", remote]] as const) {
        let at = 0;
        for (const chunk of chunks) {
          expect(chunk[key].start).toBe(at);
          at = chunk[key].end;
        }
        expect(at).toBe(items.length);
      }
      for (const c of chunks) {
        const b = base.slice(c.base.start, c.base.end).join();
        const l = local.slice(c.local.start, c.local.end).join();
        const r = remote.slice(c.remote.start, c.remote.end).join();
        expect(c.kind).toBe(diff3Scalar(b, l, r));
      }
    }),
  );
});

it("swapping local and remote mirrors every chunk", () => {
  fc.assert(
    fc.property(side, side, side, (base, local, remote) => {
      expect(diff3(base, remote, local)).toEqual(
        diff3(base, local, remote).map((c) => ({
          kind: mirror[c.kind],
          base: c.base,
          local: c.remote,
          remote: c.local,
        })),
      );
    }),
  );
});
