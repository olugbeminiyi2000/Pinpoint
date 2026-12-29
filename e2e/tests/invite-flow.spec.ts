// Inviting someone, the whole way (M3 step 17; people and invites are step 3, D-103, design.md 11.3):
// on a team server of its own, Ada invites someone to the sample project as a Reviewer and copies
// the link from the one time it is shown; Grace, in a browser of her own, opens it, sees who invited
// her and as what, makes her account and joins; she sees only what a Reviewer may (the Keys tab, no
// People, Roles, Settings or Record) and the server refuses her the settings; Ada sees her on the
// People tab; the link works only once; Grace signs out and back in with her new password.
import { expect, test, type Page } from "@playwright/test";
import { pageErrors } from "./pinpoint";
import { ASKED, OWNER, PASSWORD, routeToTeam, startTeamServer, type TeamServer } from "./team-server";

const GRACE = { name: "Grace Hopper", email: "grace@example.com", password: "a compiler for everyone" };

let team: TeamServer;

test.beforeAll(async () => {
  team = await startTeamServer(3480);
});

test.afterAll(async () => {
  await team?.stop();
});

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto(`${ASKED}/inbox/sign-in`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
}

test("Ada invites Grace as a Reviewer; Grace joins, sees only what a Reviewer may, and signs in again", async ({ browser }) => {
  test.setTimeout(180_000);

  // Ada makes the invite link on the People tab.
  const ada = await browser.newContext();
  await routeToTeam(ada, team);
  const adaPage = await ada.newPage();
  const adaErrors = pageErrors(adaPage);
  await signIn(adaPage, OWNER.email, PASSWORD);
  await adaPage.goto(`${ASKED}/inbox/projects/sample/people`);
  await adaPage.getByRole("button", { name: "Invite someone" }).click();
  await adaPage.getByLabel("Joins as", { exact: true }).selectOption("Reviewer");
  await adaPage.getByRole("button", { name: "Make the link" }).click();
  await expect(adaPage.getByRole("heading", { name: "Send this link" })).toBeVisible();
  const link = ((await adaPage.locator("pre.copy-text").textContent()) ?? "").trim();
  expect(link).toMatch(new RegExp(`^${ASKED}/inbox/invite/\\S+$`));
  await adaPage.getByRole("button", { name: "Done" }).click();

  // Grace, in a browser of her own, opens it and joins with a new account.
  const grace = await browser.newContext();
  await routeToTeam(grace, team);
  const gracePage = await grace.newPage();
  // Signed out at first: the inbox's own check of who is signed in answers 401 once.
  const graceErrors = pageErrors(gracePage);
  await gracePage.goto(link);
  await expect(gracePage.getByRole("heading", { name: "Join Fernleaf Goods (sample app)" })).toBeVisible();
  await expect(gracePage.getByText(`${OWNER.name} invited you`)).toBeVisible();
  await expect(gracePage.getByText("Reviewer", { exact: true })).toBeVisible();
  await gracePage.getByLabel("Your name", { exact: true }).fill(GRACE.name);
  await gracePage.getByLabel("Email", { exact: true }).fill(GRACE.email);
  await gracePage.getByLabel("Password", { exact: true }).fill(GRACE.password);
  await gracePage.getByRole("button", { name: "Join and sign in" }).click();

  // She sees the project, with only the tab a Reviewer may open.
  await gracePage.goto(`${ASKED}/inbox/projects/sample`);
  await expect(gracePage.getByRole("tab", { name: /Keys/ })).toBeVisible();
  for (const hidden of ["People", "Roles", "Settings", "Record"]) await expect(gracePage.getByRole("tab", { name: new RegExp(hidden) })).toHaveCount(0);
  // And the server, asked directly, refuses her what the role does not hold (the page's request
  // skips the routes, so it goes to the team server itself; the cookie is for localhost, any port).
  expect((await gracePage.request.get(`${team.url}/api/projects/sample/settings`)).status()).toBe(403);

  // Ada sees her on the People tab, as a Reviewer.
  await adaPage.reload();
  const row = adaPage.getByRole("row", { name: new RegExp(GRACE.name) });
  await expect(row).toBeVisible();
  await expect(row.getByLabel(`${GRACE.name}'s role`)).toHaveValue("Reviewer");

  // The link works once.
  const other = await browser.newContext();
  await routeToTeam(other, team);
  const otherPage = await other.newPage();
  await otherPage.goto(link);
  await expect(otherPage.getByRole("heading", { name: "This invite cannot be used" })).toBeVisible();

  // Grace signs out, and back in with the password she chose.
  await gracePage.goto(`${ASKED}/inbox`);
  await gracePage.getByRole("button", { name: `${GRACE.name}: account menu` }).click();
  await gracePage.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(gracePage.getByRole("heading", { name: "Sign in to Pinpoint" })).toBeVisible();
  await signIn(gracePage, GRACE.email, GRACE.password);

  for (const context of [ada, grace, other]) await context.close();
  expect(adaErrors).toEqual([]);
  // The refusals this test asks for (signed out at first, the settings) are the only failed requests.
  expect(graceErrors.filter((e) => !/status of (401|403)/.test(e))).toEqual([]);
});
