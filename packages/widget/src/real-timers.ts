const w = window;
export const setTimeout = w.setTimeout.bind(w) as typeof globalThis.setTimeout;
export const clearTimeout = w.clearTimeout.bind(w) as typeof globalThis.clearTimeout;
export const setInterval = w.setInterval.bind(w) as typeof globalThis.setInterval;
export const clearInterval = w.clearInterval.bind(w) as typeof globalThis.clearInterval;
export const requestAnimationFrame = w.requestAnimationFrame.bind(w) as typeof globalThis.requestAnimationFrame;
export const cancelAnimationFrame = w.cancelAnimationFrame.bind(w) as typeof globalThis.cancelAnimationFrame;
