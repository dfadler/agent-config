import { PassThrough } from "node:stream";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { failure, handle, isRecord, serve, text, type Server } from "./mcp.ts";

const server: Server = {
  name: "demo",
  tools: [{ name: "echo", description: "Echo.", inputSchema: { type: "object" } }],
  call: (_name, args) => (args["bad"] === true ? "bad arguments" : text(JSON.stringify(args))),
};

const ask = async (req: unknown): Promise<unknown> => {
  const reply = await handle(JSON.stringify(req), server);
  return reply === undefined ? undefined : JSON.parse(reply);
};

describe("handle", () => {
  it("answers initialize with the asked protocol version and the server name", async () => {
    expect(
      await ask({ id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } }),
    ).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "demo", version: "0.1.0" },
      },
    });
  });

  it("falls back to a protocol version when none is asked for", async () => {
    expect(await ask({ id: 1, method: "initialize" })).toMatchObject({
      result: { protocolVersion: "2025-06-18" },
    });
  });

  it("answers ping and tools/list", async () => {
    expect(await ask({ id: "a", method: "ping" })).toEqual({ jsonrpc: "2.0", id: "a", result: {} });
    expect(await ask({ id: 2, method: "tools/list" })).toEqual({
      jsonrpc: "2.0",
      id: 2,
      result: { tools: server.tools },
    });
  });

  it("calls a tool with its arguments, defaulting to none", async () => {
    expect(
      await ask({ id: 3, method: "tools/call", params: { name: "echo", arguments: { a: 1 } } }),
    ).toEqual({ jsonrpc: "2.0", id: 3, result: { content: [{ type: "text", text: '{"a":1}' }] } });
    expect(await ask({ id: 3, method: "tools/call", params: { name: "echo" } })).toMatchObject({
      result: { content: [{ text: "{}" }] },
    });
  });

  it("rejects an unknown tool, a missing tool name and arguments the tool refuses", async () => {
    expect(await ask({ id: 4, method: "tools/call", params: { name: "nope" } })).toEqual({
      jsonrpc: "2.0",
      id: 4,
      error: { code: -32602, message: "unknown tool nope" },
    });
    expect(await ask({ id: 4, method: "tools/call" })).toMatchObject({ error: { code: -32602 } });
    expect(
      await ask({ id: 4, method: "tools/call", params: { name: "echo", arguments: { bad: true } } }),
    ).toMatchObject({ error: { code: -32602, message: "bad arguments" } });
  });

  it("rejects an unknown method", async () => {
    expect(await ask({ id: 5, method: "resources/list" })).toEqual({
      jsonrpc: "2.0",
      id: 5,
      error: { code: -32601, message: "unknown method resources/list" },
    });
  });

  it("rejects a tool name or method that is not a string, without converting it", async () => {
    const odd = { toString: 1 };
    expect(await ask({ id: 5, method: "tools/call", params: { name: odd } })).toEqual({
      jsonrpc: "2.0",
      id: 5,
      error: { code: -32602, message: 'unknown tool {"toString":1}' },
    });
    expect(await ask({ id: 6, method: odd })).toEqual({
      jsonrpc: "2.0",
      id: 6,
      error: { code: -32601, message: 'unknown method {"toString":1}' },
    });
    expect(await ask({ id: 7, method: "tools/call", params: {} })).toEqual({
      jsonrpc: "2.0",
      id: 7,
      error: { code: -32602, message: "unknown tool undefined" },
    });
  });

  it("answers an internal error when handling a request throws", async () => {
    const broken: Server = {
      ...server,
      get tools(): Server["tools"] {
        throw new Error("boom");
      },
    };
    const reply = await handle(JSON.stringify({ id: 8, method: "tools/list" }), broken);
    expect(JSON.parse(reply ?? "null")).toEqual({
      jsonrpc: "2.0",
      id: 8,
      error: { code: -32603, message: "internal error" },
    });
  });

  it("says nothing to a notification, a non-object or a line that is not JSON", async () => {
    expect(await ask({ method: "notifications/initialized" })).toBeUndefined();
    expect(await ask([1])).toBeUndefined();
    expect(await handle("not json", server)).toBeUndefined();
  });
});

describe("serve", () => {
  it("answers each request line on the output, one line per reply", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    serve(server, input, output);
    const lines = createInterface({ input: output })[Symbol.asyncIterator]();
    input.write('{"method":"notifications/initialized"}\n{"id":1,"method":"ping"}\n');
    expect((await lines.next()).value).toBe('{"jsonrpc":"2.0","id":1,"result":{}}');
    input.end();
  });
});

describe("results", () => {
  it("builds text and failure results", () => {
    expect(text("a", "b").content.map((c) => c.text)).toEqual(["a", "b"]);
    expect(failure("no")).toEqual({ content: [{ type: "text", text: "no" }], isError: true });
  });

  it("isRecord accepts plain objects only", () => {
    expect([{}, [], null, "x"].map(isRecord)).toEqual([true, false, false, false]);
  });
});
