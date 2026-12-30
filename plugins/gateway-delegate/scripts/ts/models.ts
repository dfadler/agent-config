// Model names live on the gateway, not on this machine: a model is resolved
// against the list the gateway publishes, by exact id or else by family, and the
// default is the newest Sonnet.
import { isRecord } from "./mcp.ts";
import type { Gateway, Problem } from "./settings.ts";

const CACHE_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const MAX_PAGES = 20;

export type ListModels = (gw: Gateway) => Promise<readonly string[] | undefined>;

/**
 * A fetcher for the gateway's model ids, cached for five minutes per address.
 * Resolves undefined when the list cannot be had (gateway down, or one that
 * publishes no list).
 */
export const createModelList = (now: () => number = Date.now): ListModels => {
  const cache = new Map<string, { readonly at: number; readonly ids: readonly string[] }>();
  return async (gw) => {
    // Another key may be shown another list.
    const cached = `${gw.url}\n${gw.key}`;
    const hit = cache.get(cached);
    if (hit !== undefined && now() - hit.at < CACHE_MS) return hit.ids;
    try {
      const ids = await fetchIds(gw);
      if (ids !== undefined) cache.set(cached, { at: now(), ids });
      return ids;
    } catch {
      return undefined;
    }
  };
};

/** Every page of the list, or undefined when any part of it cannot be had. */
const fetchIds = async (gw: Gateway): Promise<readonly string[] | undefined> => {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  /** The ids from the page at `query` onwards, after `sofar`; at most `left` more pages. */
  const from = async (
    query: string,
    sofar: readonly string[],
    left: number,
  ): Promise<readonly string[] | undefined> => {
    if (left === 0) return undefined;
    const res = await fetch(`${gw.url}/v1/models${query}`, {
      headers: { authorization: `Bearer ${gw.key}` },
      signal,
    });
    if (!res.ok) return undefined;
    const body: unknown = await res.json();
    if (!isRecord(body) || !Array.isArray(body["data"])) return undefined;
    const ids = [
      ...sofar,
      ...body["data"].flatMap((m: unknown) =>
        isRecord(m) && typeof m["id"] === "string" && m["id"] !== "" ? [m["id"]] : [],
      ),
    ];
    if (body["has_more"] !== true) return ids;
    const last = body["last_id"];
    if (typeof last !== "string" || last === "") return undefined;
    return from(`?after_id=${encodeURIComponent(last)}`, ids, left - 1);
  };
  return from("", [], MAX_PAGES);
};

/** `claude-sonnet-5-6` and `claude-3-7-sonnet-20250219` -> `sonnet`. */
const family = (id: string): string =>
  id
    .toLowerCase()
    .replace(/\[.*\]$/, "")
    .replace(/^claude-/, "")
    .split("-")
    .filter((part) => !/^[\d.]*$/.test(part))
    .join("-");

const numbers = (id: string): readonly string[] => id.match(/\d+/g) ?? [];

// An 8-digit number is a release date, not part of the version.
const version = (id: string): readonly number[] =>
  numbers(id)
    .filter((n) => n.length !== 8)
    .map(Number);

/** The release date; an undated id counts as latest. */
const released = (id: string): number =>
  Number(numbers(id).find((n) => n.length === 8) ?? 99999999);

/** Sort order: highest version first, compared number by number (10-0 beats 9-9), then date. */
const newestFirst = (a: string, b: string): number => {
  const x = version(a);
  const y = version(b);
  // The first position where the two versions differ decides.
  const diff = Array.from(
    { length: Math.max(x.length, y.length) },
    (_, i) => (y[i] ?? 0) - (x[i] ?? 0),
  ).find((d) => d !== 0);
  return diff ?? released(b) - released(a);
};

/**
 * The model to run. `ids` is the gateway's list, or undefined when it could
 * not be fetched: a named model then passes through unchecked and the child
 * reports any failure, and with no name there is nothing to default to.
 */
export const pickModel = (
  ids: readonly string[] | undefined,
  named: string | undefined,
): { readonly model: string } | Problem => {
  if (ids === undefined) {
    return named !== undefined
      ? { model: named }
      : {
          problem:
            "could not get the model list from the gateway, so there is no default model; " +
            "is it reachable? Otherwise pass `model`.",
        };
  }
  const has = `The gateway has: ${ids.join(", ")}`;
  if (named !== undefined && ids.includes(named.replace(/\[.*\]$/, ""))) return { model: named };
  // Not an exact id: go by family, so "sonnet" or an id whose version the gateway
  // no longer has gets the newest listed version of that family.
  const want = family(named ?? "sonnet");
  const match = ids
    .filter((id) => want !== "" && family(id) === want)
    .sort(newestFirst)[0];
  if (match !== undefined) return { model: match };
  return {
    problem:
      named !== undefined
        ? `the gateway has no model like "${named}". ${has}`
        : `no Sonnet model on the gateway to use as the default; pass \`model\`. ${has}`,
  };
};
