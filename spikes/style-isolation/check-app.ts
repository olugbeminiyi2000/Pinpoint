import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { logSignIn, looksSignedIn, openRun, sessionRefused, signInQuiet } from "../pictures/browser.ts";

type Overlay = { name: string; open: string[]; isOpen: string; pick: string };
type Cases = { base: string; pages: { name: string; path: string; overlays: Overlay[] }[] };

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const widget = fs.readFileSync(path.join(here, "widget.js"), "utf8");
const [casesFile, outDir, session] = process.argv.slice(2);
if (!casesFile || !outDir || !session) throw new Error("usage: check-app.ts <cases.json> <out folder> cdp:<port>");
const cases = JSON.parse(fs.readFileSync(casesFile, "utf8")) as Cases;
fs.mkdirSync(outDir, { recursive: true });
const FONTS = "http://localhost:3471/fonts";
const nameHelper = "window.__name = (f) => f;";
const options = `window.__ppOptions = ${JSON.stringify({ fontBase: FONTS })};`;

const run = await openRun(session, { width: 1440, height: 900 });
const ctx = run.context;

async function open(url: string, withWidget: boolean) {
  const page = await ctx.newPage();
  logSignIn(page);
  const waiting = new Set<unknown>();
  page.on("request", (r) => { if (["fetch", "xhr"].includes(r.resourceType())) waiting.add(r); });
  page.on("requestfinished", (r) => waiting.delete(r));
  page.on("requestfailed", (r) => waiting.delete(r));
  await page.addInitScript(nameHelper);
  if (withWidget) { await page.addInitScript(options); await page.addInitScript(widget); }
  await page.goto(url);
  if (!(await looksSignedIn(page))) throw new Error(`not signed in at ${url}`);
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 120_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  const size = () => page.evaluate(() => `${document.getElementsByTagName("*").length}/${document.body.innerText.length}`);
  let last = await size();
  let settled = false;
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(1000);
    const now = await size();
    if (now === last && waiting.size === 0) { settled = true; break; }
    last = now;
  }
  if (!settled) console.log(`  (not settled after two minutes: ${waiting.size} requests still waiting)`);
  await page.evaluate(async (base) => {
    const f = new FontFace("Pinpoint Check Unused", `url(${base}/fonts/inter.woff2)`);
    document.fonts.add(f);
    await f.load().catch(() => {});
  }, "http://localhost:3471");
  await page.waitForTimeout(500);
  return page;
}
async function close(page: Page) {
  await signInQuiet(page);
  await page.close();
  if (sessionRefused()) throw new Error(`The session was refused (${sessionRefused()}); stopping.`);
}
const addWidget = async (page: Page) => {
  await page.evaluate(options);
  await page.evaluate(widget);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
};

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
  await page.waitForTimeout(250);
}

async function compare(a: Buffer, b: Buffer, skip: { x: number; y: number; width: number; height: number }[] = [], dpr = 1) {
  const page = await ctx.newPage();
  await page.goto("http://localhost:3470/blank");
  await page.evaluate(nameHelper);
  const r = await page.evaluate(async ([x, y, holes, scale]) => {
    const load = (src: string) => new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const [ia, ib] = await Promise.all([load(x as string), load(y as string)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { sameSize: false, differs: 1 };
    const px = (img: HTMLImageElement) => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d")!; g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const pa = px(ia), pb = px(ib), w = ia.width;
    const inHole = (i: number) => {
      const X = (i / 4) % w / (scale as number), Y = Math.floor(i / 4 / w) / (scale as number);
      return (holes as { x: number; y: number; width: number; height: number }[]).some((h) => X >= h.x && X < h.x + h.width && Y >= h.y && Y < h.y + h.height);
    };
    let n = 0, total = 0;
    for (let i = 0; i < pa.length; i += 4) {
      if (inHole(i)) continue;
      total++;
      if (Math.max(Math.abs(pa[i]! - pb[i]!), Math.abs(pa[i + 1]! - pb[i + 1]!), Math.abs(pa[i + 2]! - pb[i + 2]!)) > 40) n++;
    }
    return { sameSize: true, differs: n / total };
  }, ["data:image/png;base64," + a.toString("base64"), "data:image/png;base64," + b.toString("base64"), skip, dpr] as const);
  await page.close();
  return r;
}

type Print = Record<string, string>;
const fingerprint = (page: Page): Promise<Print> =>
  page.evaluate(() => {
    const host = (window as any).__ppHost as HTMLElement | undefined;
    const out: Record<string, string> = {};
    const walk = (el: Element, key: string) => {
      if (host && el === host) return;
      const cs = getComputedStyle(el);
      out[key] = [...cs].sort().map((p) => p + ":" + cs.getPropertyValue(p)).join(";");
      [...el.children].forEach((k, i) => walk(k, `${key}>${k.tagName.toLowerCase()}:${i}`));
    };
    walk(document.documentElement, "html");
    return out;
  });
function fingerprintDiff(steady: Set<string>, a: Print, b: Print) {
  let changed = 0, example = "";
  for (const key of steady) {
    if (!(key in b)) continue;
    if (a[key] !== b[key]) {
      changed++;
      if (!example) {
        const pa = a[key]!.split(";"), pb = b[key]!.split(";");
        example = `${key}: ${pa.map((p, j) => (p !== pb[j] ? `${p} -> ${pb[j]!.split(":").slice(1).join(":")}` : "")).filter(Boolean).slice(0, 4).join("; ")}`;
      }
    }
  }
  return { changed, example };
}
function steadyKeys(prints: Print[]) {
  const first = prints[0]!;
  return new Set(Object.keys(first).filter((k) => prints.every((p) => p[k] === first[k])));
}

async function solidParts(page: Page) {
  const shots: Buffer[] = [];
  for (const part of [".panel", ".bar"]) {
    const box = await partBox(page, part);
    shots.push(await page.screenshot({ clip: { x: Math.ceil(box!.x) + 12, y: Math.ceil(box!.y) + 12, width: Math.floor(box!.width) - 24, height: Math.floor(box!.height) - 24 } }));
  }
  return shots;
}

const refPage = await ctx.newPage();
await refPage.addInitScript(nameHelper);
await refPage.addInitScript(options);
await refPage.addInitScript(widget);
await refPage.goto("http://localhost:3470/blank");
await refPage.evaluate(() => document.fonts.ready);
await refPage.waitForTimeout(500);
await clickPart(refPage, '[data-pp="comment"]');
const reference = await solidParts(refPage);
const dpr = await refPage.evaluate(() => devicePixelRatio);
await refPage.close();

const results: Record<string, unknown>[] = [];
for (const c of cases.pages) {
  const url = cases.base + c.path;
  const row: Record<string, unknown> = { page: c.name };
  console.log(`\n== ${c.name} (${c.path})`);

  let page = await open(url, false);
  const prints: Print[] = [];
  for (let i = 0; i < 3; i++) { prints.push(await fingerprint(page)); await page.waitForTimeout(1000); }
  const steady = steadyKeys(prints);
  const before = prints[2]!;
  const shotBefore = await page.screenshot();
  await page.waitForTimeout(1000);
  const shotNoise = await page.screenshot();
  await addWidget(page);
  const idle = fingerprintDiff(steady, before, await fingerprint(page));
  const widgetBox = await partBox(page, ".root");
  const shotIdle = await page.screenshot();
  await clickPart(page, '[data-pp="comment"]');
  const panelBox = await partBox(page, ".root");
  const look = await solidParts(page);
  const lookParts = await Promise.all(look.map((s, i) => compare(reference[i]!, s, [], dpr)));
  look.forEach((s, i) => fs.writeFileSync(path.join(outDir, `${c.name}-look-${i}.png`), s));
  reference.forEach((s, i) => fs.writeFileSync(path.join(outDir, `reference-look-${i}.png`), s));
  await page.keyboard.type("hello");
  const active = fingerprintDiff(steady, before, await fingerprint(page));
  const holes = [widgetBox!, panelBox!].map((b) => ({ x: b.x - 24, y: b.y - 24, width: b.width + 48, height: b.height + 48 }));
  const pixels = await compare(shotBefore, shotIdle, holes, dpr);
  const noise = await compare(shotBefore, shotNoise, holes, dpr);
  row.fonts = await page.evaluate(() => (window as any).__ppState.fontLoaded);
  fs.writeFileSync(path.join(outDir, `${c.name}-with-widget.png`), await page.screenshot());
  await close(page);
  row.app = { steady: steady.size, of: Object.keys(before).length, idle, active, pixelsOutsideWidget: pixels.differs, pixelsByItself: noise.differs };
  row.look = lookParts.every((p) => p.sameSize) ? Math.max(...lookParts.map((p) => p.differs)) : "size differs";
  console.log(`  app changed: ${idle.changed} of ${steady.size} steady elements idle${idle.example ? ` (${idle.example})` : ""}, ${active.changed} while commenting${active.example ? ` (${active.example})` : ""} [${Object.keys(before).length - steady.size} changed by themselves]`);
  console.log(`  screen outside the widget: ${(pixels.differs * 100).toFixed(2)}% of pixels with the widget added, ${(noise.differs * 100).toFixed(2)}% by itself over the same second`);
  console.log(`  look: ${typeof row.look === "number" ? (row.look * 100).toFixed(2) + "%" : row.look} against a blank page; fonts ${JSON.stringify(row.fonts)}`);

  for (const ov of c.overlays) {
    const r: Record<string, unknown> = {};
    const isOpen = (p: Page) => p.evaluate((s) => { const el = document.querySelector(s) as HTMLElement | null; return !!el && el.getClientRects().length > 0; }, ov.isOpen);
    const openIt = async (p: Page) => { for (const s of ov.open) { await p.click(s, { timeout: 10_000 }); await p.waitForTimeout(500); } };
    try {
      page = await open(url, true);
      await openIt(page);
      r.openedOk = await isOpen(page);
      const cb = centre((await partBox(page, '[data-pp="comment"]'))!);
      r.onTop = await page.evaluate(({ x, y }) => { const h = (window as any).__ppHost as HTMLElement; const el = document.elementFromPoint(x, y); return !!el && (el === h || h.contains(el)); }, cb);
      await page.mouse.click(cb.x, cb.y);
      await page.waitForTimeout(300);
      await page.keyboard.type("hello");
      await page.waitForTimeout(200);
      r.typed = await page.evaluate(() => { const h = (window as any).__ppHost as HTMLElement; return ((h.shadowRoot || h).querySelector('[data-pp="text"]') as HTMLTextAreaElement).value; });
      r.openAfterTyping = await isOpen(page);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      r.openAfterEsc = await isOpen(page);
      r.where = await page.evaluate(() => { const h = (window as any).__ppHost as HTMLElement; return h.parentElement?.tagName.toLowerCase(); });
      fs.writeFileSync(path.join(outDir, `${c.name}-${ov.name.replace(/\W+/g, "-")}.png`), await page.screenshot());
      await close(page);

      page = await open(url, true);
      await openIt(page);
      await clickPart(page, '[data-pp="pick"]');
      const target = await page.locator(ov.pick).first().boundingBox({ timeout: 3000 }).catch(() => null);
      if (target) {
        const t = centre(target);
        await page.mouse.move(t.x, t.y);
        await page.waitForTimeout(150);
        await page.mouse.click(t.x, t.y);
        await page.waitForTimeout(400);
      }
      r.picked = await page.evaluate(() => (window as any).__ppState.picked);
      r.openAfterPick = await isOpen(page);
      await close(page);
    } catch (e) {
      r.error = String(e).split("\n")[0];
      await close(page).catch(() => {});
    }
    r.pass = !r.error && r.openedOk && r.onTop && r.typed === "hello" && r.openAfterTyping && r.openAfterEsc && !!r.picked && r.openAfterPick;
    const fails = ["openedOk", "onTop", "openAfterTyping", "openAfterEsc", "openAfterPick"].filter((k) => !r[k]);
    if (r.typed !== "hello") fails.push(`typed "${r.typed}"`);
    if (!r.picked) fails.push("nothing picked");
    console.log(`  ${ov.name.padEnd(22)} ${r.pass ? "pass" : "FAIL: " + (r.error ?? fails.join(", "))}  (widget inside <${r.where}>, picked ${r.picked})`);
    (row.overlays ??= {} as Record<string, unknown>) && ((row.overlays as Record<string, unknown>)[ov.name] = r);
  }
  results.push(row);
}
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(results, null, 1));
process.exit(0);
