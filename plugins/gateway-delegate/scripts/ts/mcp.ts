// The MCP stdio loop both servers share: newline-delimited JSON-RPC, tools only.
// No dependencies, so the plugin installs on its own.
import { createInterface } from "node:readline";

export type Json = Readonly<Record<string, unknown>>;

export const isRecord = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** What `f` returns, or undefined when it throws. */
export const attempt = <T>(f: () => T): T | undefined => {
  try {
    return f();
  } catch {
    return undefined;
  }
};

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
  readonly call: (
    name: string,
    args: Json,
    /** Aborts when the client cancels the request. */
    signal?: AbortSignal,
  ) => Promise<ToolResult | string> | ToolResult | string;
}

export const text = (...parts: readonly string[]): ToolResult => ({
  content: parts.map((t) => ({ type: "text", text: t })),
});

export const failure = (message: string): ToolResult => ({ ...text(message), isError: true });

/** Requests being answered, by id, so a cancel notification can reach them. */
export type Running = Map<unknown, AbortController>;

const SHUTDOWN = "shutdown";

/** The reply line for one request line; undefined for a notification, a cancelled request or junk. */
export const handle = async (
  line: string,
  server: Server,
  running: Running = new Map(),
): Promise<string | undefined> => {
  const req = attempt((): unknown => JSON.parse(line));
  if (!isRecord(req)) return undefined;
  const { id, method } = req;
  const params = isRecord(req["params"]) ? req["params"] : {};
  if (id === undefined) {
    if (method === "notifications/cancelled") running.get(params["requestId"])?.abort();
    return undefined;
  }
  const reply = (body: Json): string => JSON.stringify({ jsonrpc: "2.0", id, ...body });
  try {
    return await answer(method, params, id, reply, server, running);
  } catch {
    // Whatever went wrong, the client gets an answer and the server stays up.
    return reply({ error: { code: -32603, message: "internal error" } });
  }
};

/*
 * A request value as text for a message. Never String(): the value is the
 * client's, and an object with a broken toString would throw.
 */
const shown = (value: unknown): string => {
  if (typeof value === "string") return value;
  // JSON.stringify gives no string for undefined.
  return value === undefined ? "undefined" : JSON.stringify(value).slice(0, 80);
};

const answer = async (
  method: unknown,
  params: Json,
  id: unknown,
  reply: (body: Json) => string,
  server: Server,
  running: Running,
): Promise<string | undefined> => {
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
      return invalid(`unknown tool ${shown(name)}`);
    }
    const args = isRecord(params["arguments"]) ? params["arguments"] : {};
    const controller = new AbortController();
    running.set(id, controller);
    // Started inside the chain, so a tool that throws at once is caught like one that rejects.
    const result = await Promise.resolve()
      .then(() => server.call(name, args, controller.signal))
      // A thrown error must not take the server down.
      .catch((e: unknown) => failure(`${name} failed: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => running.delete(id));
    // A request the client cancelled gets no reply.
    if (controller.signal.aborted && controller.signal.reason !== SHUTDOWN) return undefined;
    return typeof result === "string" ? invalid(result) : reply({ result });
  }
  return reply({ error: { code: -32601, message: `unknown method ${shown(method)}` } });
};

/** Answer requests from `input` on `output` until `input` ends. */
export const serve = (
  server: Server,
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): void => {
  const running: Running = new Map();
  const lines = createInterface({ input });
  lines.on("line", (line) => {
    void handle(line, server, running).then(
      (out) => {
        if (out !== undefined) output.write(`${out}\n`);
      },
      // handle answers its own failures; this only keeps a rejection from ending the process.
      () => undefined,
    );
  });
  // The client is gone or going: stop the work, but still answer what was asked.
  lines.on("close", () => {
    for (const c of running.values()) c.abort(SHUTDOWN);
  });
};
