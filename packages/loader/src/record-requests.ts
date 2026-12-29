// Records the page's last requests (design.md 5.3): method, address, status, time taken and
// declared size. Never a body (rule 5).
//
// fetch and XMLHttpRequest are wrapped, not replaced: the wrapper calls the browser's own function
// and hands back exactly what it gave, the same promise or the same object, so the app sees no
// difference. The record is filled in when the answer arrives.
import type { RequestRecord } from "@pinpointjs/shared";
import type { RingBuffer } from "./ring-buffer";

export type OnRequest = (method: string) => void;

const now = () => performance.now();
const sizeOf = (value: string | null) => {
  const n = value === null ? NaN : Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export function recordRequests(win: Window & typeof globalThis, buffer: RingBuffer<RequestRecord>, skip: (url: string) => boolean, onRequest: OnRequest): void {
  const start = (method: string, url: string): ((status: number | null, bytes: number | null) => void) | null => {
    if (skip(url)) return null;
    const began = now();
    const record: RequestRecord = { method: method.toUpperCase(), url: url.slice(0, 2048), status: null, ms: null, bytes: null, at: new Date().toISOString() };
    buffer.push(record);
    onRequest(record.method);
    return (status, bytes) => {
      record.status = status;
      record.ms = Math.round(now() - began);
      record.bytes = bytes;
    };
  };

  const fetch = win.fetch;
  if (typeof fetch === "function") {
    win.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
      // eslint-disable-next-line prefer-rest-params -- passes on exactly what the app passed
      const answer = fetch.apply(this, arguments as unknown as [RequestInfo | URL, RequestInit?]);
      try {
        const request = typeof input === "object" && "method" in input ? input : null;
        const url = request ? request.url : String(input);
        const done = start(init?.method ?? request?.method ?? "GET", new URL(url, win.location.href).href);
        if (done) {
          answer.then(
            (response) => done(response.status, sizeOf(response.headers.get("content-length"))),
            () => done(null, null),
          );
        }
      } catch {
        // Recording never gets in the app's way.
      }
      return answer;
    } as typeof fetch;
  }

  const Xhr = win.XMLHttpRequest;
  if (typeof Xhr === "function") {
    const opened = new WeakMap<XMLHttpRequest, [string, string]>();
    const open = Xhr.prototype.open;
    const send = Xhr.prototype.send;
    Xhr.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL) {
      try {
        opened.set(this, [method, new URL(String(url), win.location.href).href]);
      } catch {
        // as above
      }
      // eslint-disable-next-line prefer-rest-params
      return open.apply(this, arguments as unknown as Parameters<typeof open>);
    } as typeof open;
    Xhr.prototype.send = function (this: XMLHttpRequest) {
      try {
        const what = opened.get(this);
        const done = what ? start(what[0], what[1]) : null;
        if (done) {
          this.addEventListener("loadend", () => {
            let bytes: number | null = null;
            try {
              bytes = sizeOf(this.getResponseHeader("content-length"));
            } catch {
              bytes = null;
            }
            done(this.status || null, bytes);
          });
        }
      } catch {
        // as above
      }
      // eslint-disable-next-line prefer-rest-params
      return send.apply(this, arguments as unknown as Parameters<typeof send>);
    };
  }
}
