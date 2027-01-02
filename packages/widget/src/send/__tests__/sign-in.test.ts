// @vitest-environment jsdom
import * as shared from "@pinpointjs/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { beginReview, forgetSignIn, openSignInWindow, readSignIn, saveSignIn, signInFrom, WIDGET_TOKEN_MESSAGE, WIDGET_TOKEN_PATTERN } from "../sign-in";

const SERVER = "http://localhost:3475";
const TOKEN = `ppw_${"a".repeat(43)}`;
const LATER = "2027-01-21T10:00:00.000Z";
const NOW = Date.parse("2026-12-22T10:00:00.000Z");
const message = (data: Record<string, unknown> = {}, origin = SERVER) => ({ origin, data: { type: WIDGET_TOKEN_MESSAGE, token: TOKEN, expires_at: LATER, project: { key: "sample", name: "Fernleaf Goods" }, person: { name: "Ada Lovelace", email: "ada@example.com" }, ...data } });

afterEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("the widget's sign-in", () => {
  it("opens local reviews without sending a code and keeps the host page's query", async () => {
    window.history.replaceState({ page: 2 }, "", "/orders?page=2&pp=review#pp_review=local");
    await beginReview(window, { project: "sample", server: SERVER });
    expect(window.location.href).toBe(window.location.origin + "/orders?page=2");
    expect(window.history.state).toEqual({ page: 2 });
    expect(Number(sessionStorage.getItem("pp:sample:on"))).toBeGreaterThan(Date.now());
    expect(localStorage.length).toBe(0);
  });

  it("rejects a missing code without activating the tab", async () => {
    window.history.replaceState(null, "", "/?pp=review");
    await expect(beginReview(window, { project: "sample", server: SERVER })).rejects.toThrow();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });

  it("shares its words with the sign-in window", () => {
    expect(WIDGET_TOKEN_MESSAGE).toBe(shared.WIDGET_TOKEN_MESSAGE);
    expect(WIDGET_TOKEN_PATTERN.source).toBe(shared.WIDGET_TOKEN_PATTERN.source);
  });

  it("is kept for its project, wakes Pinpoint on the app's pages, and is forgotten on sign out", () => {
    saveSignIn(window, "sample", { token: TOKEN, expiresAt: LATER, name: "Ada Lovelace" });
    expect(readSignIn(window, "sample", NOW)).toEqual({ token: TOKEN, expiresAt: LATER, name: "Ada Lovelace" });
    expect(readSignIn(window, "other", NOW)).toBeNull();
    expect(localStorage.getItem("pp:sample:on")).toBe("1");
    forgetSignIn(window, "sample");
    expect(readSignIn(window, "sample", NOW)).toBeNull();
  });

  it("is no use once it has run out, or when what is kept is not a sign-in", () => {
    saveSignIn(window, "sample", { token: TOKEN, expiresAt: LATER, name: "Ada Lovelace" });
    expect(readSignIn(window, "sample", Date.parse(LATER))).toBeNull();
    localStorage.setItem("pp:sample:signin", "not json");
    expect(readSignIn(window, "sample", NOW)).toBeNull();
    localStorage.setItem("pp:sample:signin", JSON.stringify({ token: TOKEN }));
    expect(readSignIn(window, "sample", NOW)).toBeNull();
  });

  it("opens the sign-in window for the project and this page's address", () => {
    const open = vi.fn().mockReturnValue(null);
    expect(openSignInWindow({ localStorage, open, location: { origin: "http://localhost:3461" } as Location }, SERVER, "sample")).toBeNull();
    expect(open).toHaveBeenCalledWith(`${SERVER}/inbox/connect?project=sample&origin=${encodeURIComponent("http://localhost:3461")}`, "pinpoint-sign-in", "popup,width=480,height=720");
  });

  it("takes a sign-in only from the Pinpoint server, for this project, in the right shape", () => {
    expect(signInFrom(message(), SERVER, "sample")).toEqual({ token: TOKEN, expiresAt: LATER, name: "Ada Lovelace" });
    expect(signInFrom(message({}, "http://evil.example"), SERVER, "sample")).toBeNull();
    expect(signInFrom(message({ project: { key: "other" } }), SERVER, "sample")).toBeNull();
    expect(signInFrom(message({ type: "something else" }), SERVER, "sample")).toBeNull();
    expect(signInFrom(message({ token: "ppk_notawidgettoken" }), SERVER, "sample")).toBeNull();
    expect(signInFrom(message({ expires_at: 5 }), SERVER, "sample")).toBeNull();
    expect(signInFrom({ origin: SERVER, data: "text" }, SERVER, "sample")).toBeNull();
  });
});
