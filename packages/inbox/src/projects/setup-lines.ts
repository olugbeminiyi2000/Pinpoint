// The three pieces of code that put Pinpoint in a Next.js app (design.md 4.7, 5 and 16.2), filled in
// with a project's key, its shared folders and this server's address, as the sample app has them.
// The scripts start and build the app with Pinpoint's ids: without them nothing is stamped (D-191).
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

// A key from the name, while the key box has not been typed in: "Corner Shop!" → "corner-shop".
export function keyFrom(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 32)
    .replace(/-+$/, "");
}
