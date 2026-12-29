// @vitest-environment jsdom
// The widget signed in on a team server (design.md 11.2, M3 step 5, D-109): signed out, it says so
// with a Sign in button and Comment opens the sign-in window; the window's answer signs it in; Help
// says who it is signed in as, with Sign out.
import { render } from "preact";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PinpointHub } from "@pinpointjs/loader";
import { SendError, type ApiClient } from "../../send/api-client";
import type { Outbox } from "../../send/outbox";
import { readSignIn, saveSignIn, WIDGET_TOKEN_MESSAGE } from "../../send/sign-in";
import { App } from "../app";

const SERVER = "http://localhost:3475";
const TOKEN = `ppw_${"a".repeat(43)}`;
const LATER = new Date(Date.now() + 30 * 86_400_000).toISOString();
const SETTINGS = { key: "sample", comment_max_chars: 4000 };

let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  root = document.createElement("div");
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.restoreAllMocks();
});

const hub: PinpointHub = {
  version: 1,
  project: "sample",
  server: SERVER,
  build: { project: "sample", mode: "dev", environment: "local", commit: null, changed: true },
  requests: () => [],
  errors: () => [],
  steps: () => [],
  context: () => ({}),
  setContext: () => {},
  launcher: { hide: () => {}, show: () => {} },
  isOurs: () => false,
  intercept: null,
  asked: true,
};

const signedOut = () => vi.fn().mockRejectedValue(new SendError("Sign in to leave comments on this app.", true, true));
const signedOutApi = () => ({ project: signedOut(), pins: signedOut(), permissions: signedOut(), access: signedOut(), signOut: vi.fn().mockResolvedValue(undefined) }) as unknown as ApiClient;
const signedInApi = () => ({ project: vi.fn().mockResolvedValue(SETTINGS), pins: vi.fn().mockResolvedValue({ items: [], more: false }), permissions: vi.fn().mockResolvedValue(["view"]), access: vi.fn().mockResolvedValue({ permissions: ["view"], extrasMost: 5 }), signOut: vi.fn().mockResolvedValue(undefined) }) as unknown as ApiClient;

const draw = (api: ApiClient) => {
  const outbox = { send: vi.fn() } as unknown as Outbox;
  render(<App hub={hub} win={window} api={api} outbox={outbox} ours={(node) => node instanceof Node && root.contains(node)} onTurnOff={vi.fn()} />, root);
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const noticeText = () => root.querySelector(".notice-text")?.textContent;
const noticeAction = () => root.querySelector<HTMLButtonElement>(".notice .notice-action");
// Signed out, the bar is folded: its small button is the way in.
const foldButton = () => root.querySelector<HTMLButtonElement>(".folded .fold-button")!;

it("says to sign in when the server wants it, and the Sign in button opens the sign-in window", async () => {
  saveSignIn(window, "sample", { token: TOKEN, expiresAt: LATER, name: "Ada Lovelace" });
  const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
  draw(signedOutApi());
  await vi.waitFor(() => expect(noticeText()).toBe("Sign in to leave comments on this app."));
  // What was kept no longer works, so it is forgotten.
  expect(readSignIn(window, "sample")).toBeNull();
  // Asked to pick (Alt+C) before the server answered: signed out, the bar folds into its button.
  expect(root.querySelector(".toolbar")).toBeNull();
  expect(root.querySelector(".folded")?.className).toBe("folded");
  expect(noticeAction()?.textContent).toBe("Sign in");
  noticeAction()!.click();
  expect(open).toHaveBeenCalledWith(`${SERVER}/inbox/connect?project=sample&origin=${encodeURIComponent(window.location.origin)}`, "pinpoint-sign-in", "popup,width=480,height=720");
});

it("opens the sign-in window from Comment while signed out, and says so when the browser blocks it", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  draw(signedOutApi());
  await vi.waitFor(() => expect(noticeText()).toBe("Sign in to leave comments on this app."));
  foldButton().click();
  await settle();
  expect(open).toHaveBeenCalledTimes(1);
  expect(noticeText()).toMatch(/^Your browser blocked Pinpoint's sign-in window\./);
  expect(noticeAction()?.textContent).toBe("Sign in");
});

it("is signed in by the window's answer from the Pinpoint server, and only that", async () => {
  const api = signedOutApi();
  draw(api);
  await vi.waitFor(() => expect(noticeText()).toBe("Sign in to leave comments on this app."));
  const data = { type: WIDGET_TOKEN_MESSAGE, token: TOKEN, expires_at: LATER, project: { key: "sample", name: "Fernleaf Goods" }, person: { name: "Ada Lovelace", email: "ada@example.com" } };
  window.dispatchEvent(new MessageEvent("message", { origin: "http://evil.example", data }));
  await settle();
  expect(readSignIn(window, "sample")).toBeNull();
  (api.project as ReturnType<typeof vi.fn>).mockResolvedValue(SETTINGS);
  (api.pins as ReturnType<typeof vi.fn>).mockResolvedValue({ items: [], more: false });
  (api.permissions as ReturnType<typeof vi.fn>).mockResolvedValue(["view"]);
  const pinReads = (api.pins as ReturnType<typeof vi.fn>).mock.calls.length;
  window.dispatchEvent(new MessageEvent("message", { origin: SERVER, data }));
  await vi.waitFor(() => expect(noticeText()).toBe("Signed in as Ada Lovelace"));
  expect(readSignIn(window, "sample")?.token).toBe(TOKEN);
  expect(localStorage.getItem("pp:sample:on")).toBe("1");
  // The project and the page's pins are read again with the new sign-in.
  expect(api.project).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect((api.pins as ReturnType<typeof vi.fn>).mock.calls.length).toBe(pinReads + 1));
  await vi.waitFor(() => expect(root.querySelector(".pins-button")?.textContent).toBe("0"));
});

it("says in Help who it is signed in as, and signs out from there", async () => {
  saveSignIn(window, "sample", { token: TOKEN, expiresAt: LATER, name: "Ada Lovelace" });
  const api = signedInApi();
  draw(api);
  await settle();
  root.querySelector<HTMLButtonElement>('[aria-label="How to use Pinpoint"]')!.click();
  await settle();
  const row = root.querySelector(".help-account")!;
  expect(row.textContent).toContain("Signed in as Ada Lovelace");
  // At the top, straight under the panel's heading.
  expect(root.querySelector(".help-head")?.nextElementSibling).toBe(row);
  row.querySelector<HTMLButtonElement>("button")!.click();
  await vi.waitFor(() => expect(noticeText()).toBe("Signed out of Pinpoint on this app."));
  expect(api.signOut).toHaveBeenCalledTimes(1);
  expect(readSignIn(window, "sample")).toBeNull();
  expect(noticeText()).toBe("Signed out of Pinpoint on this app.");
  expect(root.querySelector(".help-account")).toBeNull();
  // Picking stops and the bar folds back into its small button.
  expect(root.querySelector(".toolbar")).toBeNull();
  expect(root.querySelector(".folded")?.className).toBe("folded");
});

it("shows no account in Help when it is not signed in (a local server)", async () => {
  draw(signedInApi());
  await settle();
  root.querySelector<HTMLButtonElement>('[aria-label="How to use Pinpoint"]')!.click();
  await settle();
  expect(root.querySelector(".help-panel, .help")).not.toBeNull();
  expect(root.querySelector(".help-account")).toBeNull();
});
