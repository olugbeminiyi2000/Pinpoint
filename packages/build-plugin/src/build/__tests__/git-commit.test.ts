import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitCommit } from "../git-commit";

// A review build records its commit and whether the folder had changes not in it (D-209).
let repo: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "ignore" });

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), "pp-git-commit-"));
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  git("config", "core.autocrlf", "false");
  fs.writeFileSync(path.join(repo, "page.tsx"), "export default function Page() { return null; }\n");
  fs.writeFileSync(path.join(repo, "next-env.d.ts"), 'import "./.next/dev/types/routes.d.ts";\n');
  git("add", ".");
  git("commit", "-q", "-m", "first");
});
afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

describe("the commit a build was made from", () => {
  it("is clean right after a commit", () => {
    const { commit, changed } = gitCommit(repo);
    expect(commit).toMatch(/^[0-9a-f]{40}$/);
    expect(changed).toBe(false);
  });

  it("stays clean when Next.js rewrites its own next-env.d.ts, as next build does", () => {
    fs.writeFileSync(path.join(repo, "next-env.d.ts"), 'import "./.next/types/routes.d.ts";\n');
    expect(gitCommit(repo).changed).toBe(false);
  });

  it("stays clean when an app below the repository's top has its next-env.d.ts rewritten", () => {
    fs.mkdirSync(path.join(repo, "apps", "shop"), { recursive: true });
    fs.writeFileSync(path.join(repo, "apps", "shop", "next-env.d.ts"), "a\n");
    git("add", ".");
    git("commit", "-q", "-m", "shop");
    fs.writeFileSync(path.join(repo, "apps", "shop", "next-env.d.ts"), "b\n");
    expect(gitCommit(path.join(repo, "apps", "shop")).changed).toBe(false);
    expect(gitCommit(repo).changed).toBe(false);
  });

  it("is changed when the app's own code has changes not in the commit", () => {
    fs.writeFileSync(path.join(repo, "page.tsx"), "export default function Page() { return 1; }\n");
    expect(gitCommit(repo).changed).toBe(true);
  });

  it("is changed when a new file is not committed", () => {
    fs.writeFileSync(path.join(repo, "extra.tsx"), "export {};\n");
    expect(gitCommit(repo).changed).toBe(true);
  });

  it("has no commit outside a repository", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "pp-no-git-"));
    try {
      expect(gitCommit(outside)).toEqual({ commit: null, changed: true });
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
