import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";

export type Run = { browser: Browser; context: BrowserContext; signedIn: boolean; shared: boolean };

export async function openRun(session: string | undefined, viewport: { width: number; height: number }): Promise<Run> {
  if (!session) {
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    return { browser, context: await browser.newContext({ viewport }), signedIn: false, shared: false };
  }
  if (session.startsWith("cdp:")) {
    const browser = await chromium.connectOverCDP(`http://localhost:${session.slice(4)}`);
    const context = browser.contexts()[0];
    if (!context) throw new Error("the kept Chrome has no window open");
    markSignedIn();
    return { browser, context, signedIn: true, shared: true };
  }
  if (!session.startsWith("sign-in:")) throw new Error('the session argument is "sign-in:<sign-in page url>" or "cdp:<port>"');
  const browser = await chromium.launch({ channel: "chrome", headless: false });
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  logSignIn(page);
  await page.goto(session.slice("sign-in:".length));
  console.log("Sign in in the Chrome window. Waiting up to 5 minutes...");
  await page.waitForURL((address) => !address.pathname.includes("login"), { timeout: 5 * 60_000 });
  await page.waitForLoadState("load");
  console.log(`Signed in at ${page.url()}.`);
  await page.close();
  markSignedIn();
  return { browser, context, signedIn: true, shared: false };
}

export function logSignIn(page: Page) {
  page.on("request", (r) => r.url().includes("/auth/") && inFlight.add(r));
  page.on("requestfinished", (r) => inFlight.delete(r));
  page.on("requestfailed", (r) => inFlight.delete(r));
  page.on("response", (r) => {
    if (!r.url().includes("/auth/")) return;
    const where = new URL(r.url()).pathname;
    console.log(`  [sign-in] ${r.request().method()} ${where} -> ${r.status()}`);
    if (where.endsWith("/auth/refresh") && r.status() !== 200 && signedInOnce) refused = `${where} answered ${r.status()}`;
  });
  page.on("requestfailed", (r) => r.url().includes("/auth/") && console.log(`  [sign-in] ${new URL(r.url()).pathname} FAILED ${r.failure()?.errorText}`));
}
const inFlight = new Set<unknown>();
let signedInOnce = false;
let refused = "";
export function markSignedIn() { signedInOnce = true; }
export function sessionRefused() { return refused; }

export async function signInQuiet(page: Page) {
  for (let i = 0; i < 300 && inFlight.size; i++) await page.waitForTimeout(100);
}

export async function looksSignedIn(page: Page) {
  const sel = process.env.SIGNED_IN_SELECTOR;
  if (!sel) return true;
  return page.waitForSelector(sel, { timeout: 60_000 }).then(() => true, () => false);
}
