// Which folders the delegated agent may be given as its working folder. It can
// read everything under that folder, so the home folder, anything above it, and
// the folders that hold transcripts, config and keys are refused.
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, sep } from "node:path";

const real = (p: string): string | undefined => {
  try {
    return realpathSync(p);
  } catch {
    return undefined;
  }
};

/** `a` is `b` or inside it. Compares with a trailing separator, so /a/bc is not inside /a/b. */
const within = (a: string, b: string): boolean =>
  `${a}${sep}`.startsWith(b.endsWith(sep) ? b : `${b}${sep}`);

/** Why `cwd` is refused, or undefined when it is acceptable. */
export const cwdProblem = (
  cwd: string,
  home: string,
  protectedDirs: readonly string[],
): string | undefined => {
  if (!isAbsolute(cwd)) return `cwd must be an absolute path: ${cwd}`;
  const target = real(cwd);
  if (target === undefined || !statSync(target).isDirectory()) return `cwd not found: ${cwd}`;
  const realHome = real(home);
  // No home to compare against: refuse, never guess.
  if (realHome === undefined || within(realHome, target)) {
    return `cwd ${cwd} is the home folder or above it; pass the project folder instead`;
  }
  for (const dir of protectedDirs) {
    const prot = real(dir);
    // Not there: nothing to protect.
    if (prot !== undefined && within(target, prot)) {
      return `cwd ${cwd} is in the protected folder ${dir}; pass the project folder instead`;
    }
  }
  return undefined;
};
