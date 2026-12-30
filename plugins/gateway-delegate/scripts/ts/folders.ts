// Which folders the delegated agent may be given as its working folder. It can
// read everything under that folder, so the home folder, anything above it, and
// the folders that hold transcripts, config and keys are refused.
import { realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";

const real = (p: string): string | undefined => {
  try {
    return realpathSync(p);
  } catch {
    return undefined;
  }
};

export const statId = (s: { readonly dev: bigint; readonly ino: bigint }): string =>
  `${String(s.dev)}:${String(s.ino)}`;

/*
 * Which file or folder a path names, or undefined when there is none. Paths are
 * compared by this, never as text: on a case-insensitive disk (macOS) realpath
 * keeps the caller's letter case, so `.CLAUDE` and `.claude` differ as strings.
 */
export const fileId = (p: string): string | undefined => {
  try {
    return statId(statSync(p, { bigint: true }));
  } catch {
    return undefined;
  }
};

/** Real path `a` is `b` or inside it. */
const within = (a: string, b: string): boolean => {
  const want = fileId(b);
  if (want === undefined) return false;
  // `at` or one of its parents, up to the root (its own parent).
  const reaches = (at: string): boolean =>
    fileId(at) === want || (at !== dirname(at) && reaches(dirname(at)));
  return reaches(a);
};

/*
 * Real path `p` is `dir` or reachable under it. Tries each tail of `p` below
 * `dir`, not only `p`'s parents, so a second route to the same disk (macOS
 * /System/Volumes/Data) counts too.
 */
const contains = (dir: string, p: string): boolean => {
  const want = fileId(p);
  const parts = p.split(sep);
  return (
    want !== undefined &&
    [...parts.keys(), parts.length].some((i) => fileId(join(dir, ...parts.slice(i))) === want)
  );
};

/**
 * Why `cwd` is refused, or undefined when it is acceptable. It may be neither
 * inside nor around a `secrets` path; an `internal` folder only must not hold it.
 */
export const cwdProblem = (
  cwd: string,
  home: string,
  secrets: readonly string[],
  internal: readonly string[] = [],
): string | undefined => {
  if (!isAbsolute(cwd)) return `cwd must be an absolute path: ${cwd}`;
  const target = real(cwd);
  if (target === undefined || !statSync(target).isDirectory()) return `cwd not found: ${cwd}`;
  const realHome = real(home);
  // No home to compare against: refuse, never guess.
  if (realHome === undefined || contains(target, realHome)) {
    return `cwd ${cwd} is the home folder or above it; pass the project folder instead`;
  }
  for (const dir of [...secrets, ...internal]) {
    const prot = real(dir);
    // Not there: nothing to protect.
    if (prot === undefined) continue;
    if (within(target, prot)) {
      return `cwd ${cwd} is in the protected folder ${dir}; pass the project folder instead`;
    }
    if (secrets.includes(dir) && contains(target, prot)) {
      return `cwd ${cwd} contains the protected path ${dir}; pass a narrower folder instead`;
    }
  }
  return undefined;
};
