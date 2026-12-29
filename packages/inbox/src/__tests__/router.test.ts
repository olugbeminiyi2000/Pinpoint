// @vitest-environment jsdom
// The app's addresses (router.ts): where it may go after signing in is only ever this server.
import { describe, expect, it } from "vitest";
import { currentPath, safeNext } from "../lib/router";

describe("going on after sign-in", () => {
  it("goes to the inbox or a saved page", () => {
    expect(safeNext("/inbox")).toBe("/inbox");
    expect(safeNext("/inbox/somewhere")).toBe("/inbox/somewhere");
    expect(safeNext("/saved/sample/SAMPLE-3")).toBe("/saved/sample/SAMPLE-3");
  });

  it("never to another site, or anywhere else on this one", () => {
    for (const next of [null, "", "https://evil.example", "//evil.example/saved/x", "/\\evil.example", "javascript:alert(1)", "/api/auth/sign-out", "/inboxes", "saved/x"]) {
      expect(safeNext(next), String(next)).toBeNull();
    }
  });
});

describe("the address inside the app", () => {
  it("is read after /inbox", () => {
    window.history.replaceState(null, "", "/inbox");
    expect(currentPath()).toBe("/");
    window.history.replaceState(null, "", "/inbox/reset/abc/");
    expect(currentPath()).toBe("/reset/abc");
  });
});
