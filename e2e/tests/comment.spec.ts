// Choose a part of the page and comment on it: the whole way from the sample app to the saved
// comment (design.md 20, "pick an element and comment").
import { expect, test } from "@playwright/test";
import { APP, choose, openWithPinpoint, pageErrors, saved, send, SERVER, widget } from "./pinpoint";

test("a comment on a chosen part is saved with its place in the code, its pictures and the page", async ({ page, context }) => {
  const errors = pageErrors(page);
  await openWithPinpoint(page, "/");

  // The figure on a card: drawn by the app's own FigureCard, used by the dashboard page.
  const figure = page.getByText("$21,200", { exact: true }).first();
  const name = await choose(page, figure);
  expect(name).toBe("Text: $21,200");

  // The right-click menu offers the four kinds; Bug opens the form with Bug chosen.
  const box = (await figure.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
  await widget(page, '.menu-item[data-kind="bug"]').click();
  await expect(widget(page, "form.form .kinds button[aria-pressed=true]")).toHaveText("Bug");
  const number = await send(page, "e2e: the revenue figure has no month beside it.");

  const comment = await saved(number, 2);
  expect(comment).toMatchObject({
    kind: "bug",
    text: "e2e: the revenue figure has no month beside it.",
    environment: "local",
    plain_name: "Text: $21,200",
    page: { url: `${APP}/?pp=1`, title: expect.any(String) },
  });
  // Local mode: the place in the code comes straight from the readable ids (design.md 15).
  expect(comment.code_location.source).toBe("readable");
  expect(comment.code_location.leading?.file).toMatch(/^src\/.+\.tsx$/);
  expect(comment.code_location.drawn_at?.file).toBe("src/dashboard/components/figure-card.tsx");
  expect(comment.anchor.fiber_found).toBe(true);
  expect(comment.anchor.owners).toEqual(expect.arrayContaining(["FigureCard"]));
  expect(comment.pictures.map((p) => p.kind).sort()).toEqual(["close_up", "screen"]);

  // "See what was saved" opens the saved comment, which shows the text and both pictures.
  const [savedPage] = await Promise.all([context.waitForEvent("page"), widget(page, ".notice-link").click()]);
  await expect(savedPage.locator("h1")).toHaveText(number);
  await expect(savedPage.locator(".text-block")).toHaveText("e2e: the revenue figure has no month beside it.");
  await expect(savedPage.locator(".picture img")).toHaveCount(2);
  for (const img of await savedPage.locator(".picture img").all()) {
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  }
  expect(savedPage.url()).toBe(`${SERVER}/saved/sample/${number}`);
  expect(errors).toEqual([]);
});

test("Enter comments at once as a change, and Esc lets go of the choice and then leaves comment mode", async ({ page }) => {
  await openWithPinpoint(page, "/");
  await choose(page, page.getByRole("heading", { name: "Dashboard" }));
  await page.keyboard.press("Enter");
  await expect(widget(page, "form.form .kinds button[aria-pressed=true]")).toHaveText("Change");
  await widget(page, "form.form textarea").press("Escape");
  await expect(widget(page, "form.form")).toHaveCount(0);
  await expect(widget(page, ".outline.locked")).toBeVisible(); // closing the form keeps the choice
  await page.keyboard.press("Escape");
  await expect(widget(page, ".outline.locked")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(widget(page, ".toolbar")).toHaveCount(0);
  await expect(widget(page, ".fold-button")).toBeVisible();
});
