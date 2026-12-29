// Which page an address is (D-093, D-103): the app's addresses after /inbox, read in one place so
// the app and its links agree.
export const PROJECT_TABS = ["people", "roles", "keys", "settings", "record"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

export type Page =
  | { name: "home" }
  | { name: "new-project" }
  | { name: "project"; key: string; tab: ProjectTab | null }
  | { name: "comments"; key: string }
  | { name: "invite"; code: string }
  | { name: "reset"; token: string }
  | { name: "connect" }
  | { name: "sign-in" }
  | { name: "setup" }
  | { name: "unknown" };

const tabs: readonly string[] = PROJECT_TABS;

export function pageOf(path: string): Page {
  if (path === "/") return { name: "home" };
  if (path === "/sign-in") return { name: "sign-in" };
  if (path === "/setup") return { name: "setup" };
  if (path === "/projects/new") return { name: "new-project" };
  if (path === "/connect") return { name: "connect" };
  const comments = /^\/projects\/([^/]+)\/comments$/.exec(path);
  if (comments) return { name: "comments", key: decodeURIComponent(comments[1]!) };
  const project = /^\/projects\/([^/]+)(?:\/([^/]+))?$/.exec(path);
  if (project) {
    const tab = project[2];
    if (tab === undefined) return { name: "project", key: decodeURIComponent(project[1]!), tab: null };
    if (tabs.includes(tab)) return { name: "project", key: decodeURIComponent(project[1]!), tab: tab as ProjectTab };
    return { name: "unknown" };
  }
  const invite = /^\/invite\/([^/]+)$/.exec(path);
  if (invite) return { name: "invite", code: decodeURIComponent(invite[1]!) };
  const reset = /^\/reset\/([^/]+)$/.exec(path);
  if (reset) return { name: "reset", token: decodeURIComponent(reset[1]!) };
  return { name: "unknown" };
}

export const projectPath = (key: string, tab?: ProjectTab) => `/projects/${encodeURIComponent(key)}${tab ? `/${tab}` : ""}`;
