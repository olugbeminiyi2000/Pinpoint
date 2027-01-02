export function embedLines(key: string, server: string): string {
  const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<script defer src="${attribute(server.replace(/\/+$/, ""))}/widget/install.js" data-site="${attribute(key)}"></script>`;
}

export function configLines(key: string, sharedFolders: readonly string[]): string {
  const folders = sharedFolders.length ? `\n  sharedFolders: [${sharedFolders.map((f) => JSON.stringify(f)).join(", ")}],` : "";
  return `import { withPinpoint } from "@pinpointjs/build-plugin/next";

export default withPinpoint(nextConfig, {
  project: ${JSON.stringify(key)},
  sourceFolders: ["src"],${folders}
});`;
}

export function loaderLines(key: string, server: string): string {
  return `import { startPinpoint } from "@pinpointjs/loader";

startPinpoint({
  project: ${JSON.stringify(key)},
  server: ${JSON.stringify(server)},
  build: process.env.PINPOINT_BUILD_INFO,
});`;
}

export function scriptLines(): string {
  return `"dev:pinpoint": "pinpoint-build --dev next dev",
"build:pinpoint": "pinpoint-build next build"`;
}

export function keyFrom(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 32)
    .replace(/-+$/, "");
}
