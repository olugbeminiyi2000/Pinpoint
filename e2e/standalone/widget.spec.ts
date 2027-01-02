import { expect, request, test, type Page } from "@playwright/test";
import { SERVER, SITE } from "../standalone.config";
import type {} from "@pinpointjs/loader";

const OWNER = { name: "Ada Reviewer", email: "ada@example.com", password: "correct horse battery" };
const widget = (page: Page, selector: string) => page.locator("pinpoint-widget " + selector);

test.beforeAll(async () => {
  const api = await request.newContext({ baseURL: SERVER });
  const setup = await api.post("/api/auth/setup", { data: { code: "ABCD-EFGH-JKLM", ...OWNER } });
  expect([201, 409]).toContain(setup.status());
  await api.dispose();
});

async function signedIn(page: Page) {
  expect((await page.request.post(SERVER + "/api/auth/sign-in", { data: { email: OWNER.email, password: OWNER.password } })).status()).toBe(200);
}

async function ready(page: Page, pathname: string) {
  await page.goto(SITE + pathname + "?pp=1");
  await expect(widget(page, ".notice .notice-text")).toHaveText("Sign in to leave comments on this app.");
  const opening = page.waitForEvent("popup");
  await widget(page, ".fold-button").click();
  const popup = await opening;
  await expect(popup.getByRole("heading", { name: "Sign in on an app" })).toBeVisible();
  const closed = popup.waitForEvent("close");
  await popup.getByRole("button", { name: "Sign in", exact: true }).click();
  await closed;
  await expect(widget(page, ".notice .notice-text")).toHaveText("Signed in as " + OWNER.name);
}

async function comment(page: Page, button: string, text: string) {
  await widget(page, ".fold-button").click();
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(widget(page, ".outline.locked")).toBeVisible();
  await page.keyboard.press("Enter");
  const form = widget(page, "form.form");
  await expect(form).toBeVisible();
  await form.locator("textarea").fill(text);
  await form.locator("button[type=submit]").click();
  await expect(widget(page, ".notice .notice-text")).toHaveText(/^Sent as SHOP-/, { timeout: 30_000 });
  const notice = await widget(page, ".notice .notice-text").textContent();
  return /Sent as (SHOP-[0-9]+)/.exec(notice!)![1]!;
}

test.describe.serial("register a website and review it with one script", () => {
  test("registers a site in the inbox and gives a single self-hosted snippet", async ({ page }) => {
    await signedIn(page);
    const removed = await page.request.delete(SERVER + "/api/projects/shop");
    expect([204, 404]).toContain(removed.status());
    await page.goto(SERVER + "/inbox/projects/new");
    await page.getByLabel("Name", { exact: true }).fill("Shop");
    await page.getByLabel("Where the app runs", { exact: true }).fill(SITE);
    await page.getByRole("button", { name: "Add the project", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Shop is added" })).toBeVisible();
    await expect(page.locator(".copy-text")).toHaveText('<script defer src="' + SERVER + '/widget/install.js" data-site="shop"></script>');
  });

  test("keeps ordinary visits idle and the site usable if Pinpoint is unavailable", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (req) => { if (req.url().startsWith(SERVER)) calls.push(req.url()); });
    await page.goto(SITE);
    await expect(page.getByRole("heading", { name: "Independent shop" })).toBeVisible();
    expect(await page.evaluate(() => window.__pinpoint)).toBeUndefined();
    expect(calls).toEqual([SERVER + "/widget/install.js"]);
    await page.route(SERVER + "/widget/*", (route) => route.abort());
    await page.goto(SITE + "/?pp=1");
    await page.getByRole("button", { name: "Buy now" }).click();
    await expect(page.locator("#clicks")).toHaveText("1 purchase");
    await page.unroute(SERVER + "/widget/*");
    await page.route(SERVER + "/widget/widget.js", (route) => route.abort());
    await page.goto(SITE + "/?pp=1");
    await expect(page.locator("pinpoint-launcher button")).toHaveText("Pinpoint can't connect right now. Try again");
    await page.getByRole("button", { name: "Buy now" }).click();
    await expect(page.locator("#clicks")).toHaveText("1 purchase");
  });

  test("saves a plain page comment and private screenshots without source markers", async ({ page }) => {
    await signedIn(page);
    await ready(page, "/");
    const canEncodeWebp = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      canvas.toBlob((blob) => resolve(blob?.type === "image/webp"), "image/webp");
    }));
    const number = await comment(page, "Buy now", "Make this button more prominent");
    await expect(page.locator("#clicks")).toHaveText("0 purchases");
    await expect.poll(async () => (await (await page.request.get(SERVER + "/api/comments/" + number)).json()).pictures.length).toBe(canEncodeWebp ? 2 : 0);
    if (!canEncodeWebp) await expect(widget(page, ".notice .notice-text")).toContainText("without its pictures");
    const saved = await (await page.request.get(SERVER + "/api/comments/" + number)).json();
    expect(saved).toMatchObject({ environment: "demo", commit: null, text: "Make this button more prominent", anchor: { pp_id: null, accessible_name: "Buy now" }, code_location: { source: "none" } });
    expect(saved.author.name).toBe(OWNER.name);
    await page.reload();
    await expect(widget(page, ".pins-button")).toBeVisible();
    await widget(page, ".pins-button").click();
    await expect(widget(page, ".pin")).toHaveCount(1);
    await page.goto(SERVER + "/inbox/projects/shop/comments");
    await expect(page.getByText("Make this button more prominent", { exact: true })).toBeVisible();
  });

  test("reviews dynamically rendered React content after SPA navigation", async ({ page }) => {
    await signedIn(page);
    await ready(page, "/spa");
    await page.getByRole("link", { name: "Products" }).click();
    await expect(page).toHaveURL(SITE + "/spa/products");
    await page.getByRole("button", { name: "Add a product" }).click();
    const number = await comment(page, "Review this product", "Change this product card");
    const saved = await (await page.request.get(SERVER + "/api/comments/" + number)).json();
    expect(saved.page.url).toBe(SITE + "/spa/products");
    expect(saved.anchor.pp_id).toBeNull();
    expect(saved.commit).toBeNull();
    expect(await page.locator("[data-pp]").count()).toBe(0);
  });

  test("clears an invalid launch and offers a way back to ordinary browsing", async ({ page }) => {
    await page.goto(SITE + "/?page=2&pp=review#pp_review=" + "a".repeat(43));
    const dismiss = page.getByRole("button", { name: /Review couldn’t start/ });
    await expect(dismiss).toBeVisible();
    await expect(page).toHaveURL(SITE + "/?page=2");
    expect(await page.evaluate(() => sessionStorage.getItem("pp:shop:signin"))).toBeNull();
    const reloaded = page.waitForEvent("load");
    await dismiss.click();
    await reloaded;
    expect(await page.evaluate(() => window.__pinpoint)).toBeUndefined();
  });

  test("starts a tab from the dashboard, sends feedback and ends only that review", async ({ page, context }) => {
    await signedIn(page);
    await page.goto(SERVER + "/inbox/projects/shop/comments");
    const opened = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Start Review for Shop" }).click();
    const review = await opened;
    await expect(review).toHaveURL(SITE + "/");
    await expect(widget(review, ".pins-button")).toBeVisible();
    const token = await review.evaluate(() => JSON.parse(sessionStorage.getItem("pp:shop:signin")!).token);
    expect(token).toMatch(/^ppw_/);
    expect(context.pages()).toHaveLength(2);
    const number = await comment(review, "Buy now", "Review from the dashboard");
    const saved = await (await page.request.get(SERVER + "/api/comments/" + number)).json();
    expect(saved).toMatchObject({ author: { name: OWNER.name }, page: { url: SITE + "/" } });
    await review.reload();
    await expect(widget(review, ".pins-button")).toBeVisible();
    const ordinary = await context.newPage();
    await ordinary.goto(SITE);
    expect(await ordinary.evaluate(() => window.__pinpoint)).toBeUndefined();
    await ordinary.close();
    const reloaded = review.waitForEvent("load");
    await review.getByRole("button", { name: "End Review" }).click();
    await reloaded;
    expect(await review.evaluate(() => window.__pinpoint)).toBeUndefined();
    expect(await review.evaluate(() => sessionStorage.getItem("pp:shop:signin"))).toBeNull();
    const revoked = await page.request.get(SERVER + "/api/projects/shop", { headers: { Origin: SITE, Authorization: "Bearer " + token } });
    expect(revoked.status()).toBe(401);
    expect((await page.request.get(SERVER + "/api/projects/shop")).ok()).toBe(true);
  });
});
