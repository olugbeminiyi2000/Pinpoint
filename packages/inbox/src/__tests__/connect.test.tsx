// @vitest-environment jsdom
// The widget's sign-in window (design.md 11.2, M3 step 5, D-109): opened by the widget on an app's
// page with its project and the page's address; signed out it signs in first and comes back; Sign in
// makes a token and hands it to the page that opened it, sent to that address only, then closes.
import { WIDGET_TOKEN_MESSAGE } from "@pinpointjs/shared/account";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, wantedPath } from "../app/app";
import { connectAsk, openerOf } from "../connect/connect-screen";
import { pageOf } from "../lib/pages";
import { changeWords } from "../projects/record-tab";
import { HintProvider } from "../ui/hint";
import { ADA, fakeServer, openAt, refusal } from "./fake-server";

const APP = "http://localhost:3461";
const ADDRESS = `/inbox/connect?project=sample&origin=${encodeURIComponent(APP)}`;
const SIGNED_IN = { "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } } };
const TOKEN = { token: `ppw_${"a".repeat(43)}`, expires_at: "2027-01-21T10:00:00.000Z", project: { key: "sample", name: "Fernleaf Goods" }, person: { name: ADA.name, email: ADA.email } };

function show() {
  return render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
}

// The page that opened the window, standing in for window.opener.
function withOpener() {
  const opener = { postMessage: vi.fn() };
  const close = vi.fn();
  vi.spyOn(openerOf, "get").mockReturnValue(opener);
  vi.spyOn(openerOf, "close").mockImplementation(close);
  return { opener, close };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the widget's sign-in window", () => {
  it("is its own page, outside the inbox's frame", () => {
    expect(pageOf("/connect")).toEqual({ name: "connect" });
    expect(wantedPath({ mode: "team", person: ADA, needs_setup: false }, { name: "connect" })).toBeNull();
  });

  it("takes only a project and an address with nothing after its port", () => {
    expect(connectAsk(new URLSearchParams({ project: "sample", origin: APP }))).toEqual({ project: "sample", origin: APP });
    expect(connectAsk(new URLSearchParams({ project: "sample", origin: `${APP}/page` }))).toBeNull();
    expect(connectAsk(new URLSearchParams({ project: "sample", origin: "not an address" }))).toBeNull();
    expect(connectAsk(new URLSearchParams({ origin: APP }))).toBeNull();
  });

  it("signs in first when signed out, and comes back to the same window", async () => {
    fakeServer({ "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: false } } });
    openAt(ADDRESS);
    show();
    expect(await screen.findByLabelText("Email")).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get("next")).toBe(ADDRESS);
  });

  it("makes a token for the project and address, hands it to that address only, and closes", async () => {
    const { opener, close } = withOpener();
    const server = fakeServer({ ...SIGNED_IN, "POST /api/widget-token": { status: 201, body: TOKEN } });
    openAt(ADDRESS);
    show();
    expect(await screen.findByText(APP, { selector: "dd" })).toBeTruthy();
    expect(screen.getByText("Ada Lovelace", { exact: false, selector: "dd" })).toBeTruthy();
    expect(opener.postMessage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ project: "sample", origin: APP });
    expect(opener.postMessage).toHaveBeenCalledWith({ type: WIDGET_TOKEN_MESSAGE, ...TOKEN }, APP);
    expect(await screen.findByRole("heading", { name: `Pinpoint is signed in on ${APP}` })).toBeTruthy();
  });

  it("shows the server's words when it refuses, and hands nothing over", async () => {
    const { opener, close } = withOpener();
    fakeServer({ ...SIGNED_IN, "POST /api/widget-token": refusal(403, "not_its_address", "This page is not one of the addresses Fernleaf Goods runs at.") });
    openAt(ADDRESS);
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This page is not one of the addresses Fernleaf Goods runs at.");
    expect(opener.postMessage).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("closes on Cancel without making anything", async () => {
    const { close } = withOpener();
    const server = fakeServer(SIGNED_IN);
    openAt(ADDRESS);
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(close).toHaveBeenCalled();
    expect(server.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("says to open it from the app when no page opened it, or the address is incomplete", async () => {
    vi.spyOn(openerOf, "get").mockReturnValue(null);
    fakeServer(SIGNED_IN);
    openAt(ADDRESS);
    show();
    expect(await screen.findByRole("heading", { name: "Open this from your app" })).toBeTruthy();
    expect(screen.getByText(/opened on its own/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
    cleanup();
    withOpener();
    openAt("/inbox/connect?project=sample");
    show();
    expect(await screen.findByText(/missing the project or the app's address/)).toBeTruthy();
  });

  it("is recorded in plain words when an Admin signs someone out of it", () => {
    expect(changeWords({ id: "c1", what: "widget_signed_out", at: "2026-12-22T10:00:00.000Z", by: { id: "1", name: "Ada Lovelace" }, about: { id: "2", name: "Grace Hopper" }, note: "2" } as never)).toContain("Ada Lovelace signed Grace Hopper out of Pinpoint on the app's pages");
  });
});
