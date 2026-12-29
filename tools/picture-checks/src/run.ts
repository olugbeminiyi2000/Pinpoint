// The three M1 picture checks (D-031, D-063), run with `npm run check:pictures` from the repo root.
//
// The widget's own picture code is run on the pictures spike's test page (every way a page draws
// things: canvas, SVG and WebGL charts, dialogs, pop-ups, sticky and scrolled parts, frames) in
// Chromium, Firefox and WebKit, at desktop, tablet and phone sizes. Each picture is compared with
// that browser's own screenshot of the same moment, element by element: an element passes when at
// most 5% of its pixels differ. Everything is saved in the out folder, one folder per browser and
// size, with reference.png (the browser's screenshot), picture.png (ours) and diff.png (differing
// pixels in red).
//
// The phone size uses the test page made for phones (the viewport line every Next.js app sends, one
// column). The size "phone-wide" shows the page made for wide screens on a phone, which zooms it out
// to about a quarter: thin lines then land about a pixel off, a known difference (design.md 7.4). In
// browsers that zoom out it is run and reported, not scored.
//
// Usage: npm run check:pictures [-- <out folder>] [--only=chromium,firefox,webkit] [--sizes=desktop,tablet,phone,phone-wide]
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, firefox, webkit, type Browser, type BrowserType, type Page } from "playwright";
// @ts-expect-error: a plain JavaScript module, shared with the widget's bundle
import { visibleMediaPatch } from "../../../packages/widget/media-patch.mjs";
import type { ChangeMode, ChangeResult, InPageResult } from "./in-page";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1]?.split(",");
const outDir = args.find((a) => !a.startsWith("--")) ?? path.join(os.tmpdir(), "pinpoint-picture-checks");

export const PASS_SHARE = 0.05;
// What no web page may read is shown as a labelled box by design (design.md 7.4): recorded, not scored.
const NOT_SCORED = new Set(["#iframe-other", "#images"]);

const ENGINES: Record<string, BrowserType> = { chromium, firefox, webkit };
// Each browser smooths the edges of text in grey on its own screen, as the picture does (COMPARE).
const LAUNCH: Record<string, Parameters<BrowserType["launch"]>[0]> = {
  chromium: { args: ["--disable-lcd-text"] },
  firefox: {},
  webkit: {},
};
// phonePage: shows the page made for phones; known: a known difference where the browser zooms out.
type Size = { name: string; width: number; height: number; scale: number; mobile: boolean; phonePage?: boolean; known?: boolean };
const SIZES: Size[] = [
  { name: "desktop", width: 1440, height: 900, scale: 1, mobile: false },
  { name: "tablet", width: 820, height: 1180, scale: 2, mobile: true },
  { name: "phone", width: 390, height: 844, scale: 3, mobile: true, phonePage: true },
  { name: "phone-wide", width: 390, height: 844, scale: 3, mobile: true, known: true },
];

type Step = { fill: [string, string] } | { click: string } | { select: [string, string] } | { scroll: [string, number] };
type Case = { name: string; path: string; steps?: Step[]; targets: string[]; scale?: number; keepWebGL?: boolean; survey?: boolean; inspect?: string };
const spec = JSON.parse(fs.readFileSync(path.join(root, "spikes/pictures/test-cases.json"), "utf8")) as { base: string; cases: Case[] };
// The sizes below cover sharp screens, and the loader always keeps WebGL drawings (keep-webgl.ts).
const cases = spec.cases.filter((c) => !c.survey && !c.inspect && !c.scale && c.keepWebGL !== false);

// The widget's picture code, bundled for the page with the same patch as the widget.
async function inPageScript(): Promise<string> {
  const patch = visibleMediaPatch();
  const out = await build({
    entryPoints: [path.join(here, "in-page.ts")],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2020",
    write: false,
    plugins: [patch.plugin],
  });
  if (!patch.applied()) throw new Error("the visible-media patch was not applied");
  return out.outputFiles[0]!.text;
}

// What the loader does in review builds, before the app starts (keep-webgl.ts).
const KEEP_WEBGL = `(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    if (/^(webgl2?|experimental-webgl)$/.test(type)) options = Object.assign({}, options, { preserveDrawingBuffer: true });
    return get.call(this, type, options);
  };
})();`;

// Runs in a blank Chromium page: compares two pictures pixel by pixel. A pixel differs when a
// colour channel differs by more than 40 of 255. Both sides smooth the edges of text in grey (see
// LAUNCH): a picture drawn in the page cannot use the coloured smoothing a browser may use on
// screen, and counting that would fail small elements full of text with nothing wrong in them.
// The picture is drawn at the screenshot's size first: on a phone showing a wider page zoomed out,
// the picture is sharper than the screen, which is not a difference.
const COMPARE = String.raw`async ({ ref, pic, rects, cssWidth }) => {
  const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const [a, b] = await Promise.all([load(ref), load(pic)]);
  const w = a.width, h = a.height;
  const pixels = (img) => { const c = new OffscreenCanvas(w, h); const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const A = pixels(a), B = pixels(b);
  const dpr = w / cssWidth;
  const differs = new Uint8Array(w * h);
  const out = new OffscreenCanvas(w, h), ox = out.getContext("2d"), od = ox.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    differs[i] = Math.max(Math.abs(A[j] - B[j]), Math.abs(A[j + 1] - B[j + 1]), Math.abs(A[j + 2] - B[j + 2])) > 40 ? 1 : 0;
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
  // Sizes match when the picture covers the same shape as the screen, to within a pixel of rounding.
  const sameSize = Math.abs(b.width / b.height - a.width / a.height) < 0.01;
  return { sameSize, size: [a.width, a.height, b.width, b.height], regions, diff };
}`;
type Compared = { sameSize: boolean; size: number[]; regions: Record<string, number | null>; diff: string };

const toBuffer = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
const fileName = (s: string) => s.replace(/[^a-z0-9-]+/gi, "_").replace(/^_|_$/g, "") || "x";

async function runStep(page: Page, step: Step) {
  if ("fill" in step) await page.fill(step.fill[0], step.fill[1]);
  else if ("click" in step) await page.click(step.click);
  else if ("select" in step) await page.selectOption(step.select[0], step.select[1]);
  else {
    const [sel, y] = step.scroll;
    await page.evaluate(({ sel, y }) => (sel === "window" ? window.scrollTo(0, y) : document.querySelector(sel)!.scrollTo(0, y)), { sel, y });
  }
  await page.waitForTimeout(300);
}

export type Row = { engine: string; size: string; shot: string; target: string; differs: number | null; scored: boolean; pass: boolean; known?: boolean; ms: number; rect?: unknown; dpr?: number }; // dpr: screenshot pixels per CSS pixel

// One picture of the page as it is now, compared with the browser's own screenshot.
async function check(page: Page, compare: Page, dir: string, engine: string, size: string, shot: string, targets: string[]): Promise<Row[]> {
  const reference = await page.screenshot({ type: "png" });
  const result = (await page.evaluate((t) => window.pictureCheck(t), targets)) as InPageResult;
  const cmp = (await compare.evaluate(`(${COMPARE})(${JSON.stringify({ ref: "data:image/png;base64," + reference.toString("base64"), pic: result.picture, rects: result.rects, cssWidth: result.cssWidth })})`)) as Compared;
  const folder = path.join(dir, fileName(shot));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "reference.png"), reference);
  fs.writeFileSync(path.join(folder, "picture.png"), toBuffer(result.picture));
  fs.writeFileSync(path.join(folder, "diff.png"), toBuffer(cmp.diff));
  if (!cmp.sameSize) return [{ engine, size, shot, target: `picture size ${cmp.size.join("x")}`, differs: 1, scored: true, pass: false, ms: result.ms }];
  return targets.map((target) => {
    const differs = cmp.regions[target] ?? null;
    const scored = differs !== null && !NOT_SCORED.has(target);
    return { engine, size, shot, target, differs, scored, pass: !scored || differs! <= PASS_SHARE, ms: result.ms, rect: result.rects[target], dpr: reference.readUInt32BE(16) / result.cssWidth };
  });
}

async function runEngine(name: string, type: BrowserType, sizes: Size[], script: string, compare: Page): Promise<Row[]> {
  const rows: Row[] = [];
  let browser: Browser;
  try {
    browser = await type.launch(LAUNCH[name]);
  } catch (e) {
    console.log(`${name}: could not start (${String(e).split("\n")[0]})`);
    return [{ engine: name, size: "-", shot: "-", target: "browser starts", differs: null, scored: true, pass: false, ms: 0 }];
  }
  for (const size of sizes) {
    // Firefox has no phone mode; it gets the size and sharpness only.
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.scale,
      ...(name === "firefox" ? {} : { isMobile: size.mobile, hasTouch: size.mobile }),
    });
    await context.addInitScript({ content: KEEP_WEBGL });
    const dir = path.join(outDir, name, size.name);
    const address = (p: string) => spec.base + (size.phonePage ? p.replace(/^\//, "/phone.html") : p);
    const before = rows.length;
    // Opens a case's page. On this computer WebKit sometimes never finishes loading a page whose
    // files the test server has all sent (D-074): the server is asked directly how fast it answers,
    // and the page is opened once more in a new tab. Either way the run says so; nothing is hidden.
    const open = async (url: string, shot: string): Promise<Page> => {
      const tryOpen = async () => {
        const page = await context.newPage();
        const pending = new Set<string>();
        page.on("request", (r) => pending.add(r.url()));
        page.on("requestfinished", (r) => pending.delete(r.url()));
        page.on("requestfailed", (r) => pending.delete(r.url()));
        try {
          await page.goto(url, { waitUntil: "load" });
          return { page, problem: null };
        } catch (e) {
          await page.close();
          const waiting = pending.size > 0 ? `, still waiting for ${[...pending].map((u) => u.replace(spec.base, "")).join(", ")}` : "";
          return { page: null, problem: `${String(e).split("\n")[0]}${waiting}` };
        }
      };
      const first = await tryOpen();
      if (first.page) return first.page;
      const asked = Date.now();
      const server = await fetch(url).then((r) => `answered ${r.status} in ${Date.now() - asked} ms`, (e: unknown) => `did not answer (${String(e)})`);
      const second = await tryOpen();
      if (!second.page) throw new Error(`${first.problem}; the test server ${server}; second try: ${second.problem}`);
      rows.push({ engine: name, size: size.name, shot, target: `loaded on the second try (first try: ${first.problem}; the test server ${server})`, differs: null, scored: false, pass: true, ms: 0 });
      return second.page;
    };
    for (const c of cases) {
      let page: Page | null = null;
      try {
        page = await open(address(c.path), c.name);
        await page.waitForTimeout(800);
        for (const step of c.steps ?? []) await runStep(page, step);
        await page.addScriptTag({ content: script });
        rows.push(...(await check(page, compare, dir, name, size.name, c.name, c.targets)));
        // The same page with each element brought onto the screen in turn: on a small screen most
        // of them start below it.
        if (c.name === "page") {
          for (const target of c.targets) {
            await page.evaluate((t) => document.querySelector(t)?.scrollIntoView({ block: "center", inline: "center" }), target);
            await page.waitForTimeout(250);
            rows.push(...(await check(page, compare, dir, name, size.name, `page ${target}`, [target])));
          }
        }
      } catch (e) {
        rows.push({ engine: name, size: size.name, shot: c.name, target: `ran (${String(e).split("\n")[0]})`, differs: null, scored: true, pass: false, ms: 0 });
      }
      await page?.close();
    }
    // A page that changes while it is copied (D-063): taken again after one change, and marked
    // possibly mixed when it keeps changing.
    const page = await context.newPage();
    try {
      await page.goto(address("/"), { waitUntil: "load" });
      await page.waitForTimeout(500);
      await page.addScriptTag({ content: script });
      const expected: Record<ChangeMode, { mixed: boolean; tries: number }> = { still: { mixed: false, tries: 1 }, once: { mixed: false, tries: 2 }, always: { mixed: true, tries: 2 } };
      for (const mode of ["still", "once", "always"] as ChangeMode[]) {
        const got = (await page.evaluate((m) => window.changeCheck(m), mode)) as ChangeResult;
        const ok = got.mixed === expected[mode].mixed && got.tries === expected[mode].tries;
        rows.push({ engine: name, size: size.name, shot: "changes mid-picture", target: `${mode}: ${got.tries} ${got.tries === 1 ? "copy" : "copies"}, ${got.mixed ? "marked possibly mixed" : "not marked"} (${got.changes} changes)`, differs: null, scored: false, pass: ok, ms: 0 });
      }
    } catch (e) {
      rows.push({ engine: name, size: size.name, shot: "changes mid-picture", target: `ran (${String(e).split("\n")[0]})`, differs: null, scored: true, pass: false, ms: 0 });
    }
    await page.close();
    await context.close();
    // A known difference is reported, not failed; only an element's share of pixels can be one.
    // Firefox has no phone mode here, so it does not zoom out and is scored as usual.
    if (size.known && name !== "firefox") {
      for (const r of rows.slice(before)) if (!r.pass && r.rect) Object.assign(r, { pass: true, known: true });
    }
  }
  await browser.close();
  return rows;
}

async function main() {
  const server: ChildProcess = spawn(process.execPath, ["--import", "tsx", path.join(root, "spikes/pictures/serve.ts")], { stdio: "ignore" });
  try {
    await new Promise((r) => setTimeout(r, 1500));
    const script = await inPageScript();
    const engines = flag("only") ?? Object.keys(ENGINES);
    const sizes = SIZES.filter((s) => (flag("sizes") ?? SIZES.map((x) => x.name)).includes(s.name));
    const comparer = await chromium.launch();
    const compare = await comparer.newPage();
    const rows: Row[] = [];
    // Browsers run side by side where there is memory for it (about 2 GB each, free now): each is its
    // own program, so they do not affect one another's pictures. A full computer gets one at a time.
    const atOnce = Math.max(1, Math.min(engines.length, Math.floor(os.freemem() / 2e9)));
    const waiting = [...engines];
    const work = async () => {
      for (let engine = waiting.shift(); engine; engine = waiting.shift()) rows.push(...(await runEngine(engine, ENGINES[engine]!, sizes, script, compare)));
    };
    await Promise.all(Array.from({ length: atOnce }, work));
    await comparer.close();
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(rows, null, 2));
    report(rows);
    process.exitCode = rows.every((r) => r.pass) ? 0 : 1;
  } finally {
    server.kill();
  }
}

function report(rows: Row[]) {
  console.log(`\nPictures compared with each browser's own screenshot; an element passes at ${PASS_SHARE * 100}% of its pixels or fewer.`);
  for (const engine of [...new Set(rows.map((r) => r.engine))]) {
    for (const size of [...new Set(rows.filter((r) => r.engine === engine).map((r) => r.size))]) {
      const mine = rows.filter((r) => r.engine === engine && r.size === size);
      const scored = mine.filter((r) => r.scored && r.differs !== null);
      const worst = [...scored].sort((a, b) => b.differs! - a.differs!)[0];
      const failed = mine.filter((r) => !r.pass);
      const times = mine.map((r) => r.ms).filter((m) => m > 0);
      console.log(
        `${failed.length ? "FAIL" : "PASS"}  ${engine.padEnd(9)} ${size.padEnd(10)} ${String(scored.length).padStart(3)} elements scored, worst ${worst ? `${(worst.differs! * 100).toFixed(2)}% (${worst.target} in ${worst.shot})` : "-"}, picture ${times.length ? Math.round(Math.max(...times)) : "-"} ms at most`,
      );
      for (const f of failed) console.log(`        ${f.shot}: ${f.target}${f.differs !== null ? ` ${(f.differs * 100).toFixed(2)}%` : ""}`);
      for (const r of mine.filter((x) => x.known)) console.log(`        known difference, ${r.shot}: ${r.target} ${(r.differs! * 100).toFixed(2)}%`);
      for (const r of mine.filter((x) => x.shot === "changes mid-picture" && x.pass)) console.log(`        changes mid-picture, ${r.target}`);
      for (const r of mine.filter((x) => x.target.startsWith("loaded on the second try"))) console.log(`        ${r.shot}: ${r.target}`);
    }
  }
  console.log(`\nPictures, screenshots and differences: ${outDir}`);
}

await main();
