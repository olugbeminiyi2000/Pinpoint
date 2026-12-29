// Component-chain spike: opens a page of a stamped production build in a real Chrome, runs the
// real chain reader (packages/widget/src/chain/read-chain.ts) on every stamped element, and
// turns each id back into file and line through the joined manifest.
//
// Usage, from the repo root:
//   node --import tsx spikes/component-chain/probe.ts <url> <manifest.json> <app folder> <out.json> [state file]
// <app folder> is the scratch copy, read only to tell client files ("use client") from server ones.
// [state file] is a Playwright sign-in state; without it the page is opened signed out.
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

type Entry = { file: string; line: number; col: number; tag: string; kind: "drawn" | "usage"; component: string | null };
type Chain = { drawnAt: string | null; usedAt: string[]; fiberFound: boolean; steps: number };

const [url, manifestPath, appDir, outPath, statePath] = process.argv.slice(2);
if (!url || !manifestPath || !appDir || !outPath) throw new Error("usage: probe.ts <url> <manifest.json> <app folder> <out.json> [state file]");

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { elements: Record<string, Entry> };
const where = (id: string) => {
  const e = manifest.elements[id];
  return e ? `${e.file}:${e.line} <${e.tag}>${e.component ? ` in ${e.component}` : ""}` : `${id} (not in manifest)`;
};

// The reader, bundled for the browser exactly as written.
const bundled = await build({
  entryPoints: [path.resolve("packages/widget/src/chain/read-chain.ts")],
  bundle: true,
  format: "iife",
  globalName: "ppChain",
  write: false,
});
const readerScript = bundled.outputFiles[0]!.text;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext(statePath ? { storageState: statePath } : {});
const page = await context.newPage();
// Errors the page itself prints: a change that breaks the app must not go unnoticed.
const consoleErrors: string[] = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text().slice(0, 200));
});
page.on("pageerror", (error) => consoleErrors.push(`page error: ${error.message.slice(0, 200)}`));
// Slow pages keep loading figures for a while: wait until the number of stamped elements has
// not changed for 5 seconds (at most 3 minutes), rather than for a quiet network.
await page.goto(url, { waitUntil: "load", timeout: 180_000 });
const settleStart = Date.now();
for (let last = -1, sameSince = Date.now(); Date.now() - settleStart < 180_000; await page.waitForTimeout(500)) {
  const count = await page.locator("[data-pp]").count();
  const busy = await page.locator('[aria-busy="true"]').count(); // a loading spinner is showing
  if (count !== last || busy > 0) [last, sameSince] = [count, Date.now()];
  else if (Date.now() - sameSince > 5_000) break;
}
// PROBE_CLICK: a CSS selector to click first, such as a button that opens a pop-up (portal).
if (process.env.PROBE_CLICK) {
  await page.locator(process.env.PROBE_CLICK).first().click();
  await page.waitForTimeout(1_500);
}
await page.addScriptTag({ content: readerScript });

// Plain text, not a function: tsx would add helpers to a function that do not exist in the page.
const IN_PAGE = `(() => {
  const reader = window.ppChain;
  const stamped = [...document.querySelectorAll("[data-pp]")];
  const started = performance.now();
  const chains = stamped.map((el) => reader.readChain(el));
  const ms = performance.now() - started;

  // Every use id anywhere in React's tree, to see which uses the browser can never know.
  const fiberKey = (el) => Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  const firstEl = [...document.querySelectorAll("*")].find((el) => fiberKey(el));
  const inTree = new Set();
  if (firstEl) {
    let top = firstEl[fiberKey(firstEl)];
    while (top.return) top = top.return;
    const stack = [top];
    while (stack.length) {
      const f = stack.pop();
      const id = f.memoizedProps && f.memoizedProps["data-pp-at"];
      if (typeof id === "string") inTree.add(id);
      if (f.child) stack.push(f.child);
      if (f.sibling) stack.push(f.sibling);
    }
  }
  const drawnOnPage = stamped.map((el) => el.getAttribute("data-pp"));
  return { chains, ms, inTree: [...inTree], drawnOnPage, title: document.title };
})()`;
const result = (await page.evaluate(IN_PAGE)) as {
  chains: Chain[];
  ms: number;
  inTree: string[];
  drawnOnPage: string[];
  title: string;
};
// The app replaces its refresh cookie each time it is used and the old one stops working, so
// the new session is saved back for the next probe.
if (statePath) await context.storageState({ path: statePath });
await browser.close();
if (new URL(page.url()).pathname.includes("login") && statePath) throw new Error(`ended on a sign-in page: ${page.url()}`);

// Which files are client components: their uses are in React's tree in the browser.
const clientFile = new Map<string, boolean>();
const isClient = (file: string) => {
  if (!clientFile.has(file)) {
    const text = fs.readFileSync(path.join(appDir, file), "utf8");
    clientFile.set(file, /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(text));
  }
  return clientFile.get(file)!;
};

// Uses written in files that drew something on this page: which never reached React's tree?
const inTree = new Set(result.inTree);
const filesOnPage = new Set(result.drawnOnPage.map((id) => manifest.elements[id]?.file).filter((f): f is string => !!f));
const usesInThoseFiles = Object.entries(manifest.elements).filter(([, e]) => e.kind === "usage" && filesOnPage.has(e.file));
const notInTree = usesInThoseFiles.filter(([id]) => !inTree.has(id));

const lengths = result.chains.map((c) => c.usedAt.length);
const steps = result.chains.map((c) => c.steps);
const summary = {
  url,
  title: result.title,
  stampedElements: result.chains.length,
  fiberFound: result.chains.filter((c) => c.fiberFound).length,
  chainLength: { min: Math.min(...lengths), max: Math.max(...lengths), mean: +(lengths.reduce((a, b) => a + b, 0) / lengths.length).toFixed(1) },
  stepsPerWalk: { max: Math.max(...steps), mean: +(steps.reduce((a, b) => a + b, 0) / steps.length).toFixed(1) },
  allWalksMs: +result.ms.toFixed(1),
  unknownIds: result.chains.flatMap((c) => c.usedAt).filter((id) => !manifest.elements[id]).length,
  consoleErrors,
  usesInTree: result.inTree.length,
  usesInFilesOnPage: usesInThoseFiles.length,
  notInTree: {
    clientFiles: notInTree.filter(([, e]) => isClient(e.file)).length,
    serverFiles: notInTree.filter(([, e]) => !isClient(e.file)).length,
  },
};

// The longest chains, written out in full, to check by hand against the source.
const longest = [...result.chains]
  .sort((a, b) => b.usedAt.length - a.usedAt.length)
  .slice(0, 5)
  .map((c) => ({ drawnAt: c.drawnAt && where(c.drawnAt), usedAt: c.usedAt.map(where) }));
const serverExamples = notInTree
  .filter(([, e]) => !isClient(e.file))
  .slice(0, 15)
  .map(([id]) => where(id));

fs.writeFileSync(outPath, JSON.stringify({ summary, longest, serverExamples, chains: result.chains }, null, 1));
console.log(JSON.stringify({ summary, longest: longest.slice(0, 2), serverExamples }, null, 1));
