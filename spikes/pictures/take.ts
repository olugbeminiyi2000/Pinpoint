import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import type { Page } from "@playwright/test";
import { logSignIn, looksSignedIn, openRun, sessionRefused, signInQuiet } from "./browser.ts";
import { surveyScript } from "./survey.ts";

type Step =
  | { fill: [string, string] }
  | { click: string }
  | { hover: string }
  | { select: [string, string] }
  | { scroll: [string, number] }
  | { press: string }
  | { wait: number }
  | { scrollAll: number };
type Case = { name: string; path: string; steps?: Step[]; targets: string[]; outline?: string; scale?: number; keepWebGL?: boolean; survey?: boolean; inspect?: string };
type Cases = { base: string; viewport: { width: number; height: number }; cases: Case[] };

const [casesPath, outDir, session] = process.argv.slice(2);
if (!casesPath || !outDir) throw new Error("usage: take.ts <cases.json> <out folder> [sign-in:<url>]");
const spec = JSON.parse(fs.readFileSync(casesPath, "utf8")) as Cases;

let mediaPatchApplied = false;
const onlyWaitForVisibleMedia = {
  name: "only-wait-for-visible-media",
  setup(b: import("esbuild").PluginBuild) {
    b.onLoad({ filter: /modern-screenshot[\\/]dist[\\/]index\.mjs$/ }, (args) => {
      const code = fs.readFileSync(args.path, "utf8");
      const from = "return Array.from(node.querySelectorAll(selectors)).map((el) => loadMedia(el, options));";
      if (!code.includes(from)) throw new Error("modern-screenshot changed: the visible-media patch no longer applies");
      const to = `return Array.from(node.querySelectorAll(selectors)).filter((el) => {
            const view = el.ownerDocument.defaultView, r = el.getBoundingClientRect();
            if (!el.getClientRects().length || (el.checkVisibility && !el.checkVisibility())) return false;
            const onScreen = r.bottom > 0 && r.right > 0 && r.top < view.innerHeight && r.left < view.innerWidth;
            return onScreen || el.loading !== "lazy" || el.complete;
          }).map((el) => loadMedia(el, options));`;
      mediaPatchApplied = true;
      return { contents: code.replace(from, to), loader: "js" };
    });
  },
};

const bundled = await build({
  stdin: { contents: "export * from 'modern-screenshot'", resolveDir: process.cwd() },
  bundle: true,
  format: "iife",
  globalName: "modernScreenshot",
  write: false,
  plugins: process.env.PICTURES_NO_MEDIA_PATCH ? [] : [onlyWaitForVisibleMedia],
});
if (!process.env.PICTURES_NO_MEDIA_PATCH && !mediaPatchApplied) throw new Error("the visible-media patch was not applied: the library file was not found");
const libraryScript = bundled.outputFiles[0]!.text;

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const captureScript = fs.readFileSync(path.join(here, "capture.js"), "utf8").replace(/^(\/\/.*\r?\n)+/, "").trim();

const keepWebGLDrawings = `(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (/^(webgl2?|experimental-webgl)$/.test(type)) options = Object.assign({}, options, { preserveDrawingBuffer: true });
    return get.call(this, type, options);
  };
})();`;

const compareScript = String.raw`async ({ ref, pic, rects, dpr }) => {
  const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const [a, b] = await Promise.all([load(ref), load(pic)]);
  const w = a.width, h = a.height;
  const pixels = (img) => { const c = new OffscreenCanvas(w, h); const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
  const A = pixels(a), B = pixels(b);
  const differs = new Uint8Array(w * h);
  const out = new OffscreenCanvas(w, h), ox = out.getContext("2d"), od = ox.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    const d = Math.max(Math.abs(A[j] - B[j]), Math.abs(A[j + 1] - B[j + 1]), Math.abs(A[j + 2] - B[j + 2]));
    differs[i] = d > 40 ? 1 : 0;
    const grey = 200 + (A[j] + A[j + 1] + A[j + 2]) / 3 * 0.2;
    od.data[j] = differs[i] ? 228 : grey; od.data[j + 1] = differs[i] ? 30 : grey; od.data[j + 2] = differs[i] ? 30 : grey; od.data[j + 3] = 255;
  }
  ox.putImageData(od, 0, 0);
  const share = (x0, y0, x1, y1) => {
    let n = 0, all = 0;
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) { all++; n += differs[y * w + x]; }
    return all ? n / all : null;
  };
  const regions = {};
  for (const [sel, r] of Object.entries(rects)) if (r) regions[sel] = share(Math.round(r.x * dpr), Math.round(r.y * dpr), Math.round((r.x + r.w) * dpr), Math.round((r.y + r.h) * dpr));
  const blob = await out.convertToBlob({ type: "image/png" });
  const diff = await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
  return { sameSize: a.width === b.width && a.height === b.height, size: [a.width, a.height, b.width, b.height], whole: share(0, 0, w, h), regions, diff };
}`;

const toBuffer = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
const fileName = (sel: string) => sel.replace(/[^a-z0-9-]+/gi, "_").replace(/^_|_$/g, "") || "target";

async function settle(page: Page): Promise<string[]> {
  const done = await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 120_000 }).then(() => true, () => false);
  await page.waitForTimeout(1500);
  if (done) return [];
  return page.evaluate(() => [...document.querySelectorAll('[aria-busy="true"]')].map((e) => e.getAttribute("aria-label") || e.textContent?.trim().slice(0, 40) || e.tagName));
}

async function runStep(page: Page, step: Step) {
  if ("fill" in step) await page.fill(step.fill[0], step.fill[1]);
  else if ("click" in step) await page.click(step.click);
  else if ("hover" in step) await page.hover(step.hover);
  else if ("select" in step) await page.selectOption(step.select[0], step.select[1]);
  else if ("press" in step) await page.keyboard.press(step.press);
  else if ("scroll" in step) {
    const [sel, y] = step.scroll;
    await page.evaluate(({ sel, y }) => (sel === "window" ? window.scrollTo(0, y) : document.querySelector(sel)!.scrollTo(0, y)), { sel, y });
  } else if ("wait" in step) await page.waitForTimeout(step.wait);
  else if ("scrollAll" in step) {
    await page.evaluate((share) => {
      window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * share);
      for (const el of document.querySelectorAll("*")) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) el.scrollTop = (el.scrollHeight - el.clientHeight) * share;
      }
    }, step.scrollAll);
  }
  await page.waitForTimeout(400);
}

const run = await openRun(session, spec.viewport);
const results: unknown[] = [];
for (const c of spec.cases) {
  const sharp = c.scale && c.scale !== 1;
  const context = sharp
    ? await run.browser.newContext({ viewport: spec.viewport, deviceScaleFactor: c.scale, storageState: await run.context.storageState() })
    : run.context;
  const page = await context.newPage();
  await page.setViewportSize(spec.viewport);
  logSignIn(page);
  if (c.keepWebGL !== false) await page.addInitScript({ content: keepWebGLDrawings });
  const consoleErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  if (process.env.PICTURES_STAGES) page.on("console", (m) => m.text().includes("[modern-screenshot]") && console.log("  " + m.text().replace(/\[modern-screenshot\]\[#\d+\] /, "stage: ")));
  await page.goto(spec.base + c.path, { waitUntil: "load" });
  const ready = !run.signedIn || (await looksSignedIn(page));
  const stillLoading = await settle(page);
  if (stillLoading.length) {
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, fileName(c.name) + "-still-loading.png") });
    console.log(`
${c.name}: still loading after 2 minutes: ${stillLoading.join(" | ")} (screenshot saved; going on)`);
  }
  if (sessionRefused()) throw new Error(`The session was refused (${sessionRefused()}); stopping.`);
  if (!ready) {
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, fileName(c.name) + "-not-signed-in.png") });
    console.log(`\n${c.name}: SKIPPED, the page does not show ${process.env.SIGNED_IN_SELECTOR} (screenshot saved)`);
    await signInQuiet(page); await page.close();
    if (sharp) { await run.context.addCookies(await context.cookies()); await context.close(); }
    continue;
  }
  page.setDefaultTimeout(10_000);
  try {
    for (const step of c.steps ?? []) await runStep(page, step);
  } catch (e) {
    console.log(`\n${c.name}: SKIPPED, a step could not run (${String(e).split("\n")[0]})`);
    await signInQuiet(page); await page.close();
    if (sharp) { await run.context.addCookies(await context.cookies()); await context.close(); }
    continue;
  }
  if (c.survey) {
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, fileName(c.name) + ".png") });
    console.log(`\n${c.name}: ${JSON.stringify(await page.evaluate(surveyScript))}`);
    await signInQuiet(page); await page.close();
    if (sharp) { await run.context.addCookies(await context.cookies()); await context.close(); }
    continue;
  }
  await page.addScriptTag({ content: libraryScript });

  const reference = await page.screenshot({ type: "png" });
  const shot = (await page.evaluate(`(${captureScript})(${JSON.stringify({ targets: c.targets, outline: c.outline ?? c.targets[0], padding: 16, maxWidth: 1600, debug: process.env.PICTURES_STAGES ? "stages" : true, prune: !process.env.PICTURES_NO_PRUNE, skipVariables: !process.env.PICTURES_KEEP_VARIABLES, keepLines: !process.env.PICTURES_NO_LINE_KEEP, keepColumns: !process.env.PICTURES_NO_COLUMN_KEEP, inspect: c.inspect ?? null })})`)) as {
    readMs: number; report: Record<string, unknown>; captureMs: number; encodeMs: number; dpr: number; rects: Record<string, unknown>;
    closeUps: Record<string, { bytes: number; data: string }>;
    screen: { bytes: number; width: number; height: number; data: string }; picture: string;
  };
  if (c.inspect) {
    const { inspected } = shot as unknown as { inspected: { live: number[][]; copy: number[][] } };
    console.log(`
${c.name}: ${inspected.live.length} on screen, ${inspected.copy.length} in the copy (left, top, width, height)`);
    inspected.live.forEach((l, i) => console.log(`  ${JSON.stringify(l).padEnd(40)} copy ${JSON.stringify(inspected.copy[i])}`));
    await signInQuiet(page); await page.close();
    if (sharp) { await run.context.addCookies(await context.cookies()); await context.close(); }
    continue;
  }
  const after = await page.screenshot({ type: "png" });

  const blank = await context.newPage();
  const cmp = (await blank.evaluate(`(${compareScript})(${JSON.stringify({ ref: "data:image/png;base64," + reference.toString("base64"), pic: shot.picture, rects: shot.rects, dpr: shot.dpr })})`)) as {
    sameSize: boolean; size: number[]; whole: number; regions: Record<string, number>; diff: string;
  };
  await blank.close();
  const dir = path.join(outDir, c.name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "reference.png"), reference);
  fs.writeFileSync(path.join(dir, "picture.png"), toBuffer(shot.picture));
  fs.writeFileSync(path.join(dir, "diff.png"), toBuffer(cmp.diff));
  fs.writeFileSync(path.join(dir, "screen.webp"), toBuffer(shot.screen.data));
  for (const [sel, cu] of Object.entries(shot.closeUps)) fs.writeFileSync(path.join(dir, fileName(sel) + ".webp"), toBuffer(cu.data));

  const row = {
    case: c.name,
    readMs: Math.round(shot.readMs),
    captureMs: Math.round(shot.captureMs),
    repairs: shot.report,
    encodeMs: Math.round(shot.encodeMs),
    pageChangedDuringCapture: !reference.equals(after),
    sameSize: cmp.sameSize,
    size: cmp.size,
    wholeDiffers: cmp.whole,
    screenKB: +(shot.screen.bytes / 1024).toFixed(1),
    targets: Object.fromEntries(
      c.targets.map((t) => [t, shot.rects[t] ? { differs: cmp.regions[t], closeUpKB: +((shot.closeUps[t]?.bytes ?? 0) / 1024).toFixed(1) } : "not on screen"]),
    ),
    consoleErrors,
  };
  results.push(row);
  console.log(`\n${c.name}: capture ${row.captureMs} ms, encode ${row.encodeMs} ms, screen ${row.screenKB} KB, ${(cmp.whole * 100).toFixed(2)}% of pixels differ${row.pageChangedDuringCapture ? " (page moved during capture)" : ""}${cmp.sameSize ? "" : ` SIZE MISMATCH ${cmp.size}`}`);
  for (const [t, v] of Object.entries(row.targets)) console.log(`  ${t.padEnd(36)} ${typeof v === "string" ? v : `${(v.differs * 100).toFixed(2).padStart(6)}% differ, close-up ${v.closeUpKB} KB`}`);
  console.log(`  repairs: ${JSON.stringify(shot.report)}`);
  if (consoleErrors.length) console.log(`  console errors: ${consoleErrors.join(" | ")}`);
  await signInQuiet(page); await page.close();
  if (sharp) {
    await run.context.addCookies(await context.cookies());
    await context.close();
  }
}
if (!run.shared) await run.browser.close();
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(results, null, 2));
if (run.shared) process.exit(0);
