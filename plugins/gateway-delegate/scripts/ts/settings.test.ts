import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadGateway } from "./settings.ts";

const KEY = "test-key-not-real";
let home: string;
let file: string;

const settings = (env: unknown, path = file): void => {
  writeFileSync(path, JSON.stringify({ env }));
};

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "delegate-settings-"));
  mkdirSync(join(home, ".claude"));
  file = join(home, ".claude", "settings.json");
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("loadGateway", () => {
  it("reads address and key from ~/.claude/settings.json, dropping trailing slashes", () => {
    settings({ ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: "https://gateway.example.com//" });
    expect(loadGateway({}, home)).toEqual({
      url: "https://gateway.example.com",
      key: KEY,
      keyFile: file,
    });
  });

  it("prefers GATEWAY_URL for the address and GATEWAY_KEY_FILE for the file", () => {
    const other = join(home, "other.json");
    settings({ ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: "https://ignored.example.com" }, other);
    expect(
      loadGateway({ GATEWAY_URL: "https://gateway.example.com/", GATEWAY_KEY_FILE: other }, home),
    ).toEqual({ url: "https://gateway.example.com", key: KEY, keyFile: other });
  });

  it("treats an empty GATEWAY_URL as unset", () => {
    settings({ ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: "https://gateway.example.com" });
    expect(loadGateway({ GATEWAY_URL: "" }, home)).toMatchObject({
      url: "https://gateway.example.com",
    });
  });

  it.each(["http://gateway.example.com", "http://192.0.2.1:8317", "ftp://gateway.example.com", "nonsense"])(
    "refuses %s, which would not protect the key",
    (url) => {
      settings({ ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: url });
      expect(loadGateway({}, home)).toMatchObject({ problem: /must use https/ });
    },
  );

  it.each(["http://localhost:8317", "http://127.0.0.1:8317", "http://[::1]:8317"])(
    "accepts %s on this machine",
    (url) => {
      settings({ ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: url });
      expect(loadGateway({}, home)).toMatchObject({ url });
    },
  );

  it("refuses a relative GATEWAY_KEY_FILE", () => {
    expect(loadGateway({ GATEWAY_KEY_FILE: "settings.json" }, home)).toEqual({
      problem: "GATEWAY_KEY_FILE must be an absolute path",
    });
  });

  it.each<[string, unknown]>([
    ["no address", { ANTHROPIC_AUTH_TOKEN: KEY }],
    ["an empty address", { ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: "" }],
    ["an address of slashes", { ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: "//" }],
    ["a non-string address", { ANTHROPIC_AUTH_TOKEN: KEY, ANTHROPIC_BASE_URL: 7 }],
  ])("fails closed on %s, without the key in the message", (_what, env) => {
    settings(env);
    const got = loadGateway({}, home);
    expect(got).toEqual({
      problem: `no gateway address: set GATEWAY_URL, or env.ANTHROPIC_BASE_URL in ${file}`,
    });
    expect(JSON.stringify(got)).not.toContain(KEY);
  });

  it.each<[string, unknown]>([
    ["no key", { ANTHROPIC_BASE_URL: "https://gateway.example.com" }],
    ["an empty key", { ANTHROPIC_BASE_URL: "https://gateway.example.com", ANTHROPIC_AUTH_TOKEN: "" }],
  ])("fails closed on %s", (_what, env) => {
    settings(env);
    expect(loadGateway({}, home)).toEqual({
      problem: `no gateway key: set env.ANTHROPIC_AUTH_TOKEN in ${file}`,
    });
  });

  it("fails closed when the file is missing, is not JSON or has no env block", () => {
    const env = { GATEWAY_URL: "https://gateway.example.com" };
    expect(loadGateway(env, home)).toMatchObject({ problem: /no gateway key/ });
    writeFileSync(file, `not json ${KEY}`);
    const got = loadGateway(env, home);
    expect(got).toMatchObject({ problem: /no gateway key/ });
    expect(JSON.stringify(got)).not.toContain(KEY);
    writeFileSync(file, "[]");
    expect(loadGateway(env, home)).toMatchObject({ problem: /no gateway key/ });
  });
});
