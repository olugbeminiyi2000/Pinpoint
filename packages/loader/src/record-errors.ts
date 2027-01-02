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
      if (!(event instanceof ErrorEvent)) return;
      const source = event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : null;
      add("error", event.error ? messageOf(event.error) : event.message, source);
    } catch {
    }
  });
  win.addEventListener("unhandledrejection", (event) => {
    try {
      add("rejection", messageOf(event.reason), null);
    } catch {
    }
  });
  const consoleError = win.console.error;
  win.console.error = function (...args: unknown[]) {
    try {
      add("console", args.map(messageOf).join(" "), null);
    } catch {
    }
    return consoleError.apply(this, args);
  };
}
