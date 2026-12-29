// A stand-in for the Pinpoint server in the inbox's tests: each address answers what the test says,
// and every call is kept so a test can check what was sent.
import { vi } from "vitest";

// `text`: sent as it is (the brief's Markdown), in place of `body` as JSON.
export type Reply = { status?: number; body?: unknown; text?: string; headers?: Record<string, string> } | "unreachable";
type Handler = (body: unknown) => Reply;

export type Call = { method: string; path: string; body: unknown };

// `others`: answers any call the routes do not name (a list read with changing filters), or
// undefined for "nothing here".
export function fakeServer(routes: Record<string, Reply | Handler>, others?: (method: string, path: string, body: unknown) => Reply | undefined) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    const route = routes[`${method} ${path}`];
    const reply = typeof route === "function" ? route(body) : (route ?? others?.(method, path, body));
    if (reply === undefined) return new Response(JSON.stringify({ error: { code: "not_found", message: "There is nothing at this address." } }), { status: 404 });
    if (reply === "unreachable") throw new TypeError("Failed to fetch");
    const status = reply.status ?? 200;
    if (reply.text !== undefined) return new Response(reply.text, { status, headers: { "Content-Type": "text/markdown; charset=utf-8", ...reply.headers } });
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), { status, headers: { "Content-Type": "application/json", ...reply.headers } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

export const refusal = (status: number, code: string, message: string): Reply => ({ status, body: { error: { code, message } } });

export const ADA = { id: "4f0a6c1e-6a8e-4c43-9a43-6f5f1b1d2c3a", name: "Ada Lovelace", email: "ada@example.com", owner: true };

// Puts the page at an address of the app.
export function openAt(address: string): void {
  window.history.replaceState(null, "", address);
}

// What each default role holds (design.md 11.6), as the server says it on a card.
export const ROLE_PERMISSIONS: Record<string, string[]> = {
  Owner: ["view", "comment", "reply", "claim", "release_any", "fix", "answer", "wont_do", "accept", "accept_own", "pass_on", "report", "settings", "people", "keys", "roles"],
  Admin: ["view", "comment", "reply", "claim", "release_any", "fix", "answer", "wont_do", "accept", "accept_own", "pass_on", "report", "settings", "people", "keys", "roles"],
  Developer: ["view", "comment", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"],
  Reviewer: ["view", "comment", "reply", "accept_own", "pass_on"],
  Viewer: ["view", "comment", "reply"],
  CI: ["report"],
};

// A project card as the server sends it; `comments` is the sum of the four places.
export function projectCard(key: string, name: string, counts: { waiting?: number; in_progress?: number; fixed?: number; done?: number; for_me?: number } = {}, last: string | null = null, role = "Owner") {
  const { waiting = 0, in_progress = 0, fixed = 0, done = 0, for_me = 0 } = counts;
  return { key, name, comments: waiting + in_progress + fixed + done, for_me, waiting, in_progress, fixed, done, last_comment_at: last, role, permissions: ROLE_PERMISSIONS[role] ?? ["view"], app_address: "http://localhost:3461" };
}

// The home's list as the server sends it.
export const cards = (items: unknown[], soleOwner = false) => ({ items, sole_owner: soleOwner });
