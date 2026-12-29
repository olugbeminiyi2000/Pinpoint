// @vitest-environment jsdom
// The inbox's comments page (13.1, M4 step 3, D-152): filters, list and the chosen comment, all in
// the address; searching; pages; the keys; every state; staying fresh. The server is a stand-in
// that answers each read from the filters it was sent, as the real one does.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/app";
import { CommentList, SEARCH_PAUSE } from "../comments/comment-list";
import { EMPTY_VIEW, listQuery, readView, sinceOf, writeView } from "../comments/comments-address";
import { LONG_PART } from "../comments/filters-panel";
import { pageOf } from "../lib/pages";
import { HintProvider } from "../ui/hint";
import type { ChosenComment } from "@pinpointjs/shared/inbox";
import { fullComment } from "./comment-fixture";
import { ADA, ROLE_PERMISSIONS, fakeServer, openAt, refusal, type Reply } from "./fake-server";

const AT = "2026-12-26T09:00:00.000Z";
const STATE = { "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } } };
const access = (role = "Developer") => ({ body: { project: { key: "sample", name: "Fernleaf Goods", app_address: "http://localhost:3461", app_addresses: ["http://localhost:3461"] }, role, permissions: ROLE_PERMISSIONS[role], space: null, extras_most: 5 } });

type Line = { number: string; kind: "change" | "bug" | "question" | "note"; status: string; title: string | null; text: string; environment: "local" | "demo" | "production"; page_group: string; claimed_by: { name: string } | null; author: { name: string }; forMe?: boolean };

const line = (n: number, more: Partial<Line> = {}): Line => ({
  number: `SAMPLE-${n}`,
  kind: "change",
  status: "open",
  title: null,
  text: `Comment ${n} text\nsecond line`,
  environment: "demo",
  page_group: "/products/*",
  claimed_by: null,
  author: { name: "Grace Hopper" },
  ...more,
});

const asLine = (l: Line) => ({ ...l, plain_name: "Total revenue", created_at: AT, updated_at: AT, page_url: "http://localhost:3461/products/1", claimed_at: l.claimed_by ? AT : null });

const full = (l: Line) =>
  fullComment({
    number: l.number,
    kind: l.kind,
    status: l.status as ChosenComment["status"],
    title: l.title,
    text: l.text,
    author: l.author,
    environment: l.environment,
    claimed_by: l.claimed_by,
    page: { ...fullComment().page, url: "http://localhost:3461/products/1?tab=lines" },
    thread: [fullComment().thread[0]!, { type: "reply", by: { name: "Ada Lovelace" }, text: "Seen it too.", from_status: null, to_status: null, commit: null, to: null, at: AT }],
  });

// A stand-in for the list, the counts and each comment, answering from what it was sent.
function commentsServer(all: Line[], { routes = {}, pageSize }: { routes?: Record<string, Reply>; pageSize?: number } = {}) {
  const matching = (query: URLSearchParams, except?: string) =>
    all.filter(
      (l) =>
        (except === "environment" || !query.get("environment") || l.environment === query.get("environment")) &&
        (except === "status" || !query.get("status") || query.get("status")!.split(",").includes(l.status)) &&
        (except === "kind" || !query.get("kind") || query.get("kind")!.split(",").includes(l.kind)) &&
        (except === "group" || !query.get("group") || l.page_group === query.get("group")) &&
        (except === "for_me" || query.get("for_me") !== "true" || l.forMe === true) &&
        (!query.get("q") || `${l.title ?? ""} ${l.text}`.toLowerCase().includes(query.get("q")!.trim().toLowerCase())),
    );
  const countBy = (rows: Line[], pick: (l: Line) => string) => [...rows.reduce((m, l) => m.set(pick(l), (m.get(pick(l)) ?? 0) + 1), new Map<string, number>())].map(([value, count]) => ({ value, count }));
  return fakeServer({ ...STATE, "GET /api/projects/sample/access": access(), ...routes }, (method, path) => {
    const [where, search = ""] = path.split("?");
    const query = new URLSearchParams(search);
    if (method === "GET" && where === "/api/projects/sample/comments/counts") {
      return {
        body: {
          total: matching(query).length,
          status: countBy(matching(query, "status"), (l) => l.status),
          kind: countBy(matching(query, "kind"), (l) => l.kind),
          environment: countBy(matching(query, "environment"), (l) => l.environment),
          group: countBy(matching(query, "group"), (l) => l.page_group),
          author: [{ id: "p-grace", name: "Grace Hopper", count: matching(query).length }],
          claimed: [],
          for_me: matching(query, "for_me").filter((l) => l.forMe).length,
        },
      };
    }
    if (method === "GET" && where === "/api/projects/sample/comments") {
      if (query.get("q") === "status:nope") return refusal(400, "invalid", 'There is no status called "nope".');
      const rows = matching(query);
      const size = pageSize ?? Number(query.get("limit"));
      const start = query.get("next") ? Number(query.get("next")!.slice(1)) : 0;
      const page = rows.slice(start, start + size);
      return { body: { items: page.map(asLine), next: start + size < rows.length ? `n${start + size}` : null } };
    }
    const one = /^\/api\/comments\/(SAMPLE-\d+)$/.exec(path);
    if (method === "GET" && one) {
      const found = all.find((l) => l.number === one[1]);
      return found ? { body: full(found) } : refusal(404, "not_found", "There is no comment with that number.");
    }
    return undefined;
  });
}

function showAt(address: string) {
  openAt(address);
  render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
}

const reads = (server: ReturnType<typeof fakeServer>, kind: "list" | "counts") =>
  server.calls.filter((c) => (kind === "counts" ? c.path.startsWith("/api/projects/sample/comments/counts") : c.path.startsWith("/api/projects/sample/comments?"))).map((c) => new URLSearchParams(c.path.split("?")[1]));
const address = () => new URLSearchParams(window.location.search);
const lines = () => within(screen.getByRole("list", { name: "Comments" })).getAllByRole("link");

let wide = true;
beforeEach(() => {
  wide = true;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the page's address", () => {
  it("is its own page, apart from the project's parts", () => {
    expect(pageOf("/projects/sample/comments")).toEqual({ name: "comments", key: "sample" });
    expect(pageOf("/projects/sample/people")).toEqual({ name: "project", key: "sample", tab: "people" });
  });

  it("keeps every filter, the search, the chosen comment and the page, and drops what it does not know", () => {
    const view = { ...EMPTY_VIEW, forMe: true, env: "demo" as const, q: "turnover kind:bug", status: ["open" as const, "reopened" as const], kind: ["bug" as const], group: "/products/*", author: ["p-1"], when: "7d" as const, file: "src/parts", rows: 50 as const, pages: ["n40", "n20"], chosen: "SAMPLE-4" };
    expect(readView(new URLSearchParams(writeView(view)))).toEqual(view);
    expect(writeView(EMPTY_VIEW)).toBe("");
    const odd = readView(new URLSearchParams("env=moon&status=open,lost&kind=wish&rows=7&when=ever&c=nope&author=a b,ok&pages=n1,<x>"));
    expect(odd).toEqual({ ...EMPTY_VIEW, status: ["open"], author: ["ok"], pages: ["n1"] });
  });

  it("asks the server for the page reached, counting the days from the moment given", () => {
    const now = new Date(2026, 11, 26, 15, 30);
    expect(sinceOf("today", now)).toBe(new Date(2026, 11, 26).toISOString());
    expect(sinceOf("7d", now)).toBe(new Date(now.getTime() - 7 * 86_400_000).toISOString());
    expect(sinceOf("any", now)).toBeNull();
    const query = new URLSearchParams(listQuery({ ...EMPTY_VIEW, env: "local", when: "30d", pages: ["n20", "n40"], rows: 10 }, now));
    expect(Object.fromEntries(query)).toEqual({ environment: "local", since: new Date(now.getTime() - 30 * 86_400_000).toISOString(), limit: "10", next: "n40" });
    expect(new URLSearchParams(listQuery({ ...EMPTY_VIEW, forMe: true }, now)).get("for_me")).toBe("true");
  });
});

describe("For you: what waits on the person (D-175)", () => {
  it("says in the head how many wait on you, goes to the place they are in, and back again", async () => {
    const server = commentsServer([line(5, { environment: "local" }), line(4, { environment: "local" }), line(3, { title: "Yours to look at", forMe: true }), line(2, { forMe: true }), line(1)]);
    showAt("/inbox/projects/sample/comments");
    const button = await screen.findByRole("button", { name: /^For you/ });
    await waitFor(() => expect(within(button).getByLabelText("2 waiting on you").textContent).toBe("2"));
    expect(address().get("env")).toBe("local"); // the computer's own first, where nothing waits on you
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);
    await waitFor(() => expect(address().get("for")).toBe("me"));
    expect(address().get("env")).toBe("demo");
    await screen.findByText("Yours to look at");
    expect(lines()).toHaveLength(2);
    expect(reads(server, "list").at(-1)!.get("for_me")).toBe("true");
    expect(screen.getByRole("button", { name: /^For you/ }).getAttribute("aria-pressed")).toBe("true");
    // The same choice in the filters, ticked, with its count.
    const part = screen.getByRole("group", { name: "For you" });
    expect((within(part).getByRole("checkbox", { name: /Waiting on you/ }) as HTMLInputElement).checked).toBe(true);
    expect(within(part).getByRole("checkbox", { name: /Waiting on you/ }).closest("label")!.textContent).toContain("2");
    fireEvent.click(screen.getByRole("button", { name: /^For you/ }));
    await waitFor(() => expect(address().get("for")).toBeNull());
    await waitFor(() => expect(lines()).toHaveLength(3));
  });

  it("opens a link to it on a place that has some, and says when nothing waits", async () => {
    commentsServer([line(3, { environment: "local" }), line(2, { forMe: true }), line(1)]);
    showAt("/inbox/projects/sample/comments?for=me");
    await waitFor(() => expect(address().get("env")).toBe("demo"));
    await waitFor(() => expect(lines()).toHaveLength(1));
    cleanup();
    commentsServer([line(2), line(1)]);
    showAt("/inbox/projects/sample/comments?env=demo&for=me");
    await screen.findByRole("heading", { name: "Nothing waits on you here" });
    expect(within(screen.getByRole("button", { name: /^For you/ })).queryByLabelText(/waiting on you/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show every comment" }));
    await waitFor(() => expect(lines()).toHaveLength(2));
    expect(address().get("for")).toBeNull();
  });
});

describe("the comments page", () => {
  it("says Me before the signed-in person's name in a line, and only theirs (D-172)", async () => {
    commentsServer([line(2, { title: "Mine", author: { name: "Ada Lovelace" } }), line(1, { title: "Theirs" })]);
    showAt("/inbox/projects/sample/comments");
    await screen.findByText("Mine", {}, { timeout: 5000 }); // the file's first page: a cold start
    expect(lines().map((l) => l.querySelector(".me-tag") !== null)).toEqual([true, false]);
    expect(lines()[0]!.textContent).toContain("MeAda Lovelace");
    expect(lines()[1]!.textContent).toContain("Grace Hopper");
  });

  it("opens on the first place with comments, and lists them newest first with what each says", async () => {
    const server = commentsServer([line(3, { title: "Turnover chart is wrong", status: "fixed", claimed_by: { name: "Ada Lovelace" } }), line(2, { status: "in_progress", claimed_by: { name: "Grace Hopper" } }), line(1, { environment: "production" })]);
    showAt("/inbox/projects/sample/comments");
    await screen.findByText("Turnover chart is wrong");
    expect(address().get("env")).toBe("demo"); // no local comments: demo is the first with some
    expect(lines().map((l) => l.textContent)).toEqual([expect.stringContaining("SAMPLE-3"), expect.stringContaining("Comment 2 text")]);
    // With no title, the first line of its text; never the second.
    expect(screen.queryByText(/second line/)).toBeNull();
    expect(screen.getByLabelText("Being worked on by Grace Hopper")).toBeTruthy();
    // Fixed: who worked on it, no longer "being worked on".
    // Ada is the one signed in: her mark reads "Me" (D-172).
    expect(screen.getByLabelText("Worked on by you").textContent).toBe("Me");
    expect(within(screen.getByRole("list", { name: "Comments" })).getByText("In progress")).toBeTruthy();
    expect(screen.getByLabelText("2 comments")).toBeTruthy();
    // Each line is a real link to its own address, so it opens in a new tab too.
    expect(lines()[0]!.getAttribute("href")).toBe("/inbox/projects/sample/comments?env=demo&c=SAMPLE-3");
    expect(reads(server, "list").at(-1)!.get("environment")).toBe("demo");
  });

  it("filters from the left, with how many each choice gives, and clears them again", async () => {
    const server = commentsServer([line(3, { kind: "bug" }), line(2), line(1, { status: "fixed" })]);
    showAt("/inbox/projects/sample/comments?env=demo");
    const status = await screen.findByRole("group", { name: "Status" });
    expect(within(status).getByRole("checkbox", { name: /Open/ }).closest("label")!.textContent).toContain("2");
    fireEvent.click(within(status).getByRole("checkbox", { name: /Fixed/ }));
    await waitFor(() => expect(lines()).toHaveLength(1));
    expect(address().get("status")).toBe("fixed");
    expect(reads(server, "list").at(-1)!.get("status")).toBe("fixed");
    expect(reads(server, "counts").at(-1)!.get("status")).toBe("fixed");
    // A choice nothing would give is not offered; one already chosen stays, to be taken away.
    expect(within(screen.getByRole("group", { name: "Kind" })).queryByRole("checkbox", { name: /Bug/ })).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: "Kind" })).getByRole("checkbox", { name: /Change/ }));
    await waitFor(() => expect(address().get("kind")).toBe("change"));
    fireEvent.click(screen.getByRole("button", { name: "Clear all 2" }));
    await waitFor(() => expect(lines()).toHaveLength(3));
    expect(address().get("status")).toBeNull();
    expect(address().get("kind")).toBeNull();
    // Nothing matching says so, with a way back.
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the comments" }), { target: { value: "zzz" } });
    await screen.findByRole("heading", { name: "Nothing matches" });
    fireEvent.click(screen.getByRole("button", { name: "Clear the search and filters" }));
    await waitFor(() => expect(lines()).toHaveLength(3));
    expect((screen.getByRole("searchbox", { name: "Search the comments" }) as HTMLInputElement).value).toBe("");
  });

  it("keeps every place with comments on offer, even one the other filters leave empty, and moves to it", async () => {
    const server = commentsServer([line(3, { status: "in_progress" }), line(2, { environment: "local", title: "Made on a computer" }), line(1, { environment: "production" })]);
    showAt("/inbox/projects/sample/comments?env=demo&status=in_progress");
    const where = await screen.findByRole("group", { name: "Where" });
    await waitFor(() => expect(within(where).getAllByRole("radio")).toHaveLength(3));
    expect(within(where).getByRole("radio", { name: /Local/ }).closest("label")!.textContent).toContain("0");
    fireEvent.click(within(where).getByRole("radio", { name: /Local/ }));
    await waitFor(() => expect(address().get("env")).toBe("local"));
    expect(reads(server, "list").at(-1)!.get("environment")).toBe("local");
  });

  it("marks each choice with its own sign, and ticks only the chosen ones, a person no longer listed with their own initials", async () => {
    commentsServer([line(2), line(1, { status: "fixed" })]);
    showAt("/inbox/projects/sample/comments?env=demo&status=fixed&author=p-gone");
    const status = await screen.findByRole("group", { name: "Status" });
    const row = (group: HTMLElement, name: RegExp) => within(group).getByRole("checkbox", { name }).closest("label")!;
    expect(row(status, /Fixed/).querySelector(".filter-tick")).not.toBeNull();
    expect(row(status, /Open/).querySelector(".filter-tick")).toBeNull();
    expect(row(status, /Fixed/).querySelector(".status-mark")).not.toBeNull();
    const madeBy = screen.getByRole("group", { name: "Made by" });
    expect(row(madeBy, /Someone no longer listed/).querySelector(".filter-avatar")!.textContent).toBe("SL");
    expect(row(madeBy, /Grace Hopper/).querySelector(".filter-avatar")!.textContent).toBe("GH");
    expect(within(screen.getByRole("group", { name: "Where" })).getByRole("radio", { name: /Demo/ }).closest("label")!.querySelector(".filter-icon")).not.toBeNull();
  });

  it("opens on a computer's own comments first when there are some", async () => {
    commentsServer([line(2, { environment: "production" }), line(1, { environment: "local", title: "Mine" })]);
    showAt("/inbox/projects/sample/comments");
    await screen.findByText("Mine");
    expect(address().get("env")).toBe("local");
  });

  it("filters by when a comment was made and by a file or folder, sending a path only once it is finished", async () => {
    const server = commentsServer([line(2), line(1)]);
    showAt("/inbox/projects/sample/comments?env=demo");
    fireEvent.click(within(await screen.findByRole("group", { name: "Made" })).getByRole("radio", { name: "Last 7 days" }));
    await waitFor(() => expect(address().get("when")).toBe("7d"));
    const since = reads(server, "list").at(-1)!.get("since")!;
    expect(Date.now() - Date.parse(since)).toBeGreaterThan(7 * 86_400_000 - 60_000);
    const box = screen.getByRole("searchbox", { name: "A file or folder of the code" });
    // The box says what it is for.
    expect(document.getElementById(box.getAttribute("aria-describedby")!)!.textContent).toMatch(/^Shows the comments on parts of the page that a file or folder of your app's code draws, such as src\/checkout\./);
    fireEvent.change(box, { target: { value: "src/par" } });
    fireEvent.change(box, { target: { value: "src/parts" } });
    expect(reads(server, "list").some((q) => q.get("file") !== null)).toBe(false);
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(address().get("file")).toBe("src/parts"));
    expect(reads(server, "list").filter((q) => q.get("file") !== null).map((q) => q.get("file"))).toEqual(["src/parts"]);
    expect(screen.getByRole("button", { name: "Clear all 2" })).toBeTruthy();
  });

  it("searches as the person types, after a short pause, and shows what the server could not read", async () => {
    const user = userEvent.setup();
    const server = commentsServer([line(2, { title: "Turnover chart" }), line(1)]);
    showAt("/inbox/projects/sample/comments?env=demo");
    await screen.findByText("Turnover chart");
    const box = screen.getByRole("searchbox", { name: "Search the comments" });
    await user.type(box, "turnover");
    await waitFor(() => expect(address().get("q")).toBe("turnover"));
    // One read for the whole word, not one for each letter.
    expect(reads(server, "list").filter((q) => q.get("q") !== null).map((q) => q.get("q"))).toEqual(["turnover"]);
    await waitFor(() => expect(lines()).toHaveLength(1));
    expect(screen.getByText(/best match first/)).toBeTruthy();
    await user.clear(box);
    await user.type(box, "status:nope");
    expect(await screen.findByRole("heading", { name: "The search could not be read" })).toBeTruthy();
    expect(screen.getByText(/There is no status called "nope"/)).toBeTruthy();
    expect(box.getAttribute("aria-invalid")).toBe("true");
  });

  it("sends the search a short pause after the last key, however often the page draws meanwhile (D-184)", () => {
    vi.useFakeTimers();
    try {
      const sent: string[] = [];
      const lines = { data: { items: [], next: null }, from: null, failed: null, reading: false, reload: () => {} };
      const list = (onSearch: (q: string) => void) => (
        <HintProvider>
          <CommentList projectKey="sample" view={EMPTY_VIEW} lines={lines} total={0} onSearch={onSearch} onChoose={() => {}} onPages={() => {}} onRows={() => {}} onClear={() => {}} onLayout={() => {}} board={null} me="Ada Lovelace" />
        </HintProvider>
      );
      const { rerender } = render(list((q) => sent.push(`first ${q}`)));
      fireEvent.change(screen.getByRole("searchbox", { name: "Search the comments" }), { target: { value: "turnover" } });
      // The page draws again before the pause is over, as it does when its reads come in.
      act(() => vi.advanceTimersByTime(SEARCH_PAUSE / 2));
      rerender(list((q) => sent.push(`second ${q}`)));
      act(() => vi.advanceTimersByTime(SEARCH_PAUSE / 2));
      // Sent at the pause after the key, through the newest page, and only once.
      expect(sent).toEqual(["second turnover"]);
      rerender(list((q) => sent.push(`third ${q}`)));
      act(() => vi.advanceTimersByTime(SEARCH_PAUSE * 5));
      expect(sent).toEqual(["second turnover"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the search help through a press that takes the focus away, so the page does not move under it (D-184)", async () => {
    commentsServer([line(2, { title: "Turnover chart" }), line(1)]);
    showAt("/inbox/projects/sample/comments?env=demo");
    const row = await screen.findByText("Turnover chart");
    const box = screen.getByRole("searchbox", { name: "Search the comments" });
    const searchLine = box.closest(".search-line")!;
    // Left by the keyboard: the help goes with the focus.
    act(() => box.focus());
    act(() => box.blur());
    expect(searchLine.classList.contains("search-held")).toBe(false);
    // Left by a press on a comment: held while the press lasts, gone once it is let go.
    act(() => box.focus());
    fireEvent.pointerDown(row);
    act(() => box.blur());
    expect(searchLine.classList.contains("search-held")).toBe(true);
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(address().get("c")).toBe("SAMPLE-2");
    await waitFor(() => expect(searchLine.classList.contains("search-held")).toBe(false));
  });

  it("shows the chosen comment beside the list, even one the filters no longer list, and Esc puts it away", async () => {
    commentsServer([line(2, { title: "Turnover chart" }), line(1, { status: "fixed" })]);
    showAt("/inbox/projects/sample/comments?env=demo");
    fireEvent.click(await screen.findByText("Turnover chart"));
    expect(address().get("c")).toBe("SAMPLE-2");
    const chosen = await screen.findByRole("article", { name: "Turnover chart" });
    expect(within(chosen).getByText("/products/1?tab=lines")).toBeTruthy();
    const reply = within(chosen).getByText("Seen it too.").closest("li")!;
    expect([reply.className.includes("message"), within(reply).getByText("Ada Lovelace") !== null]).toEqual([true, true]);
    expect(lines()[0]!.getAttribute("aria-current")).toBe("true");
    // Filtered away from the list, it stays open.
    fireEvent.click(within(screen.getByRole("group", { name: "Status" })).getByRole("checkbox", { name: /Fixed/ }));
    await waitFor(() => expect(lines()).toHaveLength(1));
    expect(screen.getByRole("article", { name: "Turnover chart" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(address().get("c")).toBeNull());
    expect(await screen.findByRole("heading", { name: "Choose a comment" })).toBeTruthy();
  });

  it("says when the chosen comment is not there", async () => {
    commentsServer([line(1)]);
    showAt("/inbox/projects/sample/comments?env=demo&c=SAMPLE-99");
    expect(await screen.findByRole("heading", { name: "This comment is not here" })).toBeTruthy();
  });

  it("moves through the list with J and K, showing each comment side by side; / goes to the search and ? lists the keys", async () => {
    commentsServer([line(3, { title: "Third" }), line(2, { title: "Second" }), line(1, { title: "First" })]);
    showAt("/inbox/projects/sample/comments?env=demo");
    await screen.findByText("Third");
    // The page's keys are listened for once it has drawn: pressed until the first press lands.
    await waitFor(() => {
      fireEvent.keyDown(document.body, { key: "j" });
      expect(document.activeElement).toBe(lines()[0]);
    });
    await waitFor(() => expect(address().get("c")).toBe("SAMPLE-3"));
    fireEvent.keyDown(document.activeElement!, { key: "j" });
    await waitFor(() => expect(address().get("c")).toBe("SAMPLE-2"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement!, { key: "j" }); // the last stays the last
    await waitFor(() => expect(address().get("c")).toBe("SAMPLE-1"));
    fireEvent.keyDown(document.activeElement!, { key: "k" });
    await waitFor(() => expect(address().get("c")).toBe("SAMPLE-2"));
    expect(await screen.findByRole("article", { name: "Second" })).toBeTruthy();
    // Moving replaces the address: Back leaves the page's earlier view, not each step.
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Second" })));
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search the comments" }));
    // Typing in a box is never taken for a key.
    fireEvent.keyDown(document.activeElement!, { key: "j" });
    expect(address().get("c")).toBe("SAMPLE-2");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.keyDown(document.body, { key: "?" });
    const keys = await screen.findByRole("dialog", { name: "Keys" });
    expect(within(keys).getByText("Next comment")).toBeTruthy();
  });

  it("on a narrow screen moves without opening, and Enter opens the comment in the list's place", async () => {
    wide = false;
    commentsServer([line(2, { title: "Second" }), line(1, { title: "First" })]);
    showAt("/inbox/projects/sample/comments?env=demo");
    await screen.findByText("Second");
    // The page's keys are listened for once it has drawn: pressed until the first press lands.
    await waitFor(() => {
      fireEvent.keyDown(document.body, { key: "j" });
      expect(document.activeElement).toBe(lines()[0]);
    });
    expect(address().get("c")).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    await waitFor(() => expect(address().get("c")).toBe("SAMPLE-2"));
    expect(document.querySelector(".comments-frame-chosen")).not.toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Back to the list" }));
    await waitFor(() => expect(address().get("c")).toBeNull());
  });

  it("pages through the list, keeping each page in the address", async () => {
    const all = Array.from({ length: 25 }, (_, n) => line(25 - n, { title: `Comment number ${25 - n}` }));
    const server = commentsServer(all);
    showAt("/inbox/projects/sample/comments?env=demo");
    await screen.findByText("Comment number 25");
    expect(lines()).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "Page after" }));
    await screen.findByText("Comment number 5");
    expect(address().get("pages")).toBe("n20");
    expect(reads(server, "list").at(-1)!.get("next")).toBe("n20");
    expect(screen.getByText("Page 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Page after" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("combobox", { name: "Rows a page" }), { target: { value: "10" } });
    await waitFor(() => expect(lines()).toHaveLength(10));
    expect(address().get("pages")).toBeNull(); // a new choice starts from the first page
    expect(address().get("rows")).toBe("10");
  });

  it("finds a page among many with its own search", async () => {
    const all = Array.from({ length: LONG_PART + 3 }, (_, n) => line(n + 1, { page_group: `/area-${n + 1}/*` }));
    commentsServer(all);
    showAt("/inbox/projects/sample/comments?env=demo");
    const pages = await screen.findByRole("group", { name: "Page" });
    expect(within(pages).getAllByRole("radio")).toHaveLength(LONG_PART);
    expect(within(pages).getByText("3 more: type to find them.")).toBeTruthy();
    fireEvent.change(within(pages).getByRole("searchbox"), { target: { value: "area-9" } });
    expect(within(pages).getAllByRole("radio")).toHaveLength(1);
    fireEvent.click(within(pages).getByRole("radio", { name: /area-9/ }));
    await waitFor(() => expect(address().get("group")).toBe("/area-9/*"));
  });

  it("shows changes made elsewhere when the window is come back to", async () => {
    const all = [line(1, { title: "First" })];
    const server = commentsServer(all);
    showAt("/inbox/projects/sample/comments?env=demo");
    await screen.findByText("First");
    all.unshift(line(2, { title: "Made in another window" }));
    const before = reads(server, "list").length;
    // The page listens for the window once it has drawn: come back until a read goes out.
    await waitFor(() => {
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      expect(reads(server, "list").length).toBe(before + 1);
    });
    expect(await screen.findByText("Made in another window")).toBeTruthy();
    expect(reads(server, "list").length).toBe(before + 1);
  });
});

describe("the page's other states", () => {
  it("welcomes a project with no comments yet, saying how they are made", async () => {
    commentsServer([]);
    showAt("/inbox/projects/sample/comments");
    expect(await screen.findByRole("heading", { name: "No comments yet" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Status" })).toBeNull();
  });

  it("offers Try again when the list cannot be read", async () => {
    let fail = true;
    commentsServer([line(1, { title: "Back again" })], {
      routes: {},
    });
    // The list fails once, then answers.
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const path = typeof input === "string" ? input : String(input);
      if (fail && path.startsWith("/api/projects/sample/comments?")) return Promise.reject(new TypeError("Failed to fetch"));
      return real(input, init);
    });
    showAt("/inbox/projects/sample/comments?env=demo");
    expect(await screen.findByRole("heading", { name: "The comments could not be read" })).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Back again")).toBeTruthy();
  });

  it("says when the project is not there, and when the role does not show comments", async () => {
    commentsServer([], { routes: { "GET /api/projects/sample/access": refusal(404, "not_found", "No such project.") } });
    showAt("/inbox/projects/sample/comments");
    expect(await screen.findByRole("heading", { name: "This project is not here" })).toBeTruthy();
    cleanup();
    commentsServer([], { routes: { "GET /api/projects/sample/access": access("CI") } });
    showAt("/inbox/projects/sample/comments");
    expect(await screen.findByRole("heading", { name: "Your role does not show comments" })).toBeTruthy();
  });
});
