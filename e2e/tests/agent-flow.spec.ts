// The whole M2 flow (design.md 21, M2 step 7): a reviewer comments in the browser; an agent finds
// it, reads its brief, sees its picture, claims it and marks it fixed through the real
// `pinpoint-mcp` program; the saved page shows what the agent did.
//
// A fix must name a commit the app's repository has. The agent works in a throwaway copy of the
// sample app's code with one commit, so the real repository is never touched (the user commits).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { expect, test } from "@playwright/test";
import { choose, openWithPinpoint, pageErrors, saved, send, SERVER } from "./pinpoint";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SAMPLE = path.join(ROOT, "apps", "sample");

// The sample app's code in a new folder with one commit, and its Pinpoint settings.
function agentFolder(): { dir: string; head: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-e2e-agent-"));
  fs.cpSync(path.join(SAMPLE, "src"), path.join(dir, "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, ".pinpoint", "build"), { recursive: true });
  fs.copyFileSync(path.join(SAMPLE, ".pinpoint", "build", "settings.json"), path.join(dir, ".pinpoint", "build", "settings.json"));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=E2E", "-c", "user.email=e2e@localhost", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  fs.writeFileSync(path.join(dir, ".gitignore"), ".pinpoint/\n");
  git("add", "-A");
  git("commit", "-q", "-m", "sample app");
  return { dir, head: git("rev-parse", "HEAD") };
}

test("an agent finds a new comment, reads and sees it, claims it and marks it fixed; the saved page shows it", async ({ page }) => {
  const errors = pageErrors(page);

  // The reviewer: a change on the dashboard's line under its heading.
  await openWithPinpoint(page, "/");
  expect(await choose(page, page.getByText("How the shop did in November 2026.", { exact: true }))).toBe("Text: How the shop did in November 2026.");
  await page.keyboard.press("Enter");
  const text = `e2e agent flow ${Date.now()}: say which shop.`;
  const number = await send(page, text);
  await saved(number, 2);

  // The agent: the real MCP server, started as a program, the way an agent starts it.
  const { dir, head } = agentFolder();
  const client = new Client({ name: "e2e-agent", version: "0.0.0" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path.join(ROOT, "packages", "mcp", "bin", "pinpoint-mcp.mjs"), "--dir", dir, "--server", SERVER],
        cwd: dir,
        stderr: "inherit",
      }),
    );
    const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as CallToolResult;
    const said = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await call(name, args);
      expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
      return (result.content[0] as { text: string }).text;
    };

    // Finds it among the open comments on that page.
    const list = await said("list_comments", { status: ["open"], page: "/", limit: 5 });
    expect(list).toContain(`| ${number} | change | open | \`Text: How the shop did in November 2026.\``);

    // Reads its brief, with where it is in today's code.
    const brief = await said("get_brief", { number });
    expect(brief).toContain(`# ${number}: Change, open`);
    expect(brief).toContain(`> ${text}`);
    expect(brief).toMatch(/- Used at: `src\/app\/page\.tsx:\d+` \(today: line \d+\)/);
    expect(brief).toContain("Pictures: close-up, whole screen (use get_picture).");

    // Sees what the reviewer saw.
    const picture = await call("get_picture", { number });
    expect(picture.isError ?? false).toBe(false);
    expect(picture.content[1]).toMatchObject({ type: "image", mimeType: "image/webp" });
    expect(Buffer.from((picture.content[1] as { data: string }).data, "base64").subarray(8, 12).toString()).toBe("WEBP");

    // Works on it: claims, says what it is doing, marks it fixed with the commit.
    expect(await said("claim", { number })).toBe(`${number} is yours: in progress.`);
    expect(await said("reply", { number, text: "Naming the shop in the line under the heading." })).toBe(`Replied on ${number}.`);
    expect(await said("mark_fixed", { number, note: "The line now names the shop." })).toBe(`${number} is fixed in ${head.slice(0, 7)}.`);
  } finally {
    await client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // The person: the saved page shows what the agent did.
  await page.goto(`${SERVER}/saved/sample/${number}`);
  await expect(page.locator(".tag.status")).toHaveText("Fixed");
  await expect(page.locator(".standing")).toContainText(`Fixed in ${head.slice(0, 7)} by Agent`);
  const thread = page.locator("ol.thread li");
  await expect(thread).toHaveCount(4);
  await expect(thread.nth(1)).toContainText("Agent claimed it.");
  await expect(thread.nth(2)).toContainText("Naming the shop in the line under the heading.");
  await expect(thread.nth(3)).toContainText(`Agent marked it fixed in ${head.slice(0, 7)}:`);
  await expect(thread.nth(3)).toContainText("The line now names the shop.");
  expect(errors).toEqual([]);
});
