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
const consoleErrors: string[] = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text().slice(0, 200));
});
page.on("pageerror", (error) => consoleErrors.push(`page error: ${error.message.slice(0, 200)}`));
await page.goto(url, { waitUntil: "load", timeout: 180_000 });
const settleStart = Date.now();
for (let last = -1, sameSince = Date.now(); Date.now() - settleStart < 180_000; await page.waitForTimeout(500)) {
  const count = await page.locator("[data-pp]").count();
  const busy = await page.locator('[aria-busy="true"]').count();
  if (count !== last || busy > 0) [last, sameSince] = [count, Date.now()];
  else if (Date.now() - sameSince > 5_000) break;
}
if (process.env.PROBE_CLICK) {
  await page.locator(process.env.PROBE_CLICK).first().click();
  await page.waitForTimeout(1_500);
}
await page.addScriptTag({ content: readerScript });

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
if (statePath) await context.storageState({ path: statePath });
await browser.close();
if (new URL(page.url()).pathname.includes("login") && statePath) throw new Error(`ended on a sign-in page: ${page.url()}`);

const clientFile = new Map<string, boolean>();
const isClient = (file: string) => {
  if (!clientFile.has(file)) {
    const text = fs.readFileSync(path.join(appDir, file), "utf8");
    clientFile.set(file, /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(text));
  }
  return clientFile.get(file)!;
};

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
