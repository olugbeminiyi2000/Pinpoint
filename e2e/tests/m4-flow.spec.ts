// M4's whole flow in a real browser (design.md 21): a comment made on the sample app is found on the
// inbox's comments page by a search, claimed there, seen on the board as being worked on, and
// opened in the app again with Open in app, where its part flashes, its pin shows it is being
// worked on, and the pins panel opens on it. Then the inbox is switched to dark, which stays after
// a reload.
import { expect, test } from "@playwright/test";
import { APP, choose, openWithPinpoint, pageErrors, saved, send, SERVER, widget } from "./pinpoint";

test("a comment goes from the app to the inbox, is claimed, and opens in the app again on its part", async ({ browser }) => {
  // The app and the inbox each in a context of their own, as two tabs of a person would be.
  const app = await browser.newContext();
  const page = await app.newPage();
  const errors = pageErrors(page);
  await openWithPinpoint(page, "/");
  const figure = page.getByText("$21,200", { exact: true }).first();
  await choose(page, figure);
  await page.keyboard.press("Enter"); // a quick comment, as a change
  const words = `e2e m4 ${Date.now()}: the revenue figure needs its month`;
  const number = await send(page, words, { wholeScreen: false });
  await saved(number, 1);

  // The inbox: found by a word of it, with a small typing mistake forgiven.
  const inbox = await browser.newContext();
  const desk = await inbox.newPage();
  const deskErrors = pageErrors(desk);
  await desk.goto(`${SERVER}/inbox/projects/sample/comments?env=local`);
  const search = desk.getByRole("searchbox", { name: /Search/ });
  await search.fill("revnue month");
  // The list found by the search, not the one shown before it was sent.
  await expect(desk).toHaveURL(/[?&]q=revnue\+month(&|$)/);
  await expect(desk.getByText(/best match first/)).toBeVisible();
  const line = desk.getByRole("link", { name: new RegExp(words.slice(0, 20)) }).first();
  await expect(line).toBeVisible();
  await line.click();
  await expect(desk).toHaveURL(new RegExp(`[?&]c=${number}(&|$)`));

  // Claimed from the chosen comment; the board shows it among those being worked on.
  await desk.getByRole("button", { name: "Claim", exact: true }).click();
  await expect(desk.locator(".chosen-tags")).toContainText("In progress");
  await desk.getByRole("button", { name: "Board" }).click();
  // Beside the chosen comment the board shows one column at a time, chosen above it.
  const shown = desk.getByRole("group", { name: "Column shown" });
  if (await shown.isVisible()) await shown.getByRole("button", { name: /^Being worked on/ }).click();
  await expect(desk.getByRole("list", { name: "Being worked on" })).toContainText(number);
  await desk.getByRole("button", { name: "List" }).click();

  // Open in app: the comment's own page, with Pinpoint woken and the comment to open.
  const open = desk.getByRole("link", { name: `Open ${number} in the app` });
  const href = (await open.getAttribute("href"))!;
  expect(href.startsWith(`${APP}/?`)).toBe(true);
  expect(new URL(href).searchParams.get("pp")).toBe("1");
  expect(new URL(href).searchParams.get("pp_open")).toBe(number);
  expect(await open.getAttribute("target")).toBe("_blank");

  const again = await app.newPage();
  const againErrors = pageErrors(again);
  await again.goto(href, { waitUntil: "domcontentloaded" });
  await expect(widget(again, ".flash")).toBeVisible({ timeout: 30_000 });
  await expect(widget(again, ".pins-panel .pins-heading")).toBeVisible();
  await expect(widget(again, ".pins-panel .pins-number")).toHaveText(number);
  await expect(widget(again, ".pins-panel .pins-status")).toHaveText("In progress");
  const pin = widget(again, `.pin[aria-label^="Comment ${number}:"]`);
  await expect(pin).toHaveClass(/pin-in_progress/);
  // The address is tidied, so a reload does not open it again.
  await expect.poll(() => new URL(again.url()).searchParams.get("pp_open")).toBeNull();

  // Dark in the inbox, chosen in the account menu, still there after a reload.
  await desk.getByRole("button", { name: /account menu/ }).click();
  await desk.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(desk.locator("html")).toHaveAttribute("data-theme", "dark");
  await desk.keyboard.press("Escape");
  await desk.reload();
  await expect(desk.locator("html")).toHaveAttribute("data-theme", "dark");

  expect(errors).toEqual([]);
  expect(againErrors).toEqual([]);
  expect(deskErrors).toEqual([]);
  await app.close();
  await inbox.close();
});
