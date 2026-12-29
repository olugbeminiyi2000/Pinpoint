// Pinpoint down leaves the app untouched (design.md 17, rule 1): the app works the same whether
// Pinpoint's server cannot be reached, or Pinpoint is never woken.
import { expect, test, type Page } from "@playwright/test";
import { APP, appReady, pageErrors, SERVER } from "./pinpoint";

// The app's own work: move between pages, open a dialog, search a list.
async function useTheApp(page: Page) {
  await page.getByRole("link", { name: "Products" }).first().click();
  await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("Add a product", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Add a product", { exact: true })).toBeHidden();
  await page.getByRole("link", { name: /^Orders/ }).first().click();
  // Wait for the list itself: typing while the page is still arriving is lost when it is drawn.
  await expect(page.getByRole("link", { name: "FG-1137" })).toBeVisible();
  await page.getByRole("searchbox").fill("FG-1137");
  await expect(page.getByRole("searchbox")).toHaveValue("FG-1137");
  await expect(page.locator("tbody tr")).toHaveCount(1);
}

test("with Pinpoint's server unreachable, the app works and only Pinpoint's own button says so", async ({ page }) => {
  const errors = pageErrors(page);
  await page.route(`${SERVER}/**`, (route) => route.abort());
  await page.goto(`${APP}/?pp=1`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await expect(page.locator("pinpoint-launcher button")).toHaveText("Pinpoint can't connect right now. Try again", { timeout: 20_000 });
  await useTheApp(page);
  // The only errors are the browser's own notes on the refused requests to Pinpoint's server.
  expect(errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e))).toEqual([]);
});

test("without Pinpoint woken, nothing of it is on the page and nothing is asked of its server", async ({ page }) => {
  const errors = pageErrors(page);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(SERVER)) asked.push(request.url());
  });
  await page.goto(`${APP}/`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await useTheApp(page);
  await expect(page.locator("pinpoint-widget, pinpoint-launcher")).toHaveCount(0);
  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});
