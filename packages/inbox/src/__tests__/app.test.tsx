// @vitest-environment jsdom
// The inbox app (D-093): which screen shows for each state of the server, signing in and out, and
// going back where one was going.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/app";
import { pageLoad } from "../lib/router";
import { HintProvider } from "../ui/hint";
import { ADA, fakeServer, openAt, projectCard, refusal } from "./fake-server";

const PROJECTS = { sole_owner: false, items: [projectCard("sample", "Fernleaf Goods", { waiting: 5, in_progress: 2, fixed: 1, done: 4 }, "2026-12-20T10:00:00.000Z")] };

function show() {
  return render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("opening the inbox", () => {
  it("shows setup on a team server nobody has set up, whatever address was opened", async () => {
    fakeServer({ "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: true } } });
    openAt("/inbox");
    show();
    expect(await screen.findByRole("heading", { name: "Set up Pinpoint" })).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox/setup");
  });

  it("has the screen's own address the moment that screen appears, not a moment later", async () => {
    fakeServer({ "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: true } } });
    openAt("/inbox");
    // Noted as soon as the heading is put on the page, before anything that runs after drawing.
    let addressWhenShown: string | null = null;
    const watcher = new MutationObserver(() => {
      if (addressWhenShown === null && document.querySelector("h1")?.textContent === "Set up Pinpoint") addressWhenShown = window.location.pathname;
    });
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    show();
    await screen.findByRole("heading", { name: "Set up Pinpoint" });
    watcher.disconnect();
    expect(addressWhenShown).toBe("/inbox/setup");
  });

  it("asks a signed-out person to sign in, keeping where they were going", async () => {
    fakeServer({ "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: false } } });
    openAt("/inbox/somewhere");
    show();
    expect(await screen.findByRole("heading", { name: "Sign in to Pinpoint" })).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox/sign-in");
    expect(new URLSearchParams(window.location.search).get("next")).toBe("/inbox/somewhere");
  });

  it("shows the projects to someone signed in", async () => {
    fakeServer({ "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } }, "GET /api/projects": { body: PROJECTS } });
    openAt("/inbox/sign-in");
    show();
    expect(await screen.findByRole("heading", { name: "Fernleaf Goods" })).toBeTruthy();
    expect(screen.getByText("12 comments")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open comments" }).getAttribute("href")).toBe("/inbox/projects/sample/comments");
    expect(window.location.pathname).toBe("/inbox");
  });

  it("says plainly when the server cannot be reached, and tries again", async () => {
    const server = fakeServer({ "GET /api/auth/state": "unreachable" });
    openAt("/inbox");
    show();
    expect(await screen.findByRole("heading", { name: "Pinpoint could not open" })).toBeTruthy();
    expect(screen.getByText(/cannot be reached/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/api\/|404|500|fetch/i);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(server.calls.filter((c) => c.path === "/api/auth/state")).toHaveLength(2);
  });
});

describe("local mode (design.md 15)", () => {
  it("goes straight home, says the mode, and its menu says why there is no signing out", async () => {
    fakeServer({
      "GET /api/auth/state": { body: { mode: "local", person: { ...ADA, name: "Local reviewer" }, needs_setup: false } },
      "GET /api/projects": { body: PROJECTS },
    });
    openAt("/inbox/sign-in");
    show();
    expect(await screen.findByText("Local mode")).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox");
    const trigger = screen.getByRole("button", { name: "Local reviewer: account menu" });
    expect(trigger.textContent).toBe("LR");
    expect(screen.queryByText("Local reviewer")).toBeNull();
    await userEvent.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Local reviewer")).toBeTruthy();
    expect(within(menu).getByText("Pinpoint runs on this computer only, so there is no signing in or out.").closest("[hidden]")).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: "Sign out" })).toBeNull();
    expect(within(menu).queryByText(ADA.email)).toBeNull();
  });
});

describe("signing in and out", () => {
  it("signs in, then lands home", async () => {
    const server = fakeServer({
      "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: false } },
      "POST /api/auth/sign-in": { body: ADA },
      "GET /api/projects": { body: PROJECTS },
    });
    openAt("/inbox/sign-in");
    show();
    await userEvent.type(await screen.findByLabelText("Email"), "Ada@Example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Projects" })).toBeTruthy();
    // Sent as the server keeps emails: trimmed and in small letters.
    expect(server.calls.find((c) => c.path === "/api/auth/sign-in")?.body).toEqual({ email: "ada@example.com", password: "correct horse battery" });
    expect(window.location.pathname).toBe("/inbox");
  });

  it("goes on to a saved page it was sent from, and nowhere else", async () => {
    fakeServer({ "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: false } }, "POST /api/auth/sign-in": { body: ADA } });
    const open = vi.spyOn(pageLoad, "open").mockImplementation(() => {});
    openAt("/inbox/sign-in?next=%2Fsaved%2Fsample%2FSAMPLE-3");
    show();
    await userEvent.type(await screen.findByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("/saved/sample/SAMPLE-3"));
    open.mockRestore();
  });

  it("signs out from the person menu", async () => {
    const server = fakeServer({
      "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } },
      "GET /api/projects": { body: PROJECTS },
      "POST /api/auth/sign-out": { status: 204 },
    });
    openAt("/inbox");
    show();
    const trigger = await screen.findByRole("button", { name: "Ada Lovelace: account menu" });
    expect(trigger.textContent).toBe("AL");
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
    // No bar (D-106): only the round button, in its fixed corner.
    expect(screen.queryByRole("link", { name: "Pinpoint home" })).toBeNull();
    expect(trigger.closest(".account-corner")).toBeTruthy();
    await userEvent.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Ada Lovelace")).toBeTruthy();
    expect(within(menu).getByText("ada@example.com")).toBeTruthy();
    expect(within(menu).getByText("Owner")).toBeTruthy();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Sign in to Pinpoint" })).toBeTruthy();
    expect(server.calls.some((c) => c.method === "POST" && c.path === "/api/auth/sign-out")).toBe(true);
    expect(window.location.pathname).toBe("/inbox/sign-in");
  });

  it("shows the server's words when sign-in is refused", async () => {
    fakeServer({
      "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: false } },
      "POST /api/auth/sign-in": refusal(429, "slowed", "Too many wrong tries. Wait 30 seconds, then try again."),
    });
    openAt("/inbox/sign-in");
    show();
    await userEvent.type(await screen.findByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "nope nope nope");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Too many wrong tries. Wait 30 seconds, then try again.");
    // The button can be pressed again once the answer is in.
    expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
