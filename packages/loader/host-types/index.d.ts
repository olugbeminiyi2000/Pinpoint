import type { PinpointHub } from "./api";

export * from "./api";

declare global {
  interface Window {
    __pinpoint?: PinpointHub;
  }
}
