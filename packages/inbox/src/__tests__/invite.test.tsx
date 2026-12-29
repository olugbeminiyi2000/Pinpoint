// @vitest-environment jsdom
// Opening an invite link (11.3, D-103): someone new joins with a name, email and password; someone
// signed in joins with one press; a used link says so at once.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/app";
import { HintProvider } from "../ui/hint";
import { ADA, cards, fakeServer, openAt, projectCard, refusal, type Reply } from "./fake-server";

const CODE = "a".repeat(43);
const INVITE = { project: { key: "sample", name: "Fernleaf Goods" }, role: "Developer", invited_by: { name: "Ada Lovelace" }, expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString() };
const GRACE = { id: "7c1f8a52-1b0e-4f7e-9d5e-2a6b9c3d4e5f", name: "Grace Hopper", email: "grace@example.com", owner: false };
const signedOut = { "GET /api/auth/state": { body: { mode: "team", person: null, needs_setup: false } } };

function showApp(routes: Record<string, Reply | ((body: unknown) => Reply)>) {
  const server = fakeServer(routes);
  openAt(`/inbox/invite/${CODE}`);
  render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
  return server;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("opening an invite", () => {
  it("lets someone new join with a name, email and password, then shows their projects", async () => {
    const server = showApp({
      ...signedOut,
      [`GET /api/invites/${CODE}`]: { body: INVITE },
      [`POST /api/invites/${CODE}/accept`]: { status: 201, body: { project: "sample", person: GRACE } },
      "GET /api/projects": { body: cards([projectCard("sample", "Fernleaf Goods", {}, null, "Developer")]) },
    });
    expect(await screen.findByRole("heading", { name: "Join Fernleaf Goods" })).toBeTruthy();
    expect(await screen.findByText(/Ada Lovelace invited you/)).toBeTruthy();
    expect(window.location.pathname).toBe(`/inbox/invite/${CODE}`);
    await userEvent.type(screen.getByLabelText("Your name"), "Grace Hopper");
    await userEvent.type(screen.getByLabelText("Email"), "grace@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Join and sign in" }));
    expect(server.calls.some((c) => c.method === "POST")).toBe(false);
    await userEvent.clear(screen.getByLabelText("Password"));
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Join and sign in" }));
    expect(await screen.findByRole("heading", { name: "Fernleaf Goods" })).toBeTruthy();
    expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Grace Hopper", email: "grace@example.com", password: "correct horse battery" });
    expect(window.location.pathname).toBe("/inbox");
  });

  it("offers someone with an account a way to sign in first and come back", async () => {
    showApp({ ...signedOut, [`GET /api/invites/${CODE}`]: { body: INVITE } });
    const link = await screen.findByRole("link", { name: "Sign in first" });
    expect(link.getAttribute("href")).toBe(`/inbox/sign-in?next=${encodeURIComponent(`/inbox/invite/${CODE}`)}`);
  });

  it("lets someone signed in join with one press, sending nothing about them", async () => {
    const server = showApp({
      "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } },
      [`GET /api/invites/${CODE}`]: { body: INVITE },
      [`POST /api/invites/${CODE}/accept`]: { body: { project: "sample", person: ADA } },
      "GET /api/projects": { body: cards([projectCard("sample", "Fernleaf Goods")]) },
    });
    expect(await screen.findByText("Joining as")).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Join the project" }));
    expect(await screen.findByRole("heading", { name: "Fernleaf Goods" })).toBeTruthy();
    expect(server.calls.find((c) => c.method === "POST")?.body).toBeUndefined();
  });

  it("says when someone signed in is on the project already", async () => {
    showApp({
      "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } },
      [`GET /api/invites/${CODE}`]: { body: INVITE },
      [`POST /api/invites/${CODE}/accept`]: refusal(409, "already_member", "You are on Fernleaf Goods already, as Admin."),
    });
    await userEvent.click(await screen.findByRole("button", { name: "Join the project" }));
    expect((await screen.findByRole("status")).textContent).toContain("You are on Fernleaf Goods already, as Admin.");
  });

  it("signs out someone who is not the one invited, and stays on the invite", async () => {
    const server = showApp({
      "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } },
      [`GET /api/invites/${CODE}`]: { body: INVITE },
      "POST /api/auth/sign-out": { status: 204 },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Not you? Sign out" }));
    expect(await screen.findByRole("button", { name: "Join and sign in" })).toBeTruthy();
    await waitFor(() => expect(server.calls.some((c) => c.path === "/api/auth/sign-out")).toBe(true));
    expect(window.location.pathname).toBe(`/inbox/invite/${CODE}`);
  });

  it("says a used or expired link cannot be used", async () => {
    showApp({ ...signedOut, [`GET /api/invites/${CODE}`]: refusal(404, "link_used", "This invite has been used, cancelled or has expired. Ask whoever sent it for a new one.") });
    expect(await screen.findByRole("heading", { name: "This invite cannot be used" })).toBeTruthy();
    expect(screen.getByText(/Ask whoever sent it for a new one/)).toBeTruthy();
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("is not there in local mode", async () => {
    showApp({
      "GET /api/auth/state": { body: { mode: "local", person: ADA, needs_setup: false } },
      "GET /api/projects": { body: cards([]) },
    });
    expect(await screen.findByRole("heading", { name: "Projects" })).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox");
  });
});
