import { execFileSync } from "node:child_process";

// The commit a build was made from, and whether the working copy had changes not in it. Null
// when the folder is not in a git repository or the repository has no commit yet.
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
    changed = git("status", "--porcelain", "--", ".") !== "";
  } catch {
    changed = true;
  }
  return { commit, changed };
}
