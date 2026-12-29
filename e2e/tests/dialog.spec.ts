// The app's dialog stays open while a reviewer comments on it (design.md 6.1, D-032), and choosing
// a button in comment mode does not press it.
import { expect, test } from "@playwright/test";
import { choose, openWithPinpoint, saved, send, widget } from "./pinpoint";

test("a comment made inside the app's dialog leaves the dialog open, and choosing a button does not press it", async ({ page }) => {
  await openWithPinpoint(page, "/products");
  const add = page.getByRole("button", { name: "Add product" });
  const title = page.getByText("Add a product", { exact: true });
  await choose(page, add);
  await expect(title).toBeHidden(); // chosen, not pressed

  await page.keyboard.press("Escape"); // let go
  await widget(page, ".toolbar .button.main").click(); // leave comment mode to use the page
  await add.click();
  await expect(title).toBeVisible();
  // Back into comment mode with the dialog open, by clicking Pinpoint's corner button (leaving
  // comment mode folded the bar into it): a click outside the dialog, which closes it unless the
  // event shield keeps the click from the app (D-032).
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
  await expect(title).toBeVisible();
  await choose(page, title);
  await page.keyboard.press("Enter");
  await widget(page, "form.form textarea").click();
  await widget(page, "form.form textarea").pressSequentially("e2e: ");
  await expect(title).toBeVisible(); // typing in Pinpoint does not close the dialog
  const number = await send(page, "e2e: say what a product needs before it can be added.");
  await expect(title).toBeVisible();
  const comment = await saved(number, 2);
  expect(comment.plain_name).toMatch(/Add a product/);
});
