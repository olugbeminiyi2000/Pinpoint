// One comment in full, as GET /api/comments/:number sends it (M4 step 4): made-up, with every part
// the inbox reads, so a test changes only what it is about.
import type { ChosenComment } from "@pinpointjs/shared/inbox";

export const MADE_AT = "2026-12-26T09:00:00.000Z";
const secondsBefore = (s: number) => new Date(Date.parse(MADE_AT) - s * 1000).toISOString();

export function fullComment(more: Partial<ChosenComment> = {}): ChosenComment {
  return {
    number: "SAMPLE-1",
    kind: "bug",
    status: "open",
    title: null,
    text: "The total is wrong after a refund.",
    author: { name: "Grace Hopper" },
    environment: "demo",
    commit: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
    changed: false,
    page: { url: "http://localhost:3461/orders/7?tab=lines", title: "Order 7", browser: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0", viewport: { width: 1000, height: 500, dpr: 1 } },
    app_context: { plan: "Team" },
    anchor: { rect: { x: 100, y: 50, w: 200, h: 100 }, scroll: { x: 0, y: 0 }, area: null, words: null },
    plain_name: "Total revenue",
    code_location: {
      source: "manifest",
      drawn_at: { file: "src/parts/total.tsx", line: 12, col: 5, tag: "span", component: "Total", shared: false },
      used_at: [{ file: "src/pages/order.tsx", line: 40, col: 7, tag: null, component: "OrderPage", shared: false }],
      leading: { file: "src/pages/order.tsx", line: 40, col: 7, tag: null, component: "OrderPage", shared: false },
      fiber_found: true,
    },
    requests: [{ method: "POST", url: "http://localhost:3461/api/refunds?order=7", status: 500, ms: 120, at: secondsBefore(20) }],
    errors: [{ kind: "error", message: "TypeError: total is undefined", source: "order.tsx", at: secondsBefore(15) }],
    steps: [{ kind: "click", name: "Refund", key: null, path: "/orders/7", wrote: false, at: secondsBefore(30) }],
    pictures: [],
    extras: [],
    screen_left_out: null,
    claimed_by: null,
    passed_to: null,
    fix_commit: null,
    thread: [{ type: "created", by: { name: "Grace Hopper" }, text: null, from_status: null, to_status: "open", commit: null, to: null, at: MADE_AT }],
    created_at: MADE_AT,
    updated_at: MADE_AT,
    ...more,
  };
}
