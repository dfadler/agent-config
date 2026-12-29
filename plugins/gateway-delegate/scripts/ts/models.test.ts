import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createModelList, pickModel } from "./models.ts";

const IDS = ["claude-sonnet-5-6", "claude-sonnet-10-0", "claude-sonnet-9-9", "claude-haiku-5-5"];
const KEY = "test-key-not-real";

describe("pickModel", () => {
  it.each<[string, string | undefined, string]>([
    ["an exact id is used as given", "claude-sonnet-5-6", "claude-sonnet-5-6"],
    ["an exact id keeps its [..] suffix", "claude-sonnet-5-6[1m]", "claude-sonnet-5-6[1m]"],
    ["a family name gets the newest of that family", "sonnet", "claude-sonnet-10-0"],
    ["a family name in another case", "Haiku", "claude-haiku-5-5"],
    ["a stale version gets the newest of its family", "claude-sonnet-5-5", "claude-sonnet-10-0"],
    ["a stale id of another family", "claude-haiku-4-0", "claude-haiku-5-5"],
    ["no model means the newest Sonnet, by number not by text", undefined, "claude-sonnet-10-0"],
  ])("%s", (_what, named, expected) => {
    expect(pickModel(IDS, named)).toEqual({ model: expected });
  });

  it("compares versions number by number, whatever the listing order", () => {
    expect(pickModel(["claude-opus-9-9", "claude-opus-10-0", "claude-opus-5-6"], "opus")).toEqual({
      model: "claude-opus-10-0",
    });
    expect(pickModel(["claude-opus-5", "claude-opus-5-1", "claude-opus-4-9"], "opus")).toEqual({
      model: "claude-opus-5-1",
    });
  });

  it("reads a date suffix as a date, not as a minor version", () => {
    const ids = [
      "claude-sonnet-4-20250514",
      "claude-sonnet-4-5-20250929",
      "claude-sonnet-4-5-20250101",
    ];
    expect(pickModel(ids, undefined)).toEqual({ model: "claude-sonnet-4-5-20250929" });
    expect(pickModel([...ids, "claude-sonnet-4-5"], "sonnet")).toEqual({
      model: "claude-sonnet-4-5",
    });
  });

  it("reads the family from a version-first id", () => {
    const ids = ["claude-3-7-sonnet-20250219", "claude-3-5-sonnet-20241022"];
    expect(pickModel(ids, undefined)).toEqual({ model: "claude-3-7-sonnet-20250219" });
  });

  it("does not take a family whose name is only part of the one asked for", () => {
    expect(pickModel(["claude-sonnet-5-6", "claude-son-99"], "sonnet")).toEqual({
      model: "claude-sonnet-5-6",
    });
  });

  it("refuses a name matching no family, with the list", () => {
    expect(pickModel(IDS, "gpt-9")).toEqual({
      problem: `the gateway has no model like "gpt-9". The gateway has: ${IDS.join(", ")}`,
    });
  });

  it("says so when there is no Sonnet to default to", () => {
    expect(pickModel(["claude-haiku-5-5"], undefined)).toEqual({
      problem:
        "no Sonnet model on the gateway to use as the default; pass `model`. " +
        "The gateway has: claude-haiku-5-5",
    });
  });

  it("with no list, passes a named model through and has no default", () => {
    expect(pickModel(undefined, "anything-at-all")).toEqual({ model: "anything-at-all" });
    expect(pickModel(undefined, undefined)).toMatchObject({
      problem: /could not get the model list/,
    });
  });
});

describe("createModelList", () => {
  /** A fake gateway that serves `pages` in turn, recording the paths asked for. */
  const paged = async (pages: readonly (readonly [number, unknown])[]) => {
    const paths: (string | undefined)[] = [];
    const s = createServer((req, res) => {
      const [status, body] = pages[paths.push(req.url) - 1] ?? [500, {}];
      res.statusCode = status;
      res.end(JSON.stringify(body));
    });
    server = s;
    await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
    const address = s.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    return { paths, gw: { url: `http://127.0.0.1:${String(address.port)}`, key: KEY, keyFile: "/x" } };
  };
  const first = [200, { data: [{ id: "a-1" }], has_more: true, last_id: "a-1" }] as const;

  it("follows the cursor to every page of the list", async () => {
    const { gw, paths } = await paged([first, [200, { data: [{ id: "b-2" }], has_more: false }]]);
    expect(await createModelList()(gw)).toEqual(["a-1", "b-2"]);
    expect(paths).toEqual(["/v1/models", "/v1/models?after_id=a-1"]);
  });

  it("returns no list, not part of one, when a later page fails", async () => {
    const { gw } = await paged([first, [500, {}]]);
    expect(await createModelList()(gw)).toBeUndefined();
  });

  it("does not serve one key the list fetched with another", async () => {
    const gw = await gateway(200, listing);
    const list = createModelList();
    await list(gw);
    await list({ ...gw, key: "other-key-not-real" });
    expect(seen.auth).toEqual([`Bearer ${KEY}`, "Bearer other-key-not-real"]);
  });

  let server: Server | undefined;
  const seen: { auth: (string | undefined)[]; paths: (string | undefined)[] } = {
    auth: [],
    paths: [],
  };

  /** A fake gateway on 127.0.0.1 answering every request with `status` and `body`. */
  const gateway = async (status: number, body: string) => {
    seen.auth = [];
    seen.paths = [];
    const s = createServer((req, res) => {
      seen.auth.push(req.headers.authorization);
      seen.paths.push(req.url);
      res.statusCode = status;
      res.end(body);
    });
    server = s;
    await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
    const address = s.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    return { url: `http://127.0.0.1:${String(address.port)}`, key: KEY, keyFile: "/unused" };
  };
  const listing = JSON.stringify({ data: [...IDS.map((id) => ({ id })), { id: "" }, {}, 7] });

  afterEach(async () => {
    const s = server;
    server = undefined;
    if (s !== undefined) await new Promise((resolve) => s.close(resolve));
  });

  it("asks /v1/models with the key as a Bearer token and returns the ids", async () => {
    const gw = await gateway(200, listing);
    expect(await createModelList()(gw)).toEqual(IDS);
    expect(seen.auth).toEqual([`Bearer ${KEY}`]);
    expect(seen.paths).toEqual(["/v1/models"]);
  });

  it("caches the list for five minutes, then asks again", async () => {
    const gw = await gateway(200, listing);
    let clock = 1000;
    const list = createModelList(() => clock);
    await list(gw);
    clock += 299_999;
    await list(gw);
    expect(seen.paths).toHaveLength(1);
    clock += 1;
    expect(await list(gw)).toEqual(IDS);
    expect(seen.paths).toHaveLength(2);
  });

  it.each<[string, number, string]>([
    ["an error status", 500, listing],
    ["a body that is not JSON", 200, "<html>"],
    ["a body with no data list", 200, '{"models":[]}'],
  ])("has no list on %s, and does not cache that", async (_what, status, body) => {
    const gw = await gateway(status, body);
    const list = createModelList();
    expect(await list(gw)).toBeUndefined();
    await list(gw);
    expect(seen.paths).toHaveLength(2);
  });

  it("has no list when the gateway cannot be reached", async () => {
    const gw = await gateway(200, listing);
    const s = server;
    server = undefined;
    if (s !== undefined) await new Promise((resolve) => s.close(resolve));
    expect(await createModelList()(gw)).toBeUndefined();
  });
});
