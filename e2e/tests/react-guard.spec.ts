// The React guard (design.md 20): Pinpoint reads React's own tree through `__reactFiber$`, which
// is not an official React API. The sample app runs on the React and Next.js versions Pinpoint is checked against;
// when an update to either changes what Pinpoint reads, these tests fail loudly, before a
// reviewer finds comments that no longer say where they were made.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { APP, choose, openWithPinpoint, saved, send } from "./pinpoint";

// The versions Pinpoint is checked against. To check against your own app instead, set
// PINPOINT_TEST_HOST_APP to its folder: its package.json is only read, never changed.
const CHECKED = { next: "16.3.6", react: "19.2.8", "react-dom": "19.2.8" };
const PACKAGES = Object.keys(CHECKED) as (keyof typeof CHECKED)[];

const sampleRequire = createRequire(fileURLToPath(new URL("../../apps/sample/package.json", import.meta.url)));
const installed = (name: string): string => (sampleRequire(`${name}/package.json`) as { version: string }).version;

function targetVersions(): Record<string, string> {
  const app = process.env.PINPOINT_TEST_HOST_APP;
  if (!app) return CHECKED;
  try {
    const raw = readFileSync(path.join(app, "package.json"), "utf8");
    const pinned = (JSON.parse(raw) as { dependencies: Record<string, string> }).dependencies;
    return Object.fromEntries(PACKAGES.map((name) => [name, pinned[name]!.replace(/^[\^~]/, "")]));
  } catch {
    return CHECKED;
  }
}

test("the sample app runs on the React and Next.js Pinpoint is checked against", () => {
  const target = targetVersions();
  for (const name of PACKAGES) {
    expect(installed(name), `${name} in apps/sample differs from ${target[name]}: set apps/sample to it, npm install, and run these tests`).toBe(target[name]);
  }
});

test("React still keeps its tree on the page's parts where Pinpoint reads it", async ({ page }) => {
  // Opened without the ready wait of openWithPinpoint, which would hide this check's own message.
  await page.goto(`${APP}/?pp=1`, { waitUntil: "domcontentloaded" });
  const count = () =>
    page.evaluate(() => {
      const stamped = [...document.querySelectorAll("[data-pp]")];
      const withFiber = stamped.filter((el) => Object.keys(el).some((key) => key.startsWith("__reactFiber$")));
      return { stamped: stamped.length, withoutFiber: stamped.length - withFiber.length };
    });
  expect((await count()).stamped, "no part of the page is stamped: start the sample with npm run dev:pinpoint").toBeGreaterThan(50);
  // React links its tree to the server-made page part by part as it takes the page over; once it
  // is done, every stamped part must carry the link.
  await expect
    .poll(async () => (await count()).withoutFiber, {
      timeout: 20_000,
      message: "React no longer puts __reactFiber$ on the parts it draws: Pinpoint cannot read where things are used (read-chain.ts)",
    })
    .toBe(0);
});

test("a comment still carries where the part is used and which components made it", async ({ page }) => {
  await openWithPinpoint(page, "/");
  await choose(page, page.getByText("$21,200", { exact: true }).first());
  await page.keyboard.press("Enter");
  const comment = await saved(await send(page, "e2e: React guard."), 2);
  expect(comment.anchor.fiber_found, "React's tree was not found from the chosen part (read-chain.ts fiberOf)").toBe(true);
  expect(comment.anchor.usage_chain.length, "the chain of places the part is used is empty: React's fiber links changed (read-chain.ts)").toBeGreaterThan(0);
  expect(comment.anchor.owners ?? [], "no components that made it: React's _debugOwner changed (read-owners.ts)").toEqual(
    expect.arrayContaining(["FigureCard", "DashboardPage"]),
  );
});
