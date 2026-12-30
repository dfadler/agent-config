/**
 * Cost tiers: the wrapper's whole interface for "how much to spend". A caller
 * picks a tier; the flags behind it live here.
 */
import { TRIGGER_BOUNDARY_TAG } from "../parser/index.ts";

/**
 * The quick tier's ceiling scales with the cases selected:
 * max(QUICK_FLOOR_USD, QUICK_PER_CASE_USD x cases), for the whole wrapper run.
 *
 * Derivation (2026-10-05, list-price `costUsd` from logged-in runs):
 * - #450, first run: 2 cases x 1 run x 2 arms = 4 runs, $0.47 including judge
 *   calls, so about $0.12 a run. That is the high end: quick has free graders
 *   only, so no judge calls.
 * - #532 (vite), standard tier: 12 cases x 3 runs x 2 arms = 72 runs, about
 *   $2.70, so about $0.04 a run.
 * - #531 (typescript-gotchas): about $2.50, but it mixes standard and sabotage
 *   runs without a run count, so it is not used for the rate.
 * A quick case is 1 run in 1 arm, so a case costs roughly $0.04 to $0.12.
 * $0.25 is about 2x the high end and 6x the vite figure. The floor ($1, the
 * old flat ceiling) lets a small suite finish: a 1-case run at the high end
 * would use $0.12. An 8-case suite gets $2 and a 12-case suite $3, against an
 * expected $0.3 to $1.5. Revisit when a quick run reports real costs.
 */
export const QUICK_PER_CASE_USD = 0.25;
export const QUICK_FLOOR_USD = 1;

export type TierName = "quick" | "standard" | "thorough";


/** How a tier treats the plugin-less arm. Recorded with every run (see the run summary). */
export type AblationMode = "none" | "cli-default";

export interface Tier {
  /** A `TierName`, or `trigger-boundary` for that mode's own tier. */
  readonly name: string;
  readonly description: string;
  readonly runs: number;
  /** The whole run's ceiling; for a tier with `perCaseUsd`, the floor of the scaled ceiling. */
  readonly maxCostUsd: number;
  /** Scales the ceiling with the number of cases selected; undefined keeps `maxCostUsd` flat. */
  readonly perCaseUsd: number | undefined;
  /** Always passed explicitly: the CLI default is 1.0. */
  readonly threshold: number;
  /** `none` runs the plugin arm only, and under it nothing is excluded from scoring. */
  readonly ablation: AblationMode;
  /** Only cases with this tag run (#473: all graders free, so no judge calls). */
  readonly tag: string | undefined;
  /** Cases with this tag are left out of the run (they run under `--trigger-boundary`: in a two-arm run a must-not-fire case passes the no-plugin arm by construction). Applies only to a two-arm tier. */
  readonly skipTag?: string | undefined;
}

export const TIERS: Readonly<Record<TierName, Tier>> = {
  quick: {
    name: "quick",
    description:
      "cases tagged `quick` (free graders only), one run, plugin arm only",
    runs: 1,
    maxCostUsd: QUICK_FLOOR_USD,
    perCaseUsd: QUICK_PER_CASE_USD,
    threshold: 1,
    ablation: "none",
    tag: "quick",
  },
  standard: {
    name: "standard",
    description:
      "every case, 3 runs, the CLI's default arms (with and without the plugin)",
    runs: 3,
    maxCostUsd: 5,
    perCaseUsd: undefined,
    threshold: 1,
    ablation: "cli-default",
    tag: undefined,
    skipTag: TRIGGER_BOUNDARY_TAG,
  },
  thorough: {
    name: "thorough",
    description: "every case, 5 runs, the CLI's default arms",
    runs: 5,
    maxCostUsd: 15,
    perCaseUsd: undefined,
    threshold: 1,
    ablation: "cli-default",
    tag: undefined,
    skipTag: TRIGGER_BOUNDARY_TAG,
  },
};

/**
 * The `--trigger-boundary` tier: one run per prompt, plugin arm only, scaled
 * like `quick`. `threshold: 0` because a boundary prompt is expected to fire now
 * and then: the CLI must not exit 1 on a fire, and the fire count (with its
 * Wilson bound) is the result, not the exit code. Selection is by `pair:` tags
 * in run-evals.ts, so no `tag` here.
 */
export const TRIGGER_BOUNDARY_TIER: Tier = {
  name: "trigger-boundary",
  description:
    "the trigger-boundary negatives and their should-fire twins, one run each, plugin arm only, exit code diagnostic",
  runs: 1,
  maxCostUsd: QUICK_FLOOR_USD,
  perCaseUsd: QUICK_PER_CASE_USD,
  threshold: 0,
  ablation: "none",
  tag: undefined,
};

/** The whole-run ceiling and how it was derived, for the run log and `--dry-run`. */
export interface Ceiling {
  readonly usd: number;
  readonly basis: string;
}

/** Round to the 4 decimals a `--max-cost-usd` is given in; also keeps float drift out of a running total. */
export const round4 = (n: number): number => Math.round(n * 10000) / 10000;

/**
 * The ceiling for a run of `cases` cases: the `--max-cost-usd` override when
 * given (always a total, never scaled), else the tier's scaled or flat value.
 */
export const ceilingFor = (
  tier: Tier,
  cases: number,
  override: number | undefined,
): Ceiling => {
  if (override !== undefined) {
    return { usd: override, basis: "--max-cost-usd override" };
  }
  if (tier.perCaseUsd === undefined) {
    return { usd: tier.maxCostUsd, basis: `${tier.name} tier flat ceiling` };
  }
  const scaled = round4(tier.perCaseUsd * cases);
  const per = `${String(cases)} case(s) x $${String(tier.perCaseUsd)} = $${String(scaled)}`;
  return scaled >= tier.maxCostUsd
    ? { usd: scaled, basis: per }
    : {
        usd: tier.maxCostUsd,
        basis: `floor $${String(tier.maxCostUsd)} (${per} is lower)`,
      };
};

/**
 * The dollar range a ceiling or cap may take. Outside it `String(n)` prints exponent form
 * ("1e+21", "1e-7"), which `parseCost` rejects, so a printed ceiling would not be a valid
 * `--max-cost-usd` argument.
 */
export const MIN_COST_USD = 0.0001;
export const MAX_COST_USD = 1_000_000;
export const COST_RANGE_TEXT = `${String(MIN_COST_USD)} to ${String(MAX_COST_USD)}`;

export const inCostRange = (n: number): boolean =>
  Number.isFinite(n) && n >= MIN_COST_USD && n <= MAX_COST_USD;

/** A plain decimal within the cost range ("0.5", "2", ".5"); anything else (empty, "abc", "-1", "NaN", "1e3", "0x10", "0", "1e+21") is undefined. */
export const parseCost = (text: string): number | undefined => {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return undefined;
  const n = Number(text);
  return inCostRange(n) ? n : undefined;
};

/** The largest four-decimal amount not above `n`, so a child budget never exceeds the ceiling that was approved. */
export const floor4 = (n: number): number => Math.floor(Number((n * 10000).toFixed(6))) / 10000;

export const DEFAULT_TIER: TierName = "standard";

/** Own keys only: `in` would accept inherited names such as `constructor` and `toString`. */
export const isTierName = (s: string): s is TierName => Object.hasOwn(TIERS, s);

/**
 * Aliases: the latest model the installed CLI maps them to. The wrapper resolves each once per run
 * (model-id.ts) and uses, records and cache-keys the resulting id, so a run is never scored under
 * "sonnet". Pass a full id to `--model` / `--judge-model` to pin one, as an A/B does.
 */
export const DEFAULT_MODEL = "sonnet";
export const DEFAULT_JUDGE_MODEL = "sonnet";
