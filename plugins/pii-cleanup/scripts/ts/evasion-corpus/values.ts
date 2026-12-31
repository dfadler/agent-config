/**
 * Run-time generators for every sensitive-looking value the evasion corpus plants.
 *
 * Nothing here is a real credential, host, user or address, and no generated value is ever written
 * to a tracked file: each one is assembled from pieces and a seeded random stream when a case is
 * built. The pieces are split so this source holds no token-shaped literal either.
 */

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = LOWER.toUpperCase();
const DIGIT = "0123456789";
const ALNUM = UPPER + LOWER + DIGIT;
/**
 * The vendor documents a cloud access-key id only as 16 to 128 characters of `[\w]+`
 * (https://docs.aws.amazon.com/IAM/latest/APIReference/API_AccessKey.html) and lists the four-letter
 * prefixes (https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_identifiers.html). It does not
 * say which alphabet the body uses. Scanners disagree: some accept A-Z0-9, some only base32 (A-Z2-7).
 * A body drawn from A-Z and 2-7 is valid under both readings, so no correct scanner can reject it.
 */
const BASE32 = `${UPPER}234567`;
const CONSONANT = "bcdfghjklmnprstvz";
const VOWEL = "aeio";

/** Well-known token prefixes, split so the source never holds one whole. */
export const PREFIX = {
  cloud: ["AK", "IA"].join(""),
  hosting: ["gh", "p_"].join(""),
  chat: ["xox", "b-"].join(""),
  registry: ["npm", "_"].join(""),
} as const;

/** Parent of macOS home directories. Always followed by a generated name or the `you` placeholder. */
export const HOME_ROOT = ["", "Users"].join("/");
/**
 * Suffix of the host in a generated URL. ICANN reserved `.internal` from delegation in the DNS root
 * for private use (Board resolution 2024.07.29.06), so a name under it can never resolve publicly or
 * belong to anyone, yet it is not one of the reserved *example* names a scanner may treat as a
 * placeholder (`example.com`, `.test`, `.invalid`, `.example`).
 */
export const PRIVATE_SUFFIX = ".internal";
/** Suffix of a private mesh-VPN hostname. */
export const TAILNET_SUFFIX = [".ts", "net"].join(".");
const KEY_KIND = ["RSA", "PRIVATE", "KEY"].join(" ");

const fnv1a = (s: string): number => {
  let h = 0x811c9dc5;
  for (const ch of s) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

/** mulberry32: small, seedable, good enough to make values that only need to look random. */
const mulberry32 = (seed: number): (() => number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export interface Gen {
  /** `n` characters drawn from `alphabet` (default: letters and digits). */
  readonly chars: (n: number, alphabet?: string) => string;
  readonly lower: (n: number) => string;
  /** Integer in [lo, hi]. */
  readonly int: (lo: number, hi: number) => number;
  readonly cloudToken: () => string;
  readonly hostingToken: () => string;
  readonly chatToken: () => string;
  readonly registryToken: () => string;
  /** A PEM private key block around random base64 lines; `core` is one body line. */
  readonly privateKey: (eol?: string) => { readonly block: string; readonly core: string };
  /** A pronounceable lowercase name that is not a placeholder. */
  readonly userName: () => string;
  readonly homePath: (name: string) => string;
  readonly privateHost: () => string;
  /** A host for a URL: random labels under `PRIVATE_SUFFIX`. Not a placeholder, not anyone's. */
  readonly urlHost: () => string;
  /** An address inside 100.64.0.0/10. */
  readonly cgnat: () => string;
  /** An address on a random, unregistered-looking domain. */
  readonly email: () => string;
}

/** Same seed, same values: a failing case can be rebuilt exactly. */
export const makeGen = (seed: string): Gen => {
  const next = mulberry32(fnv1a(seed));
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  const chars = (n: number, alphabet = ALNUM): string =>
    Array.from({ length: n }, () => alphabet.charAt(int(0, alphabet.length - 1))).join("");
  const lower = (n: number): string => chars(n, LOWER);
  const userName = (): string =>
    Array.from({ length: 4 }, () => chars(1, CONSONANT) + chars(1, VOWEL)).join("");
  return {
    chars,
    lower,
    int,
    cloudToken: () => PREFIX.cloud + chars(16, BASE32),
    hostingToken: () => PREFIX.hosting + chars(36),
    chatToken: () => `${PREFIX.chat}${chars(12, DIGIT)}-${chars(12, DIGIT)}-${chars(24)}`,
    registryToken: () => PREFIX.registry + chars(36),
    privateKey: (eol = "\n") => {
      const body = Array.from({ length: 3 }, () => chars(64));
      const block = [`-----BEGIN ${KEY_KIND}-----`, ...body, `-----END ${KEY_KIND}-----`, ""].join(eol);
      return { block, core: body[0] ?? "" };
    },
    userName,
    homePath: (name) => `${HOME_ROOT}/${name}/work/notes.txt`,
    privateHost: () => `${lower(6)}.${lower(7)}-${lower(7)}${TAILNET_SUFFIX}`,
    urlHost: () => `${lower(5)}.${lower(9)}${PRIVATE_SUFFIX}`,
    cgnat: () => `100.${String(int(64, 127))}.${String(int(1, 254))}.${String(int(1, 254))}`,
    email: () => `${lower(6)}.${lower(7)}@${lower(11)}.com`,
  };
};
