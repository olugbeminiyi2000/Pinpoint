import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

const badge = (label: string, colour: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="70"><rect width="140" height="70" rx="8" fill="${colour}"/>` +
  `<text x="70" y="42" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle">${label}</text></svg>`;
const frame = (label: string, colour: string) =>
  `<!DOCTYPE html><body style="margin:0;font:14px sans-serif;background:${colour};color:#fff;padding:16px">${label}</body>`;

function site(port: number, name: string, colour: string, routes: Record<string, () => [string, string | Buffer]>) {
  http
    .createServer((req, res) => {
      const route = routes[(req.url ?? "").split("?")[0]!];
      if (!route) return res.writeHead(404).end();
      const [type, body] = route();
      res.writeHead(200, { "content-type": type }).end(body);
    })
    .listen(port, () => console.log(`${name} on http://localhost:${port}`));
}

const testPage = () => fs.readFileSync(path.join(here, "test-page.html"), "utf8");
const phonePage = () =>
  testPage()
    .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">')
    .replace(
      "</style>",
      "  main { grid-template-columns: minmax(0, 1fr); }\n  #long-table { grid-row: auto; grid-column: auto; }\n  #portal-popup { left: 100px; }\n  dialog { max-width: calc(100vw - 32px); }\n</style>",
    );

site(3458, "test page", "#1f3a93", {
  "/": () => ["text/html", testPage()],
  "/phone.html": () => ["text/html", phonePage()],
  "/badge.svg": () => ["image/svg+xml", badge("this site", "#1f3a93")],
  "/frame.html": () => ["text/html", frame("Page inside an iframe, this site", "#5b8e7d")],
  "/web-font.woff2": () => ["font/woff2", process.env.PICTURES_WEB_FONT ? fs.readFileSync(process.env.PICTURES_WEB_FONT) : ""],
});
site(3459, "another site", "#bc4b51", {
  "/badge.svg": () => ["image/svg+xml", badge("another site", "#bc4b51")],
  "/frame.html": () => ["text/html", frame("Page inside an iframe, another site", "#bc4b51")],
});
