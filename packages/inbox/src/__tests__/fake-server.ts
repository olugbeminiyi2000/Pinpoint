import { vi } from "vitest";

export type Reply = { status?: number; body?: unknown; text?: string; headers?: Record<string, string> } | "unreachable";
type Handler = (body: unknown) => Reply;

export type Call = { method: string; path: string; body: unknown };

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

export function openAt(address: string): void {
  window.history.replaceState(null, "", address);
}

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  Owner: ["view", "comment", "reply", "claim", "release_any", "fix", "answer", "wont_do", "accept", "accept_own", "pass_on", "report", "settings", "people", "keys", "roles"],
  Admin: ["view", "comment", "reply", "claim", "release_any", "fix", "answer", "wont_do", "accept", "accept_own", "pass_on", "report", "settings", "people", "keys", "roles"],
  Developer: ["view", "comment", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"],
  Reviewer: ["view", "comment", "reply", "accept_own", "pass_on"],
  Viewer: ["view", "comment", "reply"],
  CI: ["report"],
};

export function projectCard(key: string, name: string, counts: { waiting?: number; in_progress?: number; fixed?: number; done?: number; for_me?: number } = {}, last: string | null = null, role = "Owner") {
  const { waiting = 0, in_progress = 0, fixed = 0, done = 0, for_me = 0 } = counts;
  return { key, name, comments: waiting + in_progress + fixed + done, for_me, waiting, in_progress, fixed, done, last_comment_at: last, role, permissions: ROLE_PERMISSIONS[role] ?? ["view"], app_address: "http://localhost:3461" };
}

export const cards = (items: unknown[], soleOwner = false) => ({ items, sole_owner: soleOwner });
