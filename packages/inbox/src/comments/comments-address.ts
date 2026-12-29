// The comments page's state lives in its address (13.1): filters, search, the chosen comment and
// the page reached, so a reload, Back and a copied link all land on the same view. Read here and
// written here, in one place, so the page and its links agree; anything unknown is left out.
import { COMMENT_KINDS, COMMENT_STATUSES, ENVIRONMENTS, type Environment, type Kind, type Status } from "@pinpointjs/shared/inbox";

export const WHEN_CHOICES = ["any", "today", "7d", "30d"] as const;
export type When = (typeof WHEN_CHOICES)[number];
export const ROWS = [10, 20, 50] as const;
export type Rows = (typeof ROWS)[number];
export const DEFAULT_ROWS: Rows = 20;

export const LAYOUTS = ["list", "board"] as const;
export type Layout = (typeof LAYOUTS)[number];
export const TABS = ["comment", "before", "code", "brief"] as const;
export type Tab = (typeof TABS)[number];

export type CommentsView = {
  layout: Layout; // the list, or the board of columns by where each comment stands
  env: Environment | null; // null: not chosen yet, the page picks the first with comments
  status: Status[];
  kind: Kind[];
  group: string | null;
  author: string[];
  claimed: string[];
  when: When;
  file: string;
  q: string;
  chosen: string | null; // a comment's number
  tab: Tab; // which part of the chosen comment is shown
  rows: Rows;
  pages: string[]; // the cursor of each page after the first, up to the one shown
  forMe: boolean; // only what waits on the person (D-175): "for=me" in the address
};

export const EMPTY_VIEW: CommentsView = { layout: "list", env: null, status: [], kind: [], group: null, author: [], claimed: [], when: "any", file: "", q: "", chosen: null, tab: "comment", rows: DEFAULT_ROWS, pages: [], forMe: false };

const ID = /^[A-Za-z0-9-]{1,64}$/;
const NUMBER = /^[A-Z0-9][A-Z0-9-]{0,31}-[1-9][0-9]{0,9}$/;
const CURSOR = /^[a-z0-9.]{1,40}$/i;

const listOf = <T extends string>(value: string | null, known: readonly T[]): T[] =>
  [...new Set((value ?? "").split(",").filter((v): v is T => (known as readonly string[]).includes(v)))];
const idsOf = (value: string | null) => [...new Set((value ?? "").split(",").filter((v) => ID.test(v)))].slice(0, 20);
const oneOf = <T extends string>(value: string | null, known: readonly T[], fallback: T): T => ((known as readonly string[]).includes(value ?? "") ? (value as T) : fallback);

export function readView(search: URLSearchParams): CommentsView {
  const env = search.get("env");
  const rows = Number(search.get("rows"));
  const chosen = search.get("c");
  const group = search.get("group");
  return {
    layout: oneOf(search.get("v"), LAYOUTS, "list"),
    env: (ENVIRONMENTS as readonly string[]).includes(env ?? "") ? (env as Environment) : null,
    status: listOf(search.get("status"), COMMENT_STATUSES),
    kind: listOf(search.get("kind"), COMMENT_KINDS),
    group: group && group.length <= 200 ? group : null,
    author: idsOf(search.get("author")),
    claimed: idsOf(search.get("claimed")),
    when: oneOf(search.get("when"), WHEN_CHOICES, "any"),
    file: (search.get("file") ?? "").slice(0, 500),
    q: (search.get("q") ?? "").slice(0, 200),
    chosen: chosen && NUMBER.test(chosen) ? chosen : null,
    tab: oneOf(search.get("t"), TABS, "comment"),
    rows: (ROWS as readonly number[]).includes(rows) ? (rows as Rows) : DEFAULT_ROWS,
    pages: (search.get("pages") ?? "").split(",").filter((c) => CURSOR.test(c)).slice(0, 100),
    forMe: search.get("for") === "me",
  };
}

// The address's query, in a fixed order and without what is as it is by default.
export function writeView(view: CommentsView): string {
  const out = new URLSearchParams();
  if (view.env) out.set("env", view.env);
  if (view.layout !== "list") out.set("v", view.layout);
  if (view.forMe) out.set("for", "me");
  if (view.q) out.set("q", view.q);
  if (view.status.length) out.set("status", view.status.join(","));
  if (view.kind.length) out.set("kind", view.kind.join(","));
  if (view.group) out.set("group", view.group);
  if (view.author.length) out.set("author", view.author.join(","));
  if (view.claimed.length) out.set("claimed", view.claimed.join(","));
  if (view.when !== "any") out.set("when", view.when);
  if (view.file.trim()) out.set("file", view.file.trim());
  if (view.rows !== DEFAULT_ROWS) out.set("rows", String(view.rows));
  if (view.pages.length) out.set("pages", view.pages.join(","));
  if (view.chosen) out.set("c", view.chosen);
  if (view.chosen && view.tab !== "comment") out.set("t", view.tab);
  const query = out.toString();
  return query ? `?${query}` : "";
}

// A change of what is shown starts again from the first page; the chosen comment stays.
export const withFilters = (view: CommentsView, change: Partial<CommentsView>): CommentsView => ({ ...view, ...change, pages: [] });

// The time a "when" choice starts from: the start of today, or so many days ago, on this computer's clock.
export function sinceOf(when: When, now: Date): string | null {
  if (when === "any") return null;
  if (when === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  return new Date(now.getTime() - (when === "7d" ? 7 : 30) * 24 * 3600 * 1000).toISOString();
}

// The filters as the server's list and counts take them.
export function filterQuery(view: CommentsView, now: Date): URLSearchParams {
  const out = new URLSearchParams();
  if (view.env) out.set("environment", view.env);
  if (view.forMe) out.set("for_me", "true");
  if (view.q.trim()) out.set("q", view.q);
  if (view.status.length) out.set("status", view.status.join(","));
  if (view.kind.length) out.set("kind", view.kind.join(","));
  if (view.group) out.set("group", view.group);
  if (view.author.length) out.set("author", view.author.join(","));
  if (view.claimed.length) out.set("claimed", view.claimed.join(","));
  const since = sinceOf(view.when, now);
  if (since) out.set("since", since);
  if (view.file.trim()) out.set("file", view.file.trim());
  return out;
}

export function listQuery(view: CommentsView, now: Date): string {
  const out = filterQuery(view, now);
  out.set("limit", String(view.rows));
  const cursor = view.pages[view.pages.length - 1];
  if (cursor) out.set("next", cursor);
  return out.toString();
}

// How many filters are set, beside the environment (the Filters button's count).
export const filtersSet = (view: CommentsView): number =>
  (view.forMe ? 1 : 0) +
  view.status.length + view.kind.length + (view.group ? 1 : 0) + view.author.length + view.claimed.length + (view.when !== "any" ? 1 : 0) + (view.file.trim() ? 1 : 0);

export const narrowed = (view: CommentsView): boolean => filtersSet(view) > 0 || view.q.trim() !== "";

export const commentsPath = (projectKey: string) => `/projects/${encodeURIComponent(projectKey)}/comments`;
