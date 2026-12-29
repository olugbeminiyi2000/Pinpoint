// @vitest-environment jsdom
// The board (M4 step 5, D-149): the comments in four columns by where each stands, each read with
// the page's filters and paged on its own; a card moves by dragging or by its menu, only to a
// column an action the person may do leads to, with the same boxes as the comment's own buttons.
// The server is a stand-in that keeps each comment's status as it is changed.
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChosenComment, Status } from "@pinpointjs/shared/inbox";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/app";
import { movesTo } from "../comments/comment-actions";
import { COLUMNS, columnStatuses } from "../comments/comment-board";
import { readView, writeView } from "../comments/comments-address";
import { HintProvider } from "../ui/hint";
import { fullComment, MADE_AT } from "./comment-fixture";
import { ADA, ROLE_PERMISSIONS, fakeServer, openAt, refusal, type Reply } from "./fake-server";

const STATE = { "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } } };
const access = (role: string) => ({ body: { project: { key: "sample", name: "Fernleaf Goods", app_address: "http://localhost:3461", app_addresses: ["http://localhost:3461"] }, role, permissions: ROLE_PERMISSIONS[role], space: null, extras_most: 5 } });
const held = (role: string) => ROLE_PERMISSIONS[role] as never[];
const names = (list: { name: string }[]) => list.map((a) => a.name);

describe("the board's columns and moves", () => {
  it("has the home's four places as columns, each with its statuses", () => {
    expect(COLUMNS.map((c) => [c.part, c.statuses])).toEqual([
      ["waiting", ["open", "reopened"]],
      ["in_progress", ["in_progress"]],
      ["fixed", ["fixed", "live"]],
      ["done", ["accepted", "answered", "wont_do"]],
    ]);
    expect(columnStatuses("done", [])).toEqual(["accepted", "answered", "wont_do"]);
    expect(columnStatuses("done", ["open", "wont_do"])).toEqual(["wont_do"]);
    expect(columnStatuses("fixed", ["open"])).toEqual([]);
  });

  it("moves a card only where an action the person may do leads", () => {
    const open = fullComment({ status: "open" });
    expect(names(movesTo(open, "in_progress", held("Developer"), "Ada Lovelace"))).toEqual(["claim"]);
    expect(names(movesTo(open, "done", held("Developer"), "Ada Lovelace"))).toEqual(["wont_do"]);
    expect(names(movesTo(open, "fixed", held("Developer"), "Ada Lovelace"))).toEqual([]);
    expect(names(movesTo(open, "waiting", held("Developer"), "Ada Lovelace"))).toEqual([]);
    expect(names(movesTo(fullComment({ status: "open", kind: "question" }), "done", held("Developer"), "Ada Lovelace"))).toEqual(["answer", "wont_do"]);
    expect(names(movesTo(fullComment({ status: "in_progress", claimed_by: { name: "Ada Lovelace" } }), "waiting", held("Developer"), "Ada Lovelace"))).toEqual(["unclaim"]);
    // Checking a fix is for its author, or an Owner or Admin (D-182).
    expect(names(movesTo(fullComment({ status: "fixed" }), "waiting", held("Developer"), "Grace Hopper"))).toEqual(["reopen"]);
    expect(names(movesTo(fullComment({ status: "fixed" }), "done", held("Developer"), "Grace Hopper"))).toEqual(["accept"]);
    expect(names(movesTo(fullComment({ status: "fixed" }), "done", held("Developer"), "Ada Lovelace"))).toEqual([]);
    expect(names(movesTo(fullComment({ status: "fixed" }), "done", held("Admin"), "Ada Lovelace"))).toEqual(["accept"]);
    // Already there: no move, even with an action that keeps it there (accepting an answer).
    expect(names(movesTo(fullComment({ status: "answered" }), "done", held("Developer"), "Ada Lovelace"))).toEqual([]);
    expect(names(movesTo(open, "in_progress", held("Reviewer"), "Ada Lovelace"))).toEqual([]);
  });

  it("keeps the board in the address, and leaves the list's default out of it", () => {
    expect(readView(new URLSearchParams("v=board")).layout).toBe("board");
    expect(readView(new URLSearchParams("v=table")).layout).toBe("list");
    expect(writeView({ ...readView(new URLSearchParams("env=demo")), layout: "list" })).toBe("?env=demo");
    expect(writeView({ ...readView(new URLSearchParams("env=demo")), layout: "board" })).toBe("?env=demo&v=board");
  });
});

// ---------- On the page ----------

type Card = { number: string; status: Status; kind?: ChosenComment["kind"]; title?: string; claimed_by?: { name: string } | null };

function boardServer(start: Card[], { role = "Developer", answers = {}, pageSize }: { role?: string; answers?: Record<string, Reply>; pageSize?: number } = {}) {
  const all = start.map((c) => fullComment({ number: c.number, status: c.status, kind: c.kind ?? "bug", title: c.title ?? `Card ${c.number}`, claimed_by: c.claimed_by ?? null }));
  const line = (c: ChosenComment) => ({ number: c.number, kind: c.kind, status: c.status, title: c.title, text: c.text, environment: c.environment, page_group: "/orders/*", claimed_by: c.claimed_by, author: c.author, plain_name: c.plain_name, created_at: MADE_AT, updated_at: c.updated_at, page_url: c.page.url, claimed_at: null });
  const server = fakeServer({ ...STATE, "GET /api/projects/sample/access": access(role), ...answers }, (method, path, body) => {
    const [where, search = ""] = path.split("?");
    const query = new URLSearchParams(search);
    const wanted = (c: ChosenComment) => !query.get("status") || query.get("status")!.split(",").includes(c.status);
    if (method === "GET" && where === "/api/projects/sample/comments/counts") {
      const counted = new Map<string, number>();
      for (const c of all) counted.set(c.status, (counted.get(c.status) ?? 0) + 1);
      return { body: { total: all.filter(wanted).length, status: [...counted].map(([value, count]) => ({ value, count })), kind: [], environment: [{ value: "demo", count: all.length }], group: [], author: [], claimed: [], for_me: 0 } };
    }
    if (method === "GET" && where === "/api/projects/sample/comments") {
      const rows = all.filter(wanted);
      const size = pageSize ?? Number(query.get("limit"));
      const startAt = query.get("next") ? Number(query.get("next")!.slice(1)) : 0;
      return { body: { items: rows.slice(startAt, startAt + size).map(line), next: startAt + size < rows.length ? `n${startAt + size}` : null } };
    }
    const one = /^\/api\/comments\/(SAMPLE-\d+)(\/status)?$/.exec(path);
    const found = one ? all.find((c) => c.number === one[1]) : undefined;
    if (one && !found) return refusal(404, "not_found", "There is no comment with that number.");
    if (method === "GET" && found && !one![2]) return { body: found };
    if (method === "POST" && found && one![2]) {
      const { action, text = null } = body as { action: string; text?: string };
      const to = { claim: "in_progress", unclaim: "open", answer: "answered", wont_do: "wont_do", accept: "accepted", reopen: "reopened" }[action] as Status;
      found.thread = [...found.thread, { type: "status", by: { name: "Ada Lovelace" }, text, from_status: found.status, to_status: to, commit: null, to: null, at: MADE_AT }];
      found.status = to;
      found.claimed_by = action === "claim" ? { name: "Ada Lovelace" } : action === "unclaim" ? null : found.claimed_by;
      return { body: found };
    }
    return undefined;
  });
  return server;
}

function showAt(address: string) {
  openAt(address);
  render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
}

const address = () => new URLSearchParams(window.location.search);
const column = (name: RegExp) => screen.getByRole("region", { name });
const cardsIn = (name: RegExp) => within(column(name)).queryAllByRole("link").map((l) => l.getAttribute("data-number"));
const posts = (server: ReturnType<typeof fakeServer>) => server.calls.filter((c) => c.method === "POST").map((c) => ({ path: c.path, body: c.body }));
const columnReads = (server: ReturnType<typeof fakeServer>) => server.calls.filter((c) => c.path.startsWith("/api/projects/sample/comments?")).map((c) => new URLSearchParams(c.path.split("?")[1]));

// A drag from a card to a column, as the browser sends it.
function drag(card: HTMLElement, to: HTMLElement) {
  const data = { setData: vi.fn(), getData: vi.fn(), effectAllowed: "", dropEffect: "" };
  fireEvent.dragStart(card.closest("li")!, { dataTransfer: data });
  const over = createEvent.dragOver(to, { dataTransfer: data });
  fireEvent(to, over);
  fireEvent.drop(to, { dataTransfer: data });
  fireEvent.dragEnd(card.closest("li")!, { dataTransfer: data });
  return over.defaultPrevented;
}

const CARDS: Card[] = [
  { number: "SAMPLE-1", status: "open", title: "Total is wrong" },
  { number: "SAMPLE-2", status: "reopened", title: "Still wrong" },
  { number: "SAMPLE-3", status: "in_progress", title: "Being fixed", claimed_by: { name: "Grace Hopper" } },
  { number: "SAMPLE-4", status: "fixed", title: "Fixed one" },
  { number: "SAMPLE-5", status: "open", kind: "question", title: "Tax or not?" },
  { number: "SAMPLE-6", status: "wont_do", title: "Pounds too" },
];

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the board on the comments page (M4 step 5)", () => {
  it("switches from the list to the board, each column read with its own statuses and counted", async () => {
    const server = boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo");
    await screen.findByRole("list", { name: "Comments" });
    fireEvent.click(within(screen.getByRole("group", { name: "Show as" })).getByRole("button", { name: "Board" }));
    expect(address().get("v")).toBe("board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toEqual(["SAMPLE-1", "SAMPLE-2", "SAMPLE-5"]));
    expect(cardsIn(/Being worked on/)).toEqual(["SAMPLE-3"]);
    expect(cardsIn(/Fixed, not yet checked/)).toEqual(["SAMPLE-4"]);
    expect(cardsIn(/Done/)).toEqual(["SAMPLE-6"]);
    expect(within(column(/Waiting for someone/)).getByRole("heading").textContent).toBe("Waiting for someone3");
    const statuses = columnReads(server).map((q) => q.get("status"));
    expect(statuses).toEqual(expect.arrayContaining(["open,reopened", "in_progress", "fixed,live", "accepted,answered,wont_do"]));
    // The list is not read while the board is shown.
    const before = columnReads(server).length;
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(address().get("v")).toBeNull();
    await screen.findByRole("list", { name: "Comments" });
    expect(columnReads(server).slice(before).map((q) => q.get("status"))).toEqual([null]);
  });

  it("says a card's status only when the column's name does not already say it, and where it was made", async () => {
    boardServer([...CARDS, { number: "SAMPLE-7", status: "accepted", title: "Accepted one" }]);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Done/)).toEqual(["SAMPLE-6", "SAMPLE-7"]));
    const card = (number: string) => screen.getByRole("link", { name: new RegExp(number) });
    // Open among the waiting, in progress, fixed and accepted say nothing more than their column.
    for (const number of ["SAMPLE-1", "SAMPLE-3", "SAMPLE-4", "SAMPLE-7"]) expect(card(number).querySelector(".status-tag")).toBeNull();
    expect(within(card("SAMPLE-2")).getByText("Reopened")).toBeTruthy();
    expect(within(card("SAMPLE-6")).getByText("Won't do")).toBeTruthy();
    expect(within(card("SAMPLE-1")).getByText("/orders/*")).toBeTruthy();
  });

  it("narrows each column by the status filter, and says when a column is outside it", async () => {
    const server = boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board&status=open,wont_do");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toEqual(["SAMPLE-1", "SAMPLE-5"]));
    expect(within(column(/Being worked on/)).getByText("Not in the status filter.")).toBeTruthy();
    expect(within(column(/Fixed, not yet checked/)).getByText("Not in the status filter.")).toBeTruthy();
    expect(cardsIn(/Done/)).toEqual(["SAMPLE-6"]);
    expect(new Set(columnReads(server).map((q) => q.get("status")))).toEqual(new Set(["open", "wont_do"]));
  });

  it("moves a card by its menu, and every column and count follows", async () => {
    const server = boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    fireEvent.click(screen.getByRole("button", { name: "What you can do with SAMPLE-1" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Claim" }));
    await waitFor(() => expect(cardsIn(/Being worked on/)).toEqual(["SAMPLE-1", "SAMPLE-3"]));
    expect(cardsIn(/Waiting for someone/)).toEqual(["SAMPLE-2", "SAMPLE-5"]);
    expect(posts(server)).toEqual([{ path: "/api/comments/SAMPLE-1/status", body: { action: "claim" } }]);
    await waitFor(() => expect(within(column(/Being worked on/)).getByRole("heading").textContent).toBe("Being worked on2"));
  });

  it("moves a card by dragging it, only to a column an action leads to", async () => {
    const server = boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    const card = within(column(/Waiting for someone/)).getAllByRole("link")[0]!;
    // Fixed needs a claim first: the column refuses the drop and nothing is sent.
    expect(drag(card, column(/Fixed, not yet checked/))).toBe(false);
    expect(posts(server)).toEqual([]);
    expect(drag(card, column(/Being worked on/))).toBe(true);
    await waitFor(() => expect(posts(server)).toEqual([{ path: "/api/comments/SAMPLE-1/status", body: { action: "claim" } }]));
    await waitFor(() => expect(cardsIn(/Being worked on/)).toContain("SAMPLE-1"));
  });

  it("asks which action when two lead to the column, then asks for its words", async () => {
    const server = boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    const question = within(column(/Waiting for someone/)).getAllByRole("link")[2]!;
    expect(drag(question, column(/Done/))).toBe(true);
    const choose = await screen.findByRole("dialog", { name: "Move SAMPLE-5 to Done" });
    expect(within(choose).getAllByRole("button").map((b) => b.textContent || b.getAttribute("aria-label"))).toEqual(["Close", "Answer", "Won't do"]);
    fireEvent.click(within(choose).getByRole("button", { name: "Answer" }));
    const ask = await screen.findByRole("dialog", { name: "Answer the question: SAMPLE-5" });
    await userEvent.type(within(ask).getByLabelText("The answer"), "Before tax.");
    fireEvent.click(within(ask).getByRole("button", { name: "Send the answer" }));
    await waitFor(() => expect(cardsIn(/Done/)).toEqual(["SAMPLE-5", "SAMPLE-6"]));
    expect(posts(server)).toEqual([{ path: "/api/comments/SAMPLE-5/status", body: { action: "answer", text: "Before tax." } }]);
  });

  it("says what the server refused on the board", async () => {
    boardServer(CARDS, { answers: { "POST /api/comments/SAMPLE-1/status": refusal(409, "wrong_status", "SAMPLE-1 was claimed by Grace Hopper a moment ago.") } });
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    fireEvent.click(screen.getByRole("button", { name: "What you can do with SAMPLE-1" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Claim" }));
    expect(await screen.findByText("SAMPLE-1 was claimed by Grace Hopper a moment ago.")).toBeTruthy();
  });

  it("opens a card beside the board, and the board follows a change made there", async () => {
    boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    fireEvent.click(within(column(/Waiting for someone/)).getAllByRole("link")[0]!);
    expect(address().get("c")).toBe("SAMPLE-1");
    expect(address().get("v")).toBe("board");
    const chosen = await screen.findByRole("article", { name: "Total is wrong" });
    fireEvent.click(within(chosen).getByRole("button", { name: "Claim" }));
    await waitFor(() => expect(cardsIn(/Being worked on/)).toContain("SAMPLE-1"));
  });

  it("moves through the cards with J and K, column after column", async () => {
    boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Done/)).toHaveLength(1));
    for (const expected of ["SAMPLE-1", "SAMPLE-2", "SAMPLE-5", "SAMPLE-3"]) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "j" });
      await waitFor(() => expect(address().get("c")).toBe(expected));
    }
    fireEvent.keyDown(document.activeElement!, { key: "k" });
    await waitFor(() => expect(address().get("c")).toBe("SAMPLE-5"));
  });

  it("pages each column on its own", async () => {
    const many: Card[] = Array.from({ length: 25 }, (_, i) => ({ number: `SAMPLE-${i + 1}`, status: "open" as const }));
    const server = boardServer([...many, { number: "SAMPLE-90", status: "fixed" }]);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(20));
    expect(within(column(/Fixed, not yet checked/)).queryByRole("navigation")).toBeNull();
    fireEvent.click(within(column(/Waiting for someone/)).getByRole("button", { name: "Page after" }));
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(5));
    expect(columnReads(server).at(-1)!.get("next")).toBe("n20");
    expect(cardsIn(/Fixed, not yet checked/)).toEqual(["SAMPLE-90"]);
    fireEvent.click(within(column(/Waiting for someone/)).getByRole("button", { name: "Page before" }));
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(20));
  });

  it("starts each column's pages again when the filters change", async () => {
    const many: Card[] = Array.from({ length: 25 }, (_, i) => ({ number: `SAMPLE-${i + 1}`, status: "open" as const }));
    boardServer(many);
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(20));
    fireEvent.click(within(column(/Waiting for someone/)).getByRole("button", { name: "Page after" }));
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(5));
    fireEvent.click(within(screen.getAllByRole("group", { name: "Status" })[0]!).getByRole("checkbox", { name: /Open/ }));
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(20));
    expect(within(column(/Waiting for someone/)).getByText("Page 1")).toBeTruthy();
  });

  it("keeps the comment beside the board up to date when its card is moved", async () => {
    boardServer(CARDS);
    showAt("/inbox/projects/sample/comments?env=demo&v=board&c=SAMPLE-1");
    const chosen = await screen.findByRole("article", { name: "Total is wrong" });
    expect(within(chosen).getByText("Open")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "What you can do with SAMPLE-1" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Claim" }));
    await waitFor(() => expect(within(chosen).getByText("In progress")).toBeTruthy());
    expect(within(chosen).getByRole("button", { name: "Mark fixed" })).toBeTruthy();
  });

  it("gives a role that may not do anything no menus and nothing to drag", async () => {
    boardServer(CARDS, { role: "Viewer" });
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    expect(screen.queryByRole("button", { name: /What you can do with/ })).toBeNull();
    expect(within(column(/Waiting for someone/)).getAllByRole("listitem").every((li) => li.getAttribute("draggable") === "false")).toBe(true);
  });

  it("lets a role that may only pass comments on do it from the menu, without dragging anything", async () => {
    boardServer(CARDS, { role: "Reviewer" });
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    await waitFor(() => expect(cardsIn(/Waiting for someone/)).toHaveLength(3));
    expect(within(column(/Waiting for someone/)).getAllByRole("listitem").every((li) => li.getAttribute("draggable") === "false")).toBe(true);
    fireEvent.click(within(column(/Waiting for someone/)).getAllByRole("button", { name: /What you can do with/ })[0]!);
    expect((await screen.findAllByRole("menuitem")).map((m) => m.textContent)).toEqual(["Pass on"]);
  });

  it("says when a column could not be read, and reads it again on request", async () => {
    let fail = true;
    const server = boardServer(CARDS);
    const inner = server.fetchMock.getMockImplementation()!;
    server.fetchMock.mockImplementation(async (input, init) => {
      const path = typeof input === "string" ? input : "";
      if (fail && path.includes("status=fixed%2Clive")) return new Response(JSON.stringify({ error: { code: "internal", message: "Something went wrong on the server." } }), { status: 500 });
      return inner(input, init);
    });
    showAt("/inbox/projects/sample/comments?env=demo&v=board");
    expect(await within(await screen.findByRole("region", { name: /Fixed, not yet checked/ })).findByText(/could not be read|went wrong/)).toBeTruthy();
    expect(cardsIn(/Waiting for someone/)).toHaveLength(3);
    fail = false;
    fireEvent.click(within(column(/Fixed, not yet checked/)).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(cardsIn(/Fixed, not yet checked/)).toEqual(["SAMPLE-4"]));
  });
});
