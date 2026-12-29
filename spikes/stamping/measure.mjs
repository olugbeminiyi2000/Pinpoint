// Stamping spike: sizes of a Next build's browser files, raw and gzip.
// Usage: node measure.mjs <app folder> [label]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const app = process.argv[2];
const label = process.argv[3] || "";
const dir = path.join(app, ".next", "static");
let files = 0, raw = 0, gz = 0, br = 0, ppHits = 0;
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith(".js")) {
      const buf = fs.readFileSync(p);
      files++; raw += buf.length;
      gz += zlib.gzipSync(buf, { level: 9 }).length;
      br += zlib.brotliCompressSync(buf).length;
      ppHits += (buf.toString("utf8").match(/"data-pp(-at)?"/g) || []).length;
    }
  }
}
walk(dir);
const kb = (n) => (n / 1024).toFixed(1) + " KB";
console.log(JSON.stringify({ label, files, raw: kb(raw), gzip: kb(gz), brotli: kb(br), rawBytes: raw, gzipBytes: gz, brotliBytes: br, ppHits }));
