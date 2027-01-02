import type { NextConfig } from "next";
import { withPinpoint } from "@pinpointjs/build-plugin/next";

const nextConfig: NextConfig = {
  distDir: process.env.SAMPLE_DIST_DIR ?? ".next",
  allowedDevOrigins: ["127.0.0.1"],
  ...(process.env.SAMPLE_STANDALONE === "1" ? { output: "standalone" as const } : {}),
};

export default withPinpoint(nextConfig, {
  project: "sample",
  sourceFolders: ["src"],
  sharedFolders: ["src/components", "src/hooks", "src/lib"],
});
