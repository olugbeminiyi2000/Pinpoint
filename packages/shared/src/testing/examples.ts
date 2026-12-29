// Made-up examples of the shared shapes, for tests in every package. They describe the sample
// app (a made-up shop), never a real app (CLAUDE.md, rule 9).
import type { Anchor } from "../capture/anchor-schema";
import type { Location } from "../comment/code-location-schema";
import type { Comment, NewComment } from "../comment/comment-schemas";

export function exampleAnchor(overrides: Partial<Anchor> = {}): Anchor {
  return {
    pp_id: "src/components/figure-card.tsx:14:6",
    usage_chain: ["src/dashboard/components/sales-figures.tsx:22:8", "src/app/page.tsx:9:4"],
    fiber_found: true,
    index: 1,
    text: "$12,480",
    role: null,
    accessible_name: null,
    css_path: "main > section:nth-of-type(1) > div > div:nth-of-type(2) > p",
    rect: { x: 320, y: 180, w: 96, h: 28 },
    scroll: { x: 0, y: 0 },
    words: null,
    area: null,
    ...overrides,
  };
}

export function exampleNewComment(overrides: Partial<NewComment> = {}): NewComment {
  return {
    client_id: "7d3f9a52-1c4b-4e8a-9f61-2b0c5d7e8a13",
    kind: "change",
    title: null,
    text: "Show this as revenue after refunds.",
    environment: "local",
    commit: "60b66de2f1c3a4b5d6e7f8091a2b3c4d5e6f7a8b",
    changed: true,
    page: {
      url: "http://localhost:3461/",
      title: "Dashboard | Fernleaf Goods",
      viewport: { width: 1280, height: 800, dpr: 1 },
      browser: "Mozilla/5.0 (test)",
    },
    app_context: { store: "main" },
    anchor: exampleAnchor(),
    plain_name: "Text: $12,480",
    tag: "p",
    requests: [{ method: "GET", url: "http://localhost:3461/api/orders?page=1", status: 200, ms: 42, bytes: 1830, at: "2026-12-18T09:00:00.000Z" }],
    errors: [],
    steps: [
      {
        kind: "click",
        pp_id: "src/components/side-menu.tsx:30:10",
        index: 0,
        name: "Link: Dashboard",
        key: null,
        path: "/orders",
        wrote: false,
        at: "2026-12-18T08:59:50.000Z",
      },
    ],
    ...overrides,
  };
}

// A place in the sample app's code, as the server works it out from a readable id.
export function examplePlace(file: string, line: number, overrides: Partial<Location> = {}): Location {
  return { id: `${file}:${line}:4`, file, line, col: 4, tag: null, component: null, shared: false, ...overrides };
}

// A saved comment, as the server gives it back: made from exampleNewComment, open, with its places
// worked out (the figure card is in the shared folder src/components, so the brief leads with
// where the dashboard uses it).
export function exampleComment(overrides: Partial<Comment> = {}): Comment {
  const made = exampleNewComment();
  const drawnAt = examplePlace("src/components/figure-card.tsx", 14, { tag: "p", component: "FigureCard", shared: true });
  const usedAt = [
    examplePlace("src/dashboard/components/sales-figures.tsx", 22, { tag: "FigureCard", component: "SalesFigures" }),
    examplePlace("src/app/page.tsx", 9, { tag: "SalesFigures", component: "DashboardPage" }),
  ];
  return {
    number: "SAMPLE-12",
    project: "sample",
    kind: made.kind,
    status: "open",
    title: made.title,
    text: made.text,
    author: { name: "Ada Reviewer" },
    environment: made.environment,
    commit: made.commit,
    changed: made.changed,
    page: made.page,
    app_context: made.app_context,
    anchor: made.anchor,
    plain_name: made.plain_name,
    code_location: { source: "readable", drawn_at: drawnAt, used_at: usedAt, leading: usedAt[0]!, fiber_found: true },
    requests: made.requests,
    errors: made.errors,
    steps: made.steps,
    pictures: [
      { id: "6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f", kind: "close_up", width: 400, height: 120, bytes: 9000, mixed: false },
      { id: "7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", kind: "screen", width: 1280, height: 800, bytes: 80000, mixed: false },
    ],
    screen_left_out: null,
    claimed_by: null,
    passed_to: null,
    extras: [],
    fix_commit: null,
    thread: [{ type: "created", by: { name: "Ada Reviewer" }, text: null, from_status: null, to_status: "open", commit: null, to: null, at: "2026-12-18T09:00:05.000Z" }],
    created_at: "2026-12-18T09:00:05.000Z",
    updated_at: "2026-12-18T09:00:05.000Z",
    ...overrides,
  };
}
