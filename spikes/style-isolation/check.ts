// Style-isolation spike: checks the test widget on a blank page and on the hostile test page,
// with every protection on and with each one off in turn, so each check is shown failing.
// Usage, from the repo root, with serve.ts running:
//   node --import tsx spikes/style-isolation/check.ts <out folder> [variant ...]
//
// Checks, all with real mouse clicks and key presses:
//   look      The open widget, pictured by Chrome, compared pixel by pixel with the same widget on
//             a blank page (a pixel differs if a colour channel is off by more than 40 of 255).
//   app       Every computed style of every app element, with the widget and without it: the
//             number of elements whose styles differ (0 means the widget changed nothing).
//   overlays  For each of the app's dialogs and menus, opened first: is the widget on top (the
//             browser's own hit test at the Comment button finds the widget), can a comment be
//             typed, does the app's dialog stay open through clicking, typing and Esc, and can
//             something inside the dialog be picked without pressing it.
//   fonts     Inter and JetBrains Mono load from Pinpoint's server; the clear-letter option
//             changes the letters; with the fonts blocked, the system font takes over.
import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const widget = fs.readFileSync(path.join(here, "widget.js"), "utf8");
const outDir = process.argv[2];
if (!outDir) throw new Error("usage: check.ts <out folder> [variant ...]");
fs.mkdirSync(outDir, { recursive: true });

const APP = "http://localhost:3470", FONTS = "http://localhost:3471/fonts";
const off = { shadow: false, reset: false, ownVars: false, topLayer: false, underHtml: false, shield: false, inertGuard: false, intoModal: false, intoPopover: false, fonts: false };
const allVariants: [string, Record<string, unknown>][] = [
  ["full", {}],
  ["no-shadow", { shadow: false }],
  ["no-reset", { reset: false }],
  ["no-own-vars", { ownVars: false }],
  ["no-top-layer", { topLayer: false }],
  ["hint-popover", { popoverType: "hint" }],
  ["under-body", { underHtml: false }],
  ["no-shield", { shield: false }],
  ["no-inert-guard", { inertGuard: false }],
  ["under-body-no-inert-guard", { underHtml: false, inertGuard: false }],
  ["no-into-modal", { intoModal: false }],
  ["no-into-popover", { intoPopover: false }],
  ["naive", off],
];
const wanted = process.argv.slice(3);
const variants = wanted.length ? allVariants.filter(([n]) => wanted.includes(n)) : allVariants;

const overlays = [
  { name: "browser dialog", opener: "#open-native-dialog", action: "#native-action", key: "native-dialog" },
  { name: "browser popover", opener: "#open-popover", action: "#pop-action", key: "popover" },
  { name: "library dialog", opener: "#open-lib-dialog", action: "#lib-action", key: "lib-dialog" },
  { name: "library menu", opener: "#open-menu", action: "#menu-action", key: "menu" },
  { name: "top-layer toast", opener: "#open-toast", action: "#toast-action", key: "toast" },
];

// tsx adds a `__name` helper to named functions; functions sent into a page need it there too.
const nameHelper = "window.__name = (f) => f;";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const viewport = { width: 1280, height: 800 };

async function open(ctx: BrowserContext, url: string, opts: Record<string, unknown> | null): Promise<Page> {
  const page = await ctx.newPage();
  await page.addInitScript(nameHelper);
  if (opts) {
    await page.addInitScript(`window.__ppOptions = ${JSON.stringify({ fontBase: FONTS, ...opts })};`);
    await page.addInitScript(widget);
  }
  await page.goto(url);
  await page.waitForLoadState("load");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return page;
}

// The widget's parts, found inside its shadow root (or in the page, without one).
const partBox = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const host = (window as any).__ppHost as HTMLElement;
    const el = (host.shadowRoot || host).querySelector(s) as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }, sel);
const centre = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

async function clickPart(page: Page, sel: string) {
  const b = await partBox(page, sel);
  if (!b) throw new Error(`no ${sel}`);
  const c = centre(b);
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(200);
}

// Pixel comparison, done in a blank tab with canvases.
async function compare(a: Buffer, b: Buffer) {
  const page = await browser.newPage();
  await page.evaluate(nameHelper);
  const result = await page.evaluate(async ([x, y]) => {
    const load = (src: string) => new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const [ia, ib] = await Promise.all([load(x), load(y)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { sameSize: false, differs: 1, size: `${ia.width}x${ia.height} vs ${ib.width}x${ib.height}` };
    const px = (img: HTMLImageElement) => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d")!; g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const pa = px(ia), pb = px(ib);
    let n = 0;
    for (let i = 0; i < pa.length; i += 4) if (Math.max(Math.abs(pa[i]! - pb[i]!), Math.abs(pa[i + 1]! - pb[i + 1]!), Math.abs(pa[i + 2]! - pb[i + 2]!)) > 40) n++;
    return { sameSize: true, differs: n / (pa.length / 4), size: `${ia.width}x${ia.height}` };
  }, ["data:image/png;base64," + a.toString("base64"), "data:image/png;base64," + b.toString("base64")]);
  await page.close();
  return result;
}

// Every computed style of every element that is not the widget's.
const fingerprint = (page: Page) =>
  page.evaluate(() => {
    const host = (window as any).__ppHost as HTMLElement | undefined;
    const out: string[] = [];
    for (const el of document.querySelectorAll("*")) {
      if (host && (el === host || host.contains(el))) continue;
      const cs = getComputedStyle(el);
      // Sorted: the browser lists style variables in no fixed order.
      out.push(el.tagName + "|" + [...cs].sort().map((p) => p + ":" + cs.getPropertyValue(p)).join(";"));
    }
    return out;
  });
function fingerprintDiff(a: string[], b: string[]) {
  if (a.length !== b.length) return { changed: Math.abs(a.length - b.length), example: `element count ${a.length} vs ${b.length}` };
  let changed = 0, example = "";
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) {
    changed++;
    if (!example) {
      const pa = a[i]!.split(";"), pb = b[i]!.split(";");
      const props = pa.filter((p, j) => p !== pb[j]).slice(0, 3).map((p) => p.split(":")[0]);
      example = `${a[i]!.split("|")[0]}: ${props.join(", ")}`;
    }
  }
  return { changed, example };
}

async function look(ctx: BrowserContext, url: string, opts: Record<string, unknown>, file: string) {
  const page = await open(ctx, url, opts);
  await clickPart(page, '[data-pp="comment"]');
  await page.waitForTimeout(300);
  // Only the widget's solid parts are compared: the inside of the comment box and of the toolbar,
  // 12 px in from their edges, away from rounded corners and shadows where the page shows through.
  const shots: Buffer[] = [];
  for (const part of [".panel", ".bar"]) {
    const box = await partBox(page, part);
    const clip = { x: Math.ceil(box!.x) + 12, y: Math.ceil(box!.y) + 12, width: Math.floor(box!.width) - 24, height: Math.floor(box!.height) - 24 };
    const shot = await page.screenshot({ clip });
    fs.writeFileSync(path.join(outDir, file.replace(".png", `${part.replace(".", "-")}.png`)), shot);
    shots.push(shot);
  }
  await page.close();
  return shots;
}

async function overlayCheck(ctx: BrowserContext, opts: Record<string, unknown>, ov: (typeof overlays)[number]) {
  const isOpen = (page: Page) => page.evaluate((k) => (window as any).__app[k](), ov.key);
  const host = (page: Page) => page.evaluate(() => (window as any).__ppHost as HTMLElement);
  void host;
  const r: Record<string, unknown> = {};
  let page = await open(ctx, APP, opts);
  await page.click(ov.opener);
  await page.waitForTimeout(300);
  r.openedOk = await isOpen(page);
  const b = await partBox(page, '[data-pp="comment"]');
  const c = centre(b!);
  r.onTop = await page.evaluate(({ x, y }) => {
    const h = (window as any).__ppHost as HTMLElement;
    const el = document.elementFromPoint(x, y);
    return !!el && (el === h || h.contains(el));
  }, c);
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(250);
  await page.keyboard.type("hello");
  await page.waitForTimeout(150);
  r.typed = await page.evaluate(() => {
    const h = (window as any).__ppHost as HTMLElement;
    return ((h.shadowRoot || h).querySelector('[data-pp="text"]') as HTMLTextAreaElement).value;
  });
  r.openAfterTyping = await isOpen(page);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  r.openAfterEsc = await isOpen(page);
  await page.close();

  page = await open(ctx, APP, opts);
  await page.click(ov.opener);
  await page.waitForTimeout(300);
  await clickPart(page, '[data-pp="pick"]');
  // A failed step is a failed check, not a crash: e.g. a missed click that closed the app's dialog.
  const target = await page.locator(ov.action).boundingBox({ timeout: 3000 }).catch(() => null);
  if (target) {
    const t = centre(target);
    await page.mouse.move(t.x, t.y);
    await page.waitForTimeout(100);
    await page.mouse.click(t.x, t.y);
    await page.waitForTimeout(250);
  }
  r.picked = await page.evaluate(() => (window as any).__ppState.picked);
  r.pressedByPick = await page.evaluate((a) => (window as any).__appLog.includes(a.slice(1)), ov.action);
  r.openAfterPick = await isOpen(page);
  r.appLog = await page.evaluate(() => (window as any).__appLog.join(" "));
  await page.close();
  r.pass = r.openedOk && r.onTop && r.typed === "hello" && r.openAfterTyping && r.openAfterEsc && r.picked === ov.action.slice(1) && !r.pressedByPick && r.openAfterPick;
  return r;
}

async function fonts(ctx: BrowserContext, opts: Record<string, unknown>) {
  const page = await open(ctx, APP, opts);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const h = (window as any).__ppHost as HTMLElement;
    const root = (h.shadowRoot || h).querySelector(".root")!;
    const width = (text: string, css: string) => {
      const s = document.createElement("span");
      s.textContent = text;
      s.style.cssText = css + ";white-space:pre;position:absolute";
      root.append(s);
      const w = s.getBoundingClientRect().width;
      s.remove();
      return Math.round(w * 100) / 100;
    };
    const sample = "Ill1 O0 Pinpoint";
    return {
      state: (window as any).__ppState,
      inter: width(sample, 'font:14px "Pinpoint Inter", system-ui'),
      system: width(sample, "font:14px system-ui"),
      clearL: width("llllllll", 'font:14px "Pinpoint Inter", system-ui;font-feature-settings:"cv05"'),
      plainL: width("llllllll", 'font:14px "Pinpoint Inter", system-ui;font-feature-settings:normal'),
      mono: width(sample, 'font:12px "Pinpoint Mono", monospace'),
      sysMono: width(sample, "font:12px monospace"),
    };
  });
  await page.close();
  return r;
}

const ref = await (async () => {
  const ctx = await browser.newContext({ viewport });
  const shot = await look(ctx, APP + "/blank", {}, "reference-blank-full.png");
  await ctx.close();
  return shot;
})();
const appBaseline = await (async () => {
  const ctx = await browser.newContext({ viewport });
  const page = await open(ctx, APP, null);
  const fp = await fingerprint(page);
  await page.close();
  await ctx.close();
  return fp;
})();

const summary: Record<string, unknown>[] = [];
for (const [name, opts] of variants) {
  const ctx = await browser.newContext({ viewport });
  const row: Record<string, unknown> = { variant: name };
  const blankShot = await look(ctx, APP + "/blank", opts, `${name}-blank.png`);
  const testShot = await look(ctx, APP, opts, `${name}-test.png`);
  const lookAll = async (shots: Buffer[]) => {
    const parts = await Promise.all(shots.map((s, i) => compare(ref[i]!, s)));
    return parts.every((p) => p.sameSize) ? { sameSize: true, differs: Math.max(...parts.map((p) => p.differs)) } : { sameSize: false, differs: 1 };
  };
  row.lookBlank = await lookAll(blankShot);
  row.lookTest = await lookAll(testShot);

  const page = await open(ctx, APP, opts);
  const idle = fingerprintDiff(appBaseline, await fingerprint(page));
  await clickPart(page, '[data-pp="comment"]');
  await page.keyboard.type("hello");
  const active = fingerprintDiff(appBaseline, await fingerprint(page));
  await page.close();
  row.app = { idle, active };

  row.overlays = {} as Record<string, unknown>;
  for (const ov of overlays) (row.overlays as Record<string, unknown>)[ov.name] = await overlayCheck(ctx, opts, ov);
  if (name === "full") {
    row.fonts = await fonts(ctx, opts);
    const blocked = await browser.newContext({ viewport });
    await blocked.route("**/fonts/**", (r) => r.abort());
    row.fontsBlocked = await fonts(blocked, opts);
    await blocked.close();
  }
  await ctx.close();
  summary.push(row);

  const pct = (x: { differs: number; sameSize: boolean }) => (x.sameSize ? (x.differs * 100).toFixed(2) + "%" : "size differs");
  console.log(`\n== ${name}`);
  console.log(`  look: blank ${pct(row.lookBlank as never)}, hostile page ${pct(row.lookTest as never)}`);
  console.log(`  app changed: ${idle.changed} elements idle${idle.example ? ` (${idle.example})` : ""}, ${active.changed} while commenting${active.example ? ` (${active.example})` : ""}`);
  for (const [ovName, r] of Object.entries(row.overlays as Record<string, Record<string, unknown>>)) {
    const fails = ["openedOk", "onTop", "openAfterTyping", "openAfterEsc", "openAfterPick"].filter((k) => !r[k]);
    if (r.typed !== "hello") fails.push(`typed "${r.typed}"`);
    if (r.picked !== overlays.find((o) => o.name === ovName)!.action.slice(1)) fails.push(`picked ${r.picked}`);
    if (r.pressedByPick) fails.push("pick pressed it");
    console.log(`  ${ovName.padEnd(16)} ${r.pass ? "pass" : "FAIL: " + fails.join(", ")}${r.pass ? "" : `   [app: ${r.appLog}]`}`);
  }
  if (row.fonts) console.log(`  fonts: ${JSON.stringify(row.fonts)}\n  fonts blocked: ${JSON.stringify(row.fontsBlocked)}`);
}
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(summary, null, 1));
await browser.close();
