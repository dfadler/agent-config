// Where the gateway address and key come from. Nothing is hardcoded: each machine
// uses its own settings file. The key is returned to the caller and goes nowhere
// else: no message built here contains it.
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { isRecord } from "./mcp.ts";

export type Env = Readonly<Record<string, string | undefined>>;

export interface Gateway {
  /** Address with no trailing slash. */
  readonly url: string;
  readonly key: string;
  /** Absolute path of the settings file the key was read from. */
  readonly keyFile: string;
}

export interface Problem {
  readonly problem: string;
}

/** A non-empty string value, else undefined. */
const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

/** The `env` block of the settings file; empty when the file is missing or not JSON. */
const settingsEnv = (file: string): Readonly<Record<string, unknown>> => {
  try {
    const data: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isRecord(data) && isRecord(data["env"]) ? data["env"] : {};
  } catch {
    return {};
  }
};

// The key is sent to this address, so it must not cross a network in the clear.
const isSafeUrl = (url: string): boolean => {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  const local = /^(localhost|.*\.localhost|127(\.\d+){3}|\[::1\])$/.test(hostname);
  return protocol === "https:" || (protocol === "http:" && local);
};

/** The gateway to use, or why there is none. Fails closed: no address or no key is a problem. */
export const loadGateway = (env: Env, home: string): Gateway | Problem => {
  const keyFile = str(env["GATEWAY_KEY_FILE"]) ?? join(home, ".claude", "settings.json");
  // The child's Read deny rule is built from this path and needs it absolute.
  if (!isAbsolute(keyFile)) return { problem: "GATEWAY_KEY_FILE must be an absolute path" };
  const fromFile = settingsEnv(keyFile);
  const url = (str(env["GATEWAY_URL"]) ?? str(fromFile["ANTHROPIC_BASE_URL"]))?.replace(/\/+$/, "");
  if (url === undefined || url === "") {
    return {
      problem: `no gateway address: set GATEWAY_URL, or env.ANTHROPIC_BASE_URL in ${keyFile}`,
    };
  }
  if (!isSafeUrl(url)) {
    return {
      problem: "the gateway address must use https (http is allowed for this machine only)",
    };
  }
  const key = str(fromFile["ANTHROPIC_AUTH_TOKEN"]);
  if (key === undefined) {
    return { problem: `no gateway key: set env.ANTHROPIC_AUTH_TOKEN in ${keyFile}` };
  }
  return { url, key, keyFile };
};
