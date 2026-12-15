import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { API_URL, API_VERSION, collectTargets, DEFAULT_MODEL, frontmatter, main } from "./token-budget.ts";

/** A repo layout with one file per group. */
const repo = (): string => {
  const root = mkdtempSync(join(tmpdir(), "token-budget-"));
  const files: Record<string, string> = {
    "claude/CLAUDE.md": "global\n",
    "claude/conventions/a.md": "convention a\n",
    "claude/conventions/DEFAULT_ENABLED": "not markdown\n",
    "plugins/p/skills/s/SKILL.md": "---\nname: s\ndescription: d\n---\nbody that is not loaded\n",
    "plugins/p/SKILL.md": "---\nname: top\n---\nbody\n",
  };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
};

/** A fetch that counts 10 tokens per request and records what it was sent. */
const fakeFetch = (status = 200) => {
  const calls: { url: string; key: string | null; version: string | null; body: string }[] = [];
  const fn: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: typeof input === "string" ? input : "",
      key: headers.get("x-api-key"),
      version: headers.get("anthropic-version"),
      body: typeof init?.body === "string" ? init.body : "",
    });
    return Promise.resolve(new Response(JSON.stringify({ input_tokens: 10 }), { status }));
  };
  return { fn, calls };
};

describe("frontmatter", () => {
  it("keeps only the leading --- block", () => {
    expect(frontmatter("---\nname: x\n---\nbody\n")).toBe("---\nname: x\n---\n");
    expect(frontmatter("no block\n")).toBe("");
  });
});

describe("collectTargets", () => {
  it("collects CLAUDE.md, conventions and skill frontmatter only", () => {
    const targets = collectTargets(repo());
    expect(targets.map((t) => t.file)).toEqual([
      "claude/CLAUDE.md",
      "claude/conventions/a.md",
      "plugins/p/SKILL.md",
      "plugins/p/skills/s/SKILL.md",
    ]);
    expect(targets.find((t) => t.file.endsWith("s/SKILL.md"))?.text).not.toContain("not loaded");
  });
});

describe("main", () => {
  it("skips with exit 0 when there is no key", async () => {
    const { fn, calls } = fakeFetch();
    const r = await main([], {}, fn, repo());
    expect(r.code).toBe(0);
    expect(r.out).toContain("ANTHROPIC_API_KEY is not set");
    expect(calls).toHaveLength(0);
  });

  it("sends the documented request and totals per group", async () => {
    const { fn, calls } = fakeFetch();
    const r = await main([], { ANTHROPIC_API_KEY: "test-key" }, fn, repo());
    expect(r.code).toBe(0);
    expect(calls).toHaveLength(4);
    expect(calls[0]).toMatchObject({ url: API_URL, key: "test-key", version: API_VERSION });
    expect(calls[0]?.body).toContain(`"model":"${DEFAULT_MODEL}"`);
    expect(r.out).toContain("     40  all always-loaded text");
    expect(r.out).toContain("conventions total");
    expect(r.out).toContain("all always-loaded text");
    expect(r.out).not.toContain("test-key");
  });

  it("warns, never fails, over --max-total", async () => {
    const r = await main(["--max-total", "1", "--model", "m"], { ANTHROPIC_API_KEY: "k" }, fakeFetch().fn, repo());
    expect(r.code).toBe(0);
    expect(r.out).toContain("::warning::");
    const ok = await main(["--max-total", "100000"], { ANTHROPIC_API_KEY: "k" }, fakeFetch().fn, repo());
    expect(ok.out).not.toContain("::warning::");
  });

  it("fails with the HTTP status and without the key on an API error", async () => {
    const r = await main([], { ANTHROPIC_API_KEY: "secret-key" }, fakeFetch(401).fn, repo());
    expect(r.code).toBe(1);
    expect(r.out).toContain("HTTP 401");
    expect(r.out).not.toContain("secret-key");
  });

  it("rejects a bad --max-total and unknown flags", async () => {
    expect((await main(["--max-total", "-5"], {}, fakeFetch().fn, repo())).code).toBe(2);
    expect((await main(["--nope"], {}, fakeFetch().fn, repo())).code).toBe(2);
  });
});
