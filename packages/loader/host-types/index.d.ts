// The loader's types as a host app sees them (api.d.ts), and window.__pinpoint, which exists only
// while Pinpoint is awake, so `window.__pinpoint?.setContext(...)` does nothing for everyone else.
// Kept apart from api.d.ts so the type tests can check the types beside the loader's own window
// declaration.
import type { PinpointHub } from "./api";

export * from "./api";

declare global {
  interface Window {
    __pinpoint?: PinpointHub;
  }
}
