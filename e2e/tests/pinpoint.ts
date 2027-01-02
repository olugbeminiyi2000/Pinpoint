import { expect, type Locator, type Page } from "@playwright/test";
import { commentSchema, type Comment } from "@pinpointjs/shared";
import { APP, SERVER } from "../playwright.config";

export { APP, SERVER };

export const widget = (page: Page, selector: string): Locator => page.locator(`pinpoint-widget ${selector}`);

const NEXT_DEV_SLOW = [/Router action dispatched before initialization/];

export function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  const keep = (text: string) => {
    if (!NEXT_DEV_SLOW.some((known) => known.test(text))) errors.push(text);
  };
  page.on("pageerror", (error) => keep(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") keep(`console: ${message.text()}`);
  });
  return errors;
}

export async function appReady(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await page.waitForLoadState("networkidle");
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const stamped = [...document.querySelectorAll("[data-pp]")];
          return stamped.length > 0 && stamped.every((el) => Object.keys(el).some((key) => key.startsWith("__reactFiber$")));
        }),
      { timeout: 45_000, message: "React did not take over the page" },
    )
    .toBe(true);
}

export async function openWithPinpoint(page: Page, pathname = "/"): Promise<void> {
  await page.goto(`${APP}${pathname}${pathname.includes("?") ? "&" : "?"}pp=1`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
}

export async function choose(page: Page, target: Locator): Promise<string> {
  const box = await target.boundingBox();
  if (!box) throw new Error("The part to choose is not on screen.");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(widget(page, ".outline.locked")).toBeVisible();
  return (await widget(page, ".label .name").textContent())?.trim() ?? "";
}

export async function send(page: Page, text: string, { wholeScreen = true } = {}): Promise<string> {
  const form = widget(page, "form.form");
  await expect(form).toBeVisible();
  await form.locator("textarea").fill(text);
  if (!wholeScreen) await form.locator(".check input").uncheck();
  await form.locator("button[type=submit]").click();
  const notice = widget(page, ".notice .notice-text");
  await expect(notice).toHaveText(/^Sent as /, { timeout: 30_000 });
  return /^Sent as ([A-Z][A-Z0-9]*-\d+)/.exec((await notice.textContent()) ?? "")?.[1] ?? "";
}

export async function saved(number: string, pictures: number): Promise<Comment> {
  let comment: Comment | null = null;
  await expect
    .poll(
      async () => {
        const answer = await fetch(`${SERVER}/api/comments/${number}`);
        comment = answer.ok ? commentSchema.parse(await answer.json()) : null;
        return comment?.pictures.length ?? -1;
      },
      { timeout: 30_000, message: `the pictures of ${number}` },
    )
    .toBe(pictures);
  return comment!;
}
