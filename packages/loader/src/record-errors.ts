// Records the page's last errors (design.md 5.3): uncaught errors, promises nobody caught, and
// what the app itself reports with console.error.
import type { ErrorRecord } from "@pinpointjs/shared";
import { cut } from "./cut";
import type { RingBuffer } from "./ring-buffer";

function messageOf(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function recordErrors(win: Window & typeof globalThis, buffer: RingBuffer<ErrorRecord>): void {
  const add = (kind: ErrorRecord["kind"], message: string, source: string | null) =>
    buffer.push({ kind, message: cut(message, 2000), source: source ? cut(source, 2048) : null, at: new Date().toISOString() });

  win.addEventListener("error", (event) => {
    try {
      // An image or script that failed to load also fires "error", without a message: not an error in code.
      if (!(event instanceof ErrorEvent)) return;
      const source = event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : null;
      add("error", event.error ? messageOf(event.error) : event.message, source);
    } catch {
      // never in the app's way
    }
  });
  win.addEventListener("unhandledrejection", (event) => {
    try {
      add("rejection", messageOf(event.reason), null);
    } catch {
      // as above
    }
  });
  const consoleError = win.console.error;
  win.console.error = function (...args: unknown[]) {
    try {
      add("console", args.map(messageOf).join(" "), null);
    } catch {
      // as above
    }
    return consoleError.apply(this, args);
  };
}
