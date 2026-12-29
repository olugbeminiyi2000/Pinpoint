// Style-isolation spike: serves the hostile test page and a blank page on port 3470 (the app),
// and the widget's fonts on port 3471 (standing in for Pinpoint's own server, another origin).
// Usage, from the repo root: node --import tsx spikes/style-isolation/serve.ts
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const modules = path.join(here, "..", "..", "node_modules");

const blank = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Blank page</title></head><body></body></html>`;

function site(port: number, name: string, routes: Record<string, () => [string, string | Buffer]>, cors: boolean) {
  http
    .createServer((req, res) => {
      const route = routes[(req.url ?? "").split("?")[0]!];
      if (!route) return res.writeHead(404).end();
      const [type, body] = route();
      // Fonts loaded from another origin by the FontFace API need CORS, as on Pinpoint's server.
      res.writeHead(200, { "content-type": type, ...(cors ? { "access-control-allow-origin": "*" } : {}) }).end(body);
    })
    .listen(port, () => console.log(`${name} on http://localhost:${port}`));
}

site(3470, "app", {
  "/": () => ["text/html", fs.readFileSync(path.join(here, "test-page.html"), "utf8")],
  "/blank": () => ["text/html", blank],
}, false);
site(3471, "Pinpoint's server (fonts)", {
  "/fonts/inter.woff2": () => ["font/woff2", fs.readFileSync(path.join(modules, "inter-ui", "variable", "InterVariable.woff2"))],
  "/fonts/mono.woff2": () => ["font/woff2", fs.readFileSync(path.join(modules, "@fontsource-variable", "jetbrains-mono", "files", "jetbrains-mono-latin-wght-normal.woff2"))],
}, true);
