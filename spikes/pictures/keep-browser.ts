// Picture spike: opens one visible Chrome that stays open, so a whole spike needs one sign-in.
// It fills the email and password from PP_EMAIL and PP_PASSWORD when they are set (never printed,
// never written anywhere); the person then only types what a script must not do for them, such as
// an authenticator code. Other scripts connect to this Chrome with "cdp:<port>" and use its live
// session; the app's sign-in cookie stays current inside the browser.
//
// Usage, from the repo root (stop it with Ctrl+C or by closing the window):
//   PP_EMAIL=... PP_PASSWORD=... node --import tsx spikes/pictures/keep-browser.ts <sign-in page url> <port> <profile folder>
import { chromium } from "@playwright/test";

const [url, port, profile] = process.argv.slice(2);
if (!url || !port || !profile) throw new Error("usage: keep-browser.ts <sign-in page url> <port> <profile folder>");

const context = await chromium.launchPersistentContext(profile, {
  channel: "chrome",
  headless: false,
  viewport: null,
  args: [`--remote-debugging-port=${port}`, "--window-size=1500,1000"],
});
const page = context.pages()[0] ?? (await context.newPage());
await page.goto(url);

// Fill what the sign-in form shows, one screen at a time (an email-first form shows the password
// box after Enter), until the address leaves the sign-in page or a code is asked for.
const email = process.env.PP_EMAIL, password = process.env.PP_PASSWORD;
if (email && password) {
  for (let round = 0; round < 3; round++) {
    await page.waitForTimeout(800);
    if (!page.url().includes("login")) break;
    // Found by its label first, as a person finds it; then by the usual field types.
    const byLabel = page.getByLabel(/e-?mail/i).first();
    const emailBox = (await byLabel.count()) && (await byLabel.isVisible())
      ? await byLabel.elementHandle()
      : await page.$('input[type="email"]:visible, input[name="email"]:visible, input[autocomplete="username"]:visible');
    const passwordBox = await page.$('input[type="password"]:visible');
    if (emailBox && !(await emailBox.inputValue())) await emailBox.fill(email);
    if (passwordBox) {
      await passwordBox.fill(password);
      await passwordBox.press("Enter");
      break;
    }
    if (emailBox) await emailBox.press("Enter");
  }
  console.log("Email and password filled. Type the code from your authenticator in the window, if asked.");
} else {
  console.log("Sign in in the window.");
}
await page.waitForURL((address) => !address.pathname.includes("login"), { timeout: 10 * 60_000 });
console.log(`Signed in at ${page.url()}. Chrome stays open on port ${port}; other scripts use "cdp:${port}".`);
await new Promise(() => {}); // keep running until stopped
