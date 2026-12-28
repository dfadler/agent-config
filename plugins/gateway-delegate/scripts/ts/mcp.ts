// The MCP stdio loop both servers share: newline-delimited JSON-RPC, tools only.
// No dependencies, so the plugin installs on its own.
import { createInterface } from "node:readline";

export type Json = Readonly<Record<string, unknown>>;

export const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export interface Tool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Json;
}

export interface ToolResult {
  readonly content: readonly { readonly type: "text"; readonly text: string }[];
  readonly isError?: true;
}

export interface Server {
  readonly name: string;
  readonly tools: readonly Tool[];
  /** A tool result, or a string for a protocol-level "invalid params" error. */
  readonly call: (name: string, args: Json) => Promise<ToolResult | string> | ToolResult | string;
}

export const text = (...parts: readonly string[]): ToolResult => ({
  content: parts.map((t) => ({ type: "text", text: t })),
});

export const failure = (message: string): ToolResult => ({ ...text(message), isError: true });

/** The reply line for one request line; undefined for a notification or junk. */
export const handle = async (line: string, server: Server): Promise<string | undefined> => {
  let req: unknown;
  try {
    req = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(req) || req["id"] === undefined) return undefined;
  const { id, method } = req;
  const params = isRecord(req["params"]) ? req["params"] : {};
  const reply = (body: Json): string => JSON.stringify({ jsonrpc: "2.0", id, ...body });
  const invalid = (message: string): string => reply({ error: { code: -32602, message } });
  if (method === "initialize") {
    const asked = params["protocolVersion"];
    return reply({
      result: {
        protocolVersion: typeof asked === "string" ? asked : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: server.name, version: "0.1.0" },
      },
    });
  }
  if (method === "ping") return reply({ result: {} });
  if (method === "tools/list") return reply({ result: { tools: server.tools } });
  if (method === "tools/call") {
    const name = params["name"];
    if (typeof name !== "string" || !server.tools.some((t) => t.name === name)) {
      return invalid(`unknown tool ${String(name)}`);
    }
    const args = isRecord(params["arguments"]) ? params["arguments"] : {};
    const result = await server.call(name, args);
    return typeof result === "string" ? invalid(result) : reply({ result });
  }
  return reply({ error: { code: -32601, message: `unknown method ${String(method)}` } });
};

/** Answer requests from `input` on `output` until `input` ends. */
export const serve = (
  server: Server,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): void => {
  createInterface({ input }).on("line", (line) => {
    void handle(line, server).then((out) => {
      if (out !== undefined) output.write(`${out}\n`);
    });
  });
};
