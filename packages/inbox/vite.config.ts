import { defineConfig } from "vite";

const SERVER = process.env.PINPOINT_SERVER ?? "http://localhost:3475";

export default defineConfig({
  base: "/inbox/",
  esbuild: { jsx: "automatic" },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "assets",
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    rollupOptions: {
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
