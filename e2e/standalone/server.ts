import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { build } from "esbuild";
import { makeApp } from "../../packages/server/src/api/app";
import { SetupCode } from "../../packages/server/src/auth/setup-code";
import { DiskStorage } from "../../packages/server/src/pictures/disk-storage";
import { openStore } from "../../packages/server/src/store/open-store";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const serverUrl = process.env.PP_STANDALONE_SERVER!;
const site = process.env.PP_STANDALONE_SITE!;
const data = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-standalone-"));
const opened = await openStore("sqlite:" + path.join(data, "pinpoint.db"), "Temporary test database");
if (!opened.ok) throw new Error(opened.words);
const store = opened.store;
const pictures = path.join(data, "pictures");
fs.mkdirSync(pictures);
const api = makeApp({
  mode: "team",
  setupCode: new SetupCode("ABCD-EFGH-JKLM"),
  store,
  pictures: new DiskStorage(pictures),
  secret: crypto.randomBytes(32),
  publicUrl: serverUrl,
  widgetDir: path.join(root, "packages/widget/dist"),
  inboxDir: path.join(root, "packages/inbox/dist"),
  author: await store.savePerson("local@example.com", "Local reviewer"),
  agent: await store.savePerson("agent@example.com", "Agent"),
});
const react = await build({ entryPoints: [path.join(root, "e2e/standalone/site.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": JSON.stringify("production") } });
const snippet = '<script defer src="' + serverUrl + '/widget/install.js" data-site="shop"></script>';
const style = '<style>body{font:18px system-ui;margin:60px}button,a{font:inherit;padding:12px}section{border:1px solid #ddd;padding:24px;width:340px}nav{margin-bottom:20px}</style>';
const html = (content: string) => '<!doctype html><html><head><meta charset="utf-8"><title>Independent shop</title>' + style + snippet + '</head><body>' + content + '</body></html>';
const fixture = http.createServer((req, res) => {
  const url = new URL(req.url!, site);
  if (url.pathname === "/react.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" });
    res.end(react.outputFiles[0]!.contents);
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(url.pathname.startsWith("/spa")
    ? html('<div id="app"></div><script defer src="/react.js"></script>')
    : html('<main><h1>Independent shop</h1><section><h2>Starter plan</h2><button id="buy">Buy now</button></section><p id="clicks">0 purchases</p><script>document.getElementById("buy").onclick=()=>{document.getElementById("clicks").textContent="1 purchase"}</script></main>'));
});
await new Promise<void>((done) => fixture.listen(Number(new URL(site).port), "127.0.0.1", done));
const server = serve({ fetch: api.fetch, hostname: "127.0.0.1", port: Number(new URL(serverUrl).port) });
const stop = () => {
  fixture.close();
  server.close();
  void store.close().finally(() => { fs.rmSync(data, { recursive: true, force: true }); process.exit(0); });
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
