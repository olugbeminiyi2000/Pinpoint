// A part chosen before React has taken over the page still gets its chain (D-073). The app's
// dialog and menu library is held back, so React cannot take the page over, while Pinpoint (which
// does not need it) starts as usual; the library is let through only after the comment is sent.
import { expect, test, type Route } from "@playwright/test";
import { APP, choose, saved, send, widget } from "./pinpoint";

test("a part chosen before React takes over the page is saved with its chain", async ({ page }) => {
  const held: Route[] = [];
  let holding = true;
  await page.route(/%40base-ui/, (route) => (holding ? held.push(route) : route.continue()));
  await page.goto(`${APP}/?pp=1`, { waitUntil: "domcontentloaded" });
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
  expect(held.length, "the library was not held: the test proves nothing").toBeGreaterThan(0);

  const figure = page.getByText("$21,200", { exact: true }).first();
  await choose(page, figure);
  const reactIn = () => figure.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactFiber$")));
  expect(await reactIn(), "React took the page over already: the test proves nothing").toBe(false);
  await page.keyboard.press("Enter");

  // Sent while React is still waiting; let through a moment later, inside the widget's wait.
  const sending = send(page, "e2e: chosen before React took over.");
  await expect(widget(page, ".notice")).toBeVisible();
  expect(await reactIn()).toBe(false);
  holding = false;
  await Promise.all(held.map((route) => route.continue()));
  const comment = await saved(await sending, 2);
  expect(comment.anchor.fiber_found).toBe(true);
  expect(comment.anchor.usage_chain.length).toBeGreaterThan(0);
  expect(comment.anchor.owners).toEqual(expect.arrayContaining(["FigureCard"]));
});
