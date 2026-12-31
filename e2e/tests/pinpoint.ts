// What every whole-flow test does with Pinpoint on the sample app: open it, choose a part of the
// page, write and send a comment, and read back what the server saved.
import { expect, type Locator, type Page } from "@playwright/test";
import { commentSchema, type Comment } from "@pinpointjs/shared";
import { APP, SERVER } from "../playwright.config";

export { APP, SERVER };

// Pinpoint's own parts, inside its Shadow DOM (Playwright's locators reach into open shadow roots).
export const widget = (page: Page, selector: string): Locator => page.locator(`pinpoint-widget ${selector}`);

// Errors Next.js's dev server reports on its own when the machine is slow: seen on a page opened
// without Pinpoint and without any click (21 Dec 2026), so they say nothing about Pinpoint.
const NEXT_DEV_SLOW = [/Router action dispatched before initialization/];

// Errors the page itself reports: none may come from Pinpoint, or from the app because of Pinpoint.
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

// Waits until the app has started: the page and its scripts have loaded and gone quiet, and React
// has taken over the page the server sent (every stamped part carries React's link to its tree).
// React links the parts while it draws, before the app's start-up code has run, so the link alone
// is not enough: a link clicked then makes Next.js report "Router action dispatched before
// initialization". Before React's links, a part chosen has no chain yet (fiber_found false). On a
// busy machine all this takes several seconds.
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

// Opens a page of the sample app with Pinpoint woken (`?pp=1`), the bar open and comment mode on.
export async function openWithPinpoint(page: Page, pathname = "/"): Promise<void> {
  await page.goto(`${APP}${pathname}${pathname.includes("?") ? "&" : "?"}pp=1`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
}

// Clicks the middle of a part of the page while in comment mode: it is chosen, the blue box stays.
export async function choose(page: Page, target: Locator): Promise<string> {
  const box = await target.boundingBox();
  if (!box) throw new Error("The part to choose is not on screen.");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(widget(page, ".outline.locked")).toBeVisible();
  return (await widget(page, ".label .name").textContent())?.trim() ?? "";
}

// Writes the comment in the open form and sends it; gives the number it was saved as.
export async function send(page: Page, text: string, { wholeScreen = true } = {}): Promise<string> {
  const form = widget(page, "form.form");
  await expect(form).toBeVisible();
  await form.locator("textarea").fill(text);
  if (!wholeScreen) await form.locator(".check input").uncheck();
  await form.locator("button[type=submit]").click();
  const notice = widget(page, ".notice .notice-text");
  await expect(notice).toHaveText(/^Sent as /, { timeout: 30_000 });
  // Only the number: the notice may go on ("Sent as SAMPLE-3, without a picture").
  return /^Sent as ([A-Z][A-Z0-9]*-\d+)/.exec((await notice.textContent()) ?? "")?.[1] ?? "";
}

// The comment as the server saved it, once its pictures have arrived (they go after the comment).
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
