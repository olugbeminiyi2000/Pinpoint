// The sample app's code in a new folder with one commit, and its Pinpoint settings: where a test's
// agent works. A fix must name a commit the app's repository has, and this way the real repository
// is never touched (the user commits).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SAMPLE = path.join(ROOT, "apps", "sample");

export type AgentFolder = { dir: string; head: string; git: (...args: string[]) => string; remove: () => void };

export function agentFolder(): AgentFolder {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-e2e-agent-"));
  fs.cpSync(path.join(SAMPLE, "src"), path.join(dir, "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, ".pinpoint", "build"), { recursive: true });
  fs.copyFileSync(path.join(SAMPLE, ".pinpoint", "build", "settings.json"), path.join(dir, ".pinpoint", "build", "settings.json"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=E2E", "-c", "user.email=e2e@localhost", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  fs.writeFileSync(path.join(dir, ".gitignore"), ".pinpoint/\n");
  git("add", "-A");
  git("commit", "-q", "-m", "sample app");
  return { dir, head: git("rev-parse", "HEAD"), git, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// The path of the agent's MCP server program, started the way an agent starts it.
export const MCP_PROGRAM = path.join(ROOT, "packages", "mcp", "bin", "pinpoint-mcp.mjs");
