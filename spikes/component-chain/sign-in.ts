// Component-chain spike: opens a visible Chrome on the scratch app's sign-in page. The user
// signs in by hand; once the address leaves the sign-in page, the session (cookies and storage)
// is saved to <state file> for probe.ts. No password passes through this script.
//
// Usage, from the repo root:
//   node --import tsx spikes/component-chain/sign-in.ts <sign-in url> <state file>
import { chromium } from "@playwright/test";

const [url, statePath] = process.argv.slice(2);
if (!url || !statePath) throw new Error("usage: sign-in.ts <sign-in url> <state file>");

const browser = await chromium.launch({ channel: "chrome", headless: false });
const context = await browser.newContext();
const page = await context.newPage();
// The app replaces its sign-in cookie each time it is used: save only once no sign-in request is
// in flight, or the saved cookie is one the server has already replaced.
const open = new Set<unknown>();
page.on("request", (r) => r.url().includes("/auth/") && open.add(r));
page.on("requestfinished", (r) => open.delete(r));
page.on("requestfailed", (r) => open.delete(r));
await page.goto(url);
console.log("Sign in in the Chrome window. Waiting up to 5 minutes...");
await page.waitForURL((address) => !address.pathname.includes("login"), { timeout: 5 * 60_000 });
await page.waitForLoadState("networkidle");
await page.waitForTimeout(2000);
for (let i = 0; i < 200 && open.size; i++) await page.waitForTimeout(100);
await context.storageState({ path: statePath });
console.log(`Signed in at ${page.url()}; session saved.`);
await browser.close();
