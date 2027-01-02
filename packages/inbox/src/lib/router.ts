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

export function navigate(to: string, { replace = false }: { replace?: boolean } = {}): void {
  const address = to.startsWith("/") && !to.startsWith(BASE) ? `${BASE}${to === "/" ? "" : to}` : to;
  if (replace) window.history.replaceState(null, "", address);
  else window.history.pushState(null, "", address);
  for (const listener of listeners) listener();
}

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

export function safeNext(next: string | null): string | null {
  if (!next) return null;
  return next === BASE || next.startsWith(`${BASE}/`) || next.startsWith("/saved/") ? next : null;
}

export const pageLoad = { open: (address: string) => window.location.assign(address) };

export function goTo(address: string): void {
  if (address.startsWith("/saved/")) pageLoad.open(address);
  else navigate(address, { replace: true });
}
