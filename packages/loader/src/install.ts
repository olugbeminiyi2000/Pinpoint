import type { EnvironmentName } from "@pinpointjs/shared";
import { startPinpoint } from "./start";

export function installFrom(script: HTMLScriptElement | null): boolean {
  try {
    if (!script) return false;
    const project = script.dataset.site ?? "";
    const environment = script.dataset.environment ?? "demo";
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(project)) return false;
    if (!["local", "demo", "production"].includes(environment)) return false;
    const url = new URL(script.src);
    if (!/^https?:$/.test(url.protocol) || !url.pathname.endsWith("/widget/install.js")) return false;
    const server = url.origin + url.pathname.slice(0, -"/widget/install.js".length);
    const started = startPinpoint({ project, server });
    if (started && window.__pinpoint) {
      window.__pinpoint.standalone = { environment: environment as EnvironmentName };
      const page = new URL(window.location.href);
      if (page.searchParams.get("pp") === "review") {
        window.__pinpoint.reviewCode = new URLSearchParams(page.hash.slice(1)).get("pp_review") ?? "";
        page.searchParams.delete("pp");
        if (page.hash.startsWith("#pp_review=")) page.hash = "";
        window.history.replaceState(window.history.state, "", page);
      }
    }
    return started;
  } catch {
    return false;
  }
}
