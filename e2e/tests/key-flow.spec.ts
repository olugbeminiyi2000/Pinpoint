// A key, the whole way (M3 step 17; keys are step 4, D-105): on a team server Ada makes a key in the
// inbox's Keys tab and copies it from the one time it is shown; she comments from the widget; her
// agent, the real `pinpoint-mcp` program with the key in its environment, finds the comment, reads
// it, claims it, replies and marks it fixed; the saved page and the thread show "Ada's agent"; the
// Keys tab shows the key was used; Ada turns it off, and the agent is refused from then on.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { expect, test } from "@playwright/test";
import { agentFolder, MCP_PROGRAM } from "./agent-folder";
import { choose, pageErrors, send, widget } from "./pinpoint";
import { ASKED, OWNER, PASSWORD, PICTURES_NOT_ROUTED_IN_WEBKIT, routeToTeam, signInWidget, startTeamServer, type TeamServer } from "./team-server";

test.skip(({ browserName }) => browserName === "webkit", PICTURES_NOT_ROUTED_IN_WEBKIT);

let team: TeamServer;

test.beforeAll(async () => {
  team = await startTeamServer(3477);
});

test.afterAll(async () => {
  await team?.stop();
});

test("a key made in the inbox lets an agent work as Ada's agent, until it is turned off", async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  await routeToTeam(context, team);
  const errors = pageErrors(page);

  // Ada signs in to the inbox and makes a key on the sample project.
  await page.goto(`${ASKED}/inbox/sign-in`);
  await page.getByLabel("Email", { exact: true }).fill(OWNER.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await page.goto(`${ASKED}/inbox/projects/sample/keys`);
  await expect(page.getByText("No keys yet")).toBeVisible();
  await page.getByRole("button", { name: "Make a key" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Laptop agent");
  await page.getByRole("button", { name: "Make the key" }).click();
  await expect(page.getByRole("heading", { name: "Copy the key now" })).toBeVisible();
  const lines = (await page.locator("pre.copy-text").textContent()) ?? "";
  expect(lines).toContain(`PINPOINT_SERVER=${ASKED}`);
  const key = /PINPOINT_KEY=(\S+)/.exec(lines)?.[1] ?? "";
  expect(key).not.toBe("");
  await page.getByRole("button", { name: "Done" }).click();
  const row = page.getByRole("row", { name: /Laptop agent/ });
  await expect(row).toContainText("Never");

  // Ada comments from the widget on the sample app, in a browser context of its own (team-server.ts).
  const appContext = await browser.newContext();
  await routeToTeam(appContext, team);
  const app = await appContext.newPage();
  const appErrors = pageErrors(app);
  await signInWidget(app, appContext);
  await widget(app, ".fold-button").click();
  await expect(widget(app, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
  await choose(app, app.getByText("How the shop did in November 2026.", { exact: true }));
  await app.keyboard.press("Enter");
  const text = `e2e key flow ${Date.now()}: say which shop.`;
  const number = await send(app, text, { wholeScreen: false });

  // Her agent: the real MCP server with the key in its environment, as the key's lines say.
  const folder = agentFolder();
  const head = folder.head.slice(0, 7);
  const start = async (withKey: string) => {
    const client = new Client({ name: "e2e-key-agent", version: "0.0.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [MCP_PROGRAM, "--dir", folder.dir],
        cwd: folder.dir,
        env: { ...(process.env as Record<string, string>), PINPOINT_SERVER: team.url, PINPOINT_KEY: withKey },
        stderr: "inherit",
      }),
    );
    return client;
  };
  const client = await start(key);
  try {
    const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as CallToolResult;
    const said = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await call(name, args);
      expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
      return (result.content[0] as { text: string }).text;
    };
    expect(await said("list_comments", { status: ["open"], limit: 5 })).toContain(`| ${number} | change | open |`);
    expect(await said("get_brief", { number })).toContain(`> ${text}`);
    expect(await said("claim", { number })).toBe(`${number} is yours: in progress.`);
    expect(await said("reply", { number, text: "Naming the shop in the line under the heading." })).toBe(`Replied on ${number}.`);
    expect(await said("mark_fixed", { number, note: "The line now names the shop." })).toBe(`${number} is fixed in ${head}.`);
  } finally {
    await client.close();
  }

  // The saved page shows the work as Ada's agent's, not Ada's and not a bare "Agent".
  await page.goto(`${ASKED}/saved/sample/${number}`);
  await expect(page.locator(".tag.status")).toHaveText("Fixed");
  await expect(page.locator(".standing")).toContainText(`Fixed in ${head} by Ada's agent`);
  const thread = page.locator("ol.thread li");
  await expect(thread).toHaveCount(4);
  await expect(thread.nth(0)).toContainText(OWNER.name);
  await expect(thread.nth(1)).toContainText("Ada's agent claimed it.");
  await expect(thread.nth(2)).toContainText("Ada's agent");
  await expect(thread.nth(2)).toContainText("Naming the shop in the line under the heading.");
  await expect(thread.nth(3)).toContainText(`Ada's agent marked it fixed in ${head}:`);

  // The Keys tab shows the key was used; Ada turns it off.
  await page.goto(`${ASKED}/inbox/projects/sample/keys`);
  await expect(row).not.toContainText("Never");
  await page.getByRole("button", { name: "Turn off Laptop agent" }).click();
  await expect(page.getByRole("heading", { name: "Turn off Laptop agent?" })).toBeVisible();
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Turn off Laptop agent?" })).toHaveCount(0);

  // From then on the agent is refused, and says why in plain words.
  const refused = await start(key);
  try {
    const result = (await refused.callTool({ name: "list_comments", arguments: { status: ["open"], limit: 5 } })) as CallToolResult;
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain("This key was turned off.");
  } finally {
    await refused.close();
    folder.remove();
  }

  await appContext.close();
  expect(errors).toEqual([]);
  // The widget's own signed-out answers, before it signed in, are the only failed requests.
  expect(appErrors.filter((e) => !/status of 401/.test(e))).toEqual([]);
});
