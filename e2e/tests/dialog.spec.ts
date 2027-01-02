import { expect, test } from "@playwright/test";
import { choose, openWithPinpoint, saved, send, widget } from "./pinpoint";

test("a comment made inside the app's dialog leaves the dialog open, and choosing a button does not press it", async ({ page }) => {
  await openWithPinpoint(page, "/products");
  const add = page.getByRole("button", { name: "Add product" });
  const title = page.getByText("Add a product", { exact: true });
  await choose(page, add);
  await expect(title).toBeHidden();

  await page.keyboard.press("Escape");
  await widget(page, ".toolbar .button.main").click();
  await add.click();
  await expect(title).toBeVisible();
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
  await expect(title).toBeVisible();
  await choose(page, title);
  await page.keyboard.press("Enter");
  await widget(page, "form.form textarea").click();
  await widget(page, "form.form textarea").pressSequentially("e2e: ");
  await expect(title).toBeVisible();
  const number = await send(page, "e2e: say what a product needs before it can be added.");
  await expect(title).toBeVisible();
  const comment = await saved(number, 2);
  expect(comment.plain_name).toMatch(/Add a product/);
});
