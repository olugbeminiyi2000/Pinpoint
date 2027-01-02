import { expect, test } from "@playwright/test";
import { openWithPinpoint, saved, send, widget } from "./pinpoint";

test("words highlighted outside comment mode get their own comment, without the whole screen", async ({ page }) => {
  await openWithPinpoint(page, "/");
  await widget(page, ".toolbar .button.main").click();
  const pins = widget(page, ".pins-button");
  if (await pins.isVisible()) {
    await pins.click();
    await widget(page, ".pins-panel label").filter({ hasText: "Pins on the page" }).locator("input").uncheck();
    await widget(page, '.pins-panel .pins-head [aria-label="Close"]').click();
    await expect(widget(page, ".pin")).toHaveCount(0);
  }
  const line = page.getByText("How the shop did in November 2026.");
  const box = (await line.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + Math.min(150, box.width - 2), box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await widget(page, ".chip button").click();
  await expect(widget(page, "form.form .where")).toContainText("the words");
  const number = await send(page, "e2e: say which shop.", { wholeScreen: false });
  const comment = await saved(number, 1);
  expect(comment.anchor.words?.exact).toMatch(/^How the shop/);
  expect(comment.pictures.map((p) => p.kind)).toEqual(["close_up"]);
});

test("a drag in comment mode marks an area, saved as a place inside the part it covers", async ({ page }) => {
  await openWithPinpoint(page, "/");
  const card = page.getByText("Revenue", { exact: true }).first();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + box.height + 30, { steps: 8 });
  await page.mouse.up();
  await expect(widget(page, ".outline.area")).toBeVisible();
  await widget(page, '.menu-item[data-kind="note"]').click();
  const number = await send(page, "e2e: this corner of the card.");
  const comment = await saved(number, 2);
  expect(comment.kind).toBe("note");
  expect(comment.anchor.area).toMatchObject({ w: expect.any(Number), h: expect.any(Number) });
  expect(comment.anchor.area!.w).toBeGreaterThan(40);
});
