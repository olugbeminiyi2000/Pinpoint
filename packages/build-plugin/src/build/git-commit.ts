import { execFileSync } from "node:child_process";

// The commit a build was made from, and whether the working copy had changes not in it. Null
// when the folder is not in a git repository or the repository has no commit yet.
//
// next-env.d.ts is left out of the check: Next.js writes it itself and rewrites it on each run,
// with different lines for `next dev` and `next build`, so a clean checkout looked changed after
// every build and its comments said "With unsaved changes" (D-209).
const NEXT_OWN_FILES = [":(exclude)next-env.d.ts", ":(exclude)**/next-env.d.ts"];
export function gitCommit(root: string): { commit: string | null; changed: boolean } {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  let commit: string | null = null;
  try {
    commit = git("rev-parse", "--verify", "HEAD");
  } catch {
    commit = null;
  }
  let changed = true;
  try {
    changed = git("status", "--porcelain", "--", ".", ...NEXT_OWN_FILES) !== "";
  } catch {
    changed = true;
  }
  return { commit, changed };
}
