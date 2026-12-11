/**
 * Resolve a model alias (`sonnet`) to the model id the installed CLI maps it to, once per wrapper
 * run, so the id that scored the run is the one the CLI is given, the summary shows, the baseline
 * cache keys on and `save-baseline.ts` records. A full id is a pin: it is used as given, with no probe.
 *
 * The id comes from `claude -p --output-format json`: its `modelUsage` object is keyed by the model
 * that answered. One tiny paid call (about $0.03 list price) per distinct alias; --dry-run skips it.
 */
import type { Io } from "./io.ts";

/** Full ids start with `claude-`; everything else (`sonnet`, `opus`, `sonnet[1m]`) is an alias to resolve. */
export const isAlias = (model: string): boolean => !model.startsWith("claude-");

export type Resolved =
  | { readonly ok: true; readonly ids: ReadonlyMap<string, string> }
  | { readonly ok: false; readonly message: string };

const probe = async (io: Io, alias: string): Promise<string | { readonly error: string }> => {
  const r = await io.spawn("claude", [
    "-p",
    ".",
    "--model",
    alias,
    "--output-format",
    "json",
    "--tools",
    "",
    "--no-session-persistence",
  ]);
  if (r.status !== 0) return { error: `claude exited ${String(r.status)}${r.error === undefined ? "" : ` (${r.error})`}` };
  try {
    const parsed: unknown = JSON.parse(r.stdout);
    const usage: unknown = typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "modelUsage") : undefined;
    const ids = typeof usage === "object" && usage !== null ? Object.keys(usage) : [];
    const only = ids[0];
    return ids.length === 1 && only !== undefined ? only : { error: `expected one model in modelUsage, got ${JSON.stringify(ids)}` };
  } catch {
    return { error: "output was not JSON" };
  }
};

/** Each name mapped to its id; names that are already full ids map to themselves without a call. */
export const resolveModelIds = async (io: Io, names: readonly string[]): Promise<Resolved> => {
  const ids = new Map<string, string>();
  for (const name of new Set(names)) {
    if (!isAlias(name)) {
      ids.set(name, name);
      continue;
    }
    const id = await probe(io, name);
    if (typeof id !== "string") {
      return { ok: false, message: `cannot resolve model alias \`${name}\` to an id: ${id.error}. Pass a full id (--model claude-...) to pin it.` };
    }
    ids.set(name, id);
  }
  return { ok: true, ids };
};
