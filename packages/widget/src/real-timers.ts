// The browser's own timers, as they were when the widget's bundle started (D-186). The bundle
// takes every bare setTimeout, setInterval, requestAnimationFrame (and their clear functions)
// from here (esbuild's inject, bundle-options.mjs), so the freezer (pick/freeze.ts), which wraps
// the page's, never holds the widget's own: its tooltips, outline and form go on while the page
// is frozen. Preact's effects and the picture library get these too.
const w = window;
export const setTimeout = w.setTimeout.bind(w) as typeof globalThis.setTimeout;
export const clearTimeout = w.clearTimeout.bind(w) as typeof globalThis.clearTimeout;
export const setInterval = w.setInterval.bind(w) as typeof globalThis.setInterval;
export const clearInterval = w.clearInterval.bind(w) as typeof globalThis.clearInterval;
export const requestAnimationFrame = w.requestAnimationFrame.bind(w) as typeof globalThis.requestAnimationFrame;
export const cancelAnimationFrame = w.cancelAnimationFrame.bind(w) as typeof globalThis.cancelAnimationFrame;
