export const WIDGET_TOKEN_MESSAGE = "pinpoint:widget-token";
export const WIDGET_TOKEN_PATTERN = /^ppw_[A-Za-z0-9_-]{43}$/;

export type SignIn = { token: string; expiresAt: string; name: string };

type Win = Pick<Window, "localStorage" | "open" | "location">;

const signInKey = (project: string) => `pp:${project}:signin`;
const onKey = (project: string) => `pp:${project}:on`;

export function readSignIn(win: Pick<Window, "localStorage">, project: string, now = Date.now()): SignIn | null {
  try {
    const kept: unknown = JSON.parse(win.localStorage.getItem(signInKey(project)) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { token, expiresAt, name } = kept as Record<string, unknown>;
    if (typeof token !== "string" || typeof expiresAt !== "string" || typeof name !== "string") return null;
    return Date.parse(expiresAt) > now ? { token, expiresAt, name } : null;
  } catch {
    return null;
  }
}

export function saveSignIn(win: Pick<Window, "localStorage">, project: string, signIn: SignIn): void {
  try {
    win.localStorage.setItem(signInKey(project), JSON.stringify(signIn));
    win.localStorage.setItem(onKey(project), "1");
  } catch {
  }
}

export function forgetSignIn(win: Pick<Window, "localStorage">, project: string): void {
  try {
    win.localStorage.removeItem(signInKey(project));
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
