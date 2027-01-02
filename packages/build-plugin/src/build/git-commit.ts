import { execFileSync } from "node:child_process";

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
