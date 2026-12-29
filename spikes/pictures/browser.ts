// Picture spike: one Chrome for a whole run. With "sign-in:<url>" as the session argument, a
// visible Chrome opens on that page, the user signs in by hand, and the run then uses that same
// browser and its live cookies. Apps that replace their sign-in cookie on every use (as the real app does)
// break when a saved session is handed between browsers: one renewal whose new cookie is not
// saved, and the server refuses the old one. One browser keeps the current cookie by itself.
// Without a session argument, a hidden Chrome opens signed out.
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";

export type Run = { browser: Browser; context: BrowserContext; signedIn: boolean; shared: boolean };

export async function openRun(session: string | undefined, viewport: { width: number; height: number }): Promise<Run> {
  if (!session) {
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    return { browser, context: await browser.newContext({ viewport }), signedIn: false, shared: false };
  }
  if (session.startsWith("cdp:")) {
    // The Chrome that keep-browser.ts keeps open, already signed in: use its live session.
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

// Prints every sign-in request and its answer, so a lost session shows its cause, and stops the
// run when the app's session renewal is refused: every page after that would be signed out.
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

// Never close a tab or leave a page while a sign-in request is in flight: the server may already
// have replaced the cookie, and a tab closed before the answer arrives loses the new one; the next
// tab then sends the old cookie and is refused (409, then 401). This caused every lost session.
export async function signInQuiet(page: Page) {
  for (let i = 0; i < 300 && inFlight.size; i++) await page.waitForTimeout(100);
}

// SIGNED_IN_SELECTOR: something a signed-in page shows once the app has started (its first screen
// is a plain logo while it checks the session). Waits up to a minute for it; false means the page
// looks unlike the others or the session is gone: the caller saves a screenshot and says so.
export async function looksSignedIn(page: Page) {
  const sel = process.env.SIGNED_IN_SELECTOR;
  if (!sel) return true;
  return page.waitForSelector(sel, { timeout: 60_000 }).then(() => true, () => false);
}
