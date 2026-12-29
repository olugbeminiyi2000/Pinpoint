// The app's few screens are told apart by the address after /inbox (D-093). This is all the
// routing they need: the current address, going to another, and the Back button working.
import { useSyncExternalStore, type MouseEvent } from "react";

export const BASE = "/inbox";

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

// The address as the app sees it: "/sign-in", "/reset/abc", "/" for the home screen.
export function currentPath(): string {
  const path = window.location.pathname;
  const inside = path === BASE ? "/" : path.startsWith(`${BASE}/`) ? path.slice(BASE.length) : path;
  return inside.replace(/\/+$/, "") || "/";
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath, currentPath);
}

export function useSearch(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  return new URLSearchParams(search);
}

// Goes to another screen of the app. `replace` when the screen just left should not be returned
// to with Back (a sign-in page once signed in).
export function navigate(to: string, { replace = false }: { replace?: boolean } = {}): void {
  const address = to.startsWith("/") && !to.startsWith(BASE) ? `${BASE}${to === "/" ? "" : to}` : to;
  if (replace) window.history.replaceState(null, "", address);
  else window.history.pushState(null, "", address);
  for (const listener of listeners) listener();
}

// A link to another screen of the app: a real address (so it can be opened in a new tab or
// copied), followed inside the app without a page load when clicked plainly.
export function appLink(to: string): { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void } {
  return {
    href: `${BASE}${to === "/" ? "" : to}`,
    onClick: (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(to);
      document.documentElement.scrollTop = 0;
    },
  };
}

// Where to go after signing in: only the inbox or a saved page, so never another site ("//site"
// and "https://site" start with neither).
export function safeNext(next: string | null): string | null {
  if (!next) return null;
  return next === BASE || next.startsWith(`${BASE}/`) || next.startsWith("/saved/") ? next : null;
}

// A full page load, for the server's own pages. Kept on an object so a test can watch it: a test
// page cannot really be left.
export const pageLoad = { open: (address: string) => window.location.assign(address) };

// The saved-comments pages are the server's, not the app's: a full page load.
export function goTo(address: string): void {
  if (address.startsWith("/saved/")) pageLoad.open(address);
  else navigate(address, { replace: true });
}
