import type { NextConfig } from "next";
import { withPinpoint } from "@pinpointjs/build-plugin/next";

// The sample shop (D-038).
const nextConfig: NextConfig = {
  // The build plugin's own test builds into a folder of its own, so it never disturbs a
  // running copy of the app.
  distDir: process.env.SAMPLE_DIST_DIR ?? ".next",
  // Opened at 127.0.0.1 (as the hands-on tries do), Next refuses its live-update connection to
  // any address but localhost, retries for about 40 s, then reloads the page, which ends
  // comment mode (D-084).
  allowedDevOrigins: ["127.0.0.1"],
  // The live demo's image (deploy/sample.Dockerfile, D-208) asks for a server of its own with only
  // the files it runs, so the image stays small. Every other build is as before.
  ...(process.env.SAMPLE_STANDALONE === "1" ? { output: "standalone" as const } : {}),
};

// Stamps element ids only when run through pinpoint-build (npm run build:pinpoint or
// dev:pinpoint); otherwise the build is exactly as without it (design.md 4.7).
export default withPinpoint(nextConfig, {
  project: "sample",
  sourceFolders: ["src"],
  sharedFolders: ["src/components", "src/hooks", "src/lib"],
});
