// The widget signed in on the app's page (design.md 11.2, M3 step 5, D-109). On a team server the
// widget needs a token: "Sign in" opens a small window on the Pinpoint server, which sends the token
// back to this page; it is kept in this browser for this project and sent with each call. Keeping
// it also sets the loader's remembered switch, so Pinpoint wakes on this app's pages from then on
// (5.2). A local server needs none.

// The words the sign-in window and the widget share; the same as @pinpointjs/shared's (tested), kept
// here because the widget carries no zod (D-047).
export const WIDGET_TOKEN_MESSAGE = "pinpoint:widget-token";
export const WIDGET_TOKEN_PATTERN = /^ppw_[A-Za-z0-9_-]{43}$/;

export type SignIn = { token: string; expiresAt: string; name: string };

type Win = Pick<Window, "localStorage" | "open" | "location">;

const signInKey = (project: string) => `pp:${project}:signin`;
// The loader's remembered switch (loader/src/wake.ts).
const onKey = (project: string) => `pp:${project}:on`;

export function readSignIn(win: Pick<Window, "localStorage">, project: string, now = Date.now()): SignIn | null {
  try {
    const kept: unknown = JSON.parse(win.localStorage.getItem(signInKey(project)) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { token, expiresAt, name } = kept as Record<string, unknown>;
    if (typeof token !== "string" || typeof expiresAt !== "string" || typeof name !== "string") return null;
    // Past its 30 days it is no use; the server would refuse it anyway.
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
    // Storage switched off (some private modes): signed in until the page is left.
  }
}

export function forgetSignIn(win: Pick<Window, "localStorage">, project: string): void {
  try {
    win.localStorage.removeItem(signInKey(project));
  } catch {
    // Nothing kept.
  }
}

// The sign-in window, opened from a press (browsers block windows opened otherwise). Null when the
// browser blocked it anyway.
export function openSignInWindow(win: Win, server: string, project: string): Window | null {
  const url = `${server}/inbox/connect?project=${encodeURIComponent(project)}&origin=${encodeURIComponent(win.location.origin)}`;
  return win.open(url, "pinpoint-sign-in", "popup,width=480,height=720");
}

// A message is a sign-in only if it came from the Pinpoint server's own address, for this project.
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
