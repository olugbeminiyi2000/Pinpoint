// The inbox app's build (D-093). Served by the Pinpoint server at /inbox, so every file's address
// starts there. `npm run dev -w @pinpointjs/inbox` serves it with live reload on port 3476 and sends
// the API to the Pinpoint server on 3475.
import { defineConfig } from "vite";

const SERVER = process.env.PINPOINT_SERVER ?? "http://localhost:3475";

export default defineConfig({
  base: "/inbox/",
  esbuild: { jsx: "automatic" },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "assets",
    // The page loads only its own files (the server's content policy): no script written into it,
    // and no small file (a font) written into the CSS as a data: address, which the policy blocks.
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rollupOptions: {
      // React libraries mark files "use client" for Next's server rendering; a plain browser app
      // has no server part, so the mark means nothing here and its notice is left out.
      onwarn(warning, warn) {
        if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes('"use client"')) return;
        warn(warning);
      },
    },
  },
  server: {
    port: 3476,
    strictPort: true,
    proxy: { "/api": SERVER, "/saved": SERVER, "/files": SERVER },
  },
});
