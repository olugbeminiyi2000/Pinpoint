import type { PinpointHub } from "@pinpointjs/loader";

export const WIDGET_TOKEN_MESSAGE = "pinpoint:widget-token";
export const WIDGET_TOKEN_PATTERN = /^ppw_[A-Za-z0-9_-]{43}$/;

export type SignIn = { token: string; expiresAt: string; name: string };

type Win = Pick<Window, "localStorage" | "open" | "location">;
type BrowserStorage = Pick<Window, "localStorage" | "sessionStorage">;

const signInKey = (project: string) => `pp:${project}:signin`;
const onKey = (project: string) => `pp:${project}:on`;

export function readSignIn(win: BrowserStorage, project: string, now = Date.now()): SignIn | null {
  try {
    const key = signInKey(project);
    const kept: unknown = JSON.parse(win.sessionStorage.getItem(key) ?? win.localStorage.getItem(key) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { token, expiresAt, name } = kept as Record<string, unknown>;
    if (typeof token !== "string" || typeof expiresAt !== "string" || typeof name !== "string") return null;
    return Date.parse(expiresAt) > now ? { token, expiresAt, name } : null;
  } catch {
    return null;
  }
}

export function saveSignIn(win: BrowserStorage, project: string, signIn: SignIn): void {
  try {
    win.sessionStorage.removeItem(signInKey(project));
    win.sessionStorage.removeItem(onKey(project));
    win.localStorage.setItem(signInKey(project), JSON.stringify(signIn));
    win.localStorage.setItem(onKey(project), "1");
  } catch {
  }
}

export function forgetSignIn(win: BrowserStorage, project: string): void {
  try {
    if (win.sessionStorage.getItem(signInKey(project))) {
      win.sessionStorage.removeItem(signInKey(project));
      win.sessionStorage.removeItem(onKey(project));
    } else win.localStorage.removeItem(signInKey(project));
  } catch {
  }
}

export function openSignInWindow(win: Win, server: string, project: string): Window | null {
  const url = `${server}/inbox/connect?project=${encodeURIComponent(project)}&origin=${encodeURIComponent(win.location.origin)}`;
  return win.open(url, "pinpoint-sign-in", "popup,width=480,height=720");
}

export function signInFrom(event: Pick<MessageEvent, "origin" | "data">, server: string, project: string): SignIn | null {
  if (event.origin !== new URL(server).origin) return null;
  const data: unknown = event.data;
  if (typeof data !== "object" || data === null) return null;
  const { type, token, expires_at: expiresAt, project: forProject, person } = data as Record<string, unknown>;
  if (type !== WIDGET_TOKEN_MESSAGE || typeof token !== "string" || !WIDGET_TOKEN_PATTERN.test(token) || typeof expiresAt !== "string") return null;
  if (typeof forProject !== "object" || forProject === null || (forProject as { key?: unknown }).key !== project) return null;
  const name = typeof person === "object" && person !== null && typeof (person as { name?: unknown }).name === "string" ? (person as { name: string }).name : "you";
  return { token, expiresAt, name };
}

export async function beginReview(win: Window, hub: Pick<PinpointHub, "project" | "server" | "reviewCode">): Promise<void> {
  const { project, server } = hub;
  let code = hub.reviewCode;
  delete hub.reviewCode;
  if (code === undefined) {
    const url = new URL(win.location.href);
    if (url.searchParams.get("pp") !== "review") return;
    code = new URLSearchParams(url.hash.slice(1)).get("pp_review") ?? "";
    url.searchParams.delete("pp");
    if (url.hash.startsWith("#pp_review=")) url.hash = "";
    win.history.replaceState(win.history.state, "", url);
  }
  const key = onKey(project);
  win.sessionStorage.removeItem(key);
  win.sessionStorage.removeItem(signInKey(project));
  if (!code) throw new Error();
  if (code === "local") {
    win.sessionStorage.setItem(key, String(Date.now() + 8 * 60 * 60 * 1000));
    return;
  }
  const response = await win.fetch(server + "/api/reviews/exchange?project=" + encodeURIComponent(project), {
    method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify(code),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error();
  const { token, expires_at: expiresAt, name } = await response.json();
  if (!WIDGET_TOKEN_PATTERN.test(token) || typeof name !== "string" || !(Date.parse(expiresAt) > Date.now())) throw new Error();
  win.sessionStorage.setItem(signInKey(project), JSON.stringify({ token, expiresAt, name }));
  win.sessionStorage.setItem(key, String(Date.parse(expiresAt)));
}

export function endReview(win: Window, project: string): void {
  try {
    win.sessionStorage.removeItem(signInKey(project));
    win.sessionStorage.removeItem(onKey(project));
    win.localStorage.removeItem(onKey(project));
  } catch {
  }
  const url = new URL(win.location.href);
  url.searchParams.delete("pp");
  url.searchParams.delete("pp_open");
  win.history.replaceState(win.history.state, "", url);
  win.location.reload();
}
