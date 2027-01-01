// @vitest-environment jsdom
// The pins on the app's page and their panel (design.md 6.6, D-112, D-157), drawn with a stand-in
// for the server: a pin at each comment's part, coloured and numbered; the panel's four filters,
// done ones on request, "Could not place" with the close-up; a comment's thread with what the role
// may do, each action's words checked before sending and the server's refusal said; the reply box;
// and the pins read again on another page, every 30 seconds, and after a change.
import type { Permission, Pin, StepRecord, ThreadEvent } from "@pinpointjs/shared";
import { exampleAnchor, exampleNewComment } from "@pinpointjs/shared/testing";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isMessage, passes, threadWords, timeAgo } from "../../pins/pin-words";
import { PART_WAIT_MS } from "../../pins/open-comment";
import { PAGE_LOOK_MS } from "../../pins/use-pins";
import { THREAD_FRESH_MS } from "../pins";
import { FIND_AGAIN_MS } from "../../pins/use-places";
import { SendError, type ApiClient, type PinComment } from "../../send/api-client";
import { PinsArea, readChoices, type PinsAreaProps } from "../pins-area";

const AT = "2026-12-27T09:00:00.000Z";
const OPENED_AT = "/orders/7";
const DEVELOPER: Permission[] = ["view", "comment", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"];

function pinOf(n: number, more: Partial<Pin> = {}): Pin {
  return {
    number: `SAMPLE-${n}`,
    kind: "bug",
    status: "open",
    title: `Comment ${n}`,
    text: `Text of comment ${n}.`,
    author: { name: "Rita Reviewer" },
    commit: "60b66de2f1c3a4b5d6e7f8091a2b3c4d5e6f7a8b",
    anchor: exampleAnchor({ pp_id: `part-${n}`, usage_chain: [], text: null, css_path: "" }),
    plain_name: "Text",
    claimed_by: null,
    passed_to: null,
    created_at: AT,
    close_up: null,
    mine: { made: false, claimed: false, passed: false, tagged: false },
    ...more,
  };
}

const line = (more: Partial<ThreadEvent>): ThreadEvent => ({ type: "created", by: { name: "Rita Reviewer" }, text: null, from_status: null, to_status: null, commit: null, to: null, at: AT, ...more });
const fullOf = (pin: Pin, thread: ThreadEvent[] = [line({})], steps: StepRecord[] = []): PinComment => ({ ...pin, thread, steps, page: { ...exampleNewComment().page, url: `http://localhost:3461${OPENED_AT}` } });

let root: HTMLElement;
let pins: Pin[];
let threads: Map<string, PinComment>;

function fakeApi(more: Partial<Record<keyof ApiClient, unknown>> = {}) {
  return {
    project: vi.fn(),
    createComment: vi.fn(),
    uploadPicture: vi.fn(),
    signOut: vi.fn(),
    permissions: vi.fn(async () => DEVELOPER),
    pins: vi.fn(async () => ({ items: pins, more: false })),
    // Kept as changed, as the server keeps it.
    comment: vi.fn(async (number: string) => threads.get(number) ?? fullOf(pins.find((p) => p.number === number)!)),
    act: vi.fn(async (number: string, action: string) => {
      const pin = pins.find((p) => p.number === number)!;
      const status = action === "claim" ? "in_progress" : "wont_do";
      pins = pins.map((p) => (p.number === number ? { ...p, status } : p));
      const got = fullOf({ ...pin, status }, [line({}), line({ type: action === "claim" ? "claimed" : "status", by: { name: "Dele Developer" }, to_status: status })]);
      threads.set(number, got);
      return got;
    }),
    reply: vi.fn(async (number: string, text: string) => {
      const got = fullOf(pins.find((p) => p.number === number)!, [line({}), line({ type: "reply", by: { name: "Dele Developer" }, text })]);
      threads.set(number, got);
      return got;
    }),
    passTargets: vi.fn(async () => [{ id: "p-tobi", name: "Tobi Developer" }]),
    pictureAddress: vi.fn(async (id: string) => `http://pp.test/files/${id}?sig=1`),
    ...more,
  } as unknown as ApiClient & Record<string, ReturnType<typeof vi.fn>>;
}

// The app's page: a part for each comment, with a box on the screen.
function appPage(...ids: string[]) {
  const main = document.createElement("main");
  main.id = "app";
  for (const [k, id] of ids.entries()) {
    const p = document.createElement("p");
    p.setAttribute("data-pp", id);
    p.textContent = id;
    p.getBoundingClientRect = () => ({ left: 100, top: 50 + k * 60, width: 200, height: 30, right: 300, bottom: 80 + k * 60, x: 100, y: 50 + k * 60, toJSON: () => ({}) }) as DOMRect;
    main.append(p);
  }
  document.body.append(main);
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });

async function show(api: ApiClient, more: Partial<PinsAreaProps> = {}) {
  const props: PinsAreaProps = {
    api,
    win: window,
    ours: (node) => node instanceof Node && root.contains(node),
    project: "sample",
    server: "http://pp.test",
    environment: "demo",
    buildCommit: "60b66de2f1c3a4b5d6e7f8091a2b3c4d5e6f7a8b",
    picking: false,
    open: false,
    fresh: 0,
    bottom: 0,
    onOpen: vi.fn(),
    onCount: vi.fn(),
    onSignIn: vi.fn(),
    ...more,
  };
  const draw = (next: Partial<PinsAreaProps> = {}) => {
    Object.assign(props, next);
    act(() => {
      render(<PinsArea {...props} />, root);
    });
  };
  draw();
  await settle();
  return { props, draw };
}

const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
const $$ = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const button = (name: string | RegExp) => $$("button").find((b) => (typeof name === "string" ? b.textContent?.trim() === name || b.getAttribute("aria-label") === name : name.test(b.textContent ?? "")))!;
const press = async (target: Element) => {
  act(() => {
    (target as HTMLElement).click();
  });
  await settle();
};
const type = (field: Element, text: string) =>
  act(() => {
    (field as HTMLTextAreaElement).value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const field = (label: string) => root.querySelector<HTMLElement>(`textarea[aria-label="${label}"]`) ?? $$("label.field").find((l) => l.querySelector("span")?.textContent === label)!.querySelector("input, textarea, select")!;

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  localStorage.clear();
  threads = new Map();
  window.history.replaceState(null, "", "/orders/7");
  pins = [pinOf(1), pinOf(2, { status: "in_progress", claimed_by: { name: "Dele Developer" }, mine: { made: false, claimed: true, passed: false, tagged: false } }), pinOf(3, { status: "fixed" }), pinOf(4, { status: "accepted" })];
  appPage("part-1", "part-2", "part-3", "part-4");
});
afterEach(() => {
  render(null, root);
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("the pins on the page", () => {
  it("reads the page's comments in its place and draws a numbered pin at each, coloured by where it stands, done ones left out", async () => {
    const api = fakeApi();
    const { props } = await show(api);
    expect(api.pins).toHaveBeenCalledWith("demo", "/orders/7");
    expect($$(".pin").map((p) => [p.textContent, p.className])).toEqual([
      ["1", "pin pin-waiting"],
      ["2", "pin pin-in_progress"],
      ["3", "pin pin-fixed"],
    ]);
    // A small dot, its middle on the part's top left corner (D-179).
    expect($(".pin")!.style.left).toBe("100px");
    expect($(".pin")!.style.top).toBe("50px");
    expect($(".pin")!.getAttribute("aria-label")).toBe("Comment SAMPLE-1: Comment 1. Open");
    expect(props.onCount).toHaveBeenLastCalledWith(3);
  });

  it("draws a pin dashed when it is not sure of the part, and none for a part out of sight", async () => {
    pins = [pinOf(1, { anchor: exampleAnchor({ pp_id: "gone", usage_chain: [], text: "part-1", css_path: "" }) }), pinOf(2)];
    document.querySelector<HTMLElement>('[data-pp="part-2"]')!.getBoundingClientRect = () => ({ left: 100, top: 5000, width: 200, height: 30, right: 300, bottom: 5030, x: 100, y: 5000, toJSON: () => ({}) }) as DOMRect;
    await show(fakeApi());
    expect($$(".pin").map((p) => [p.textContent, p.className])).toEqual([["1", "pin pin-waiting unsure"]]);
  });

  it("puts the panel above the bar, as tall as what it shows and never past the screen's top", async () => {
    await show(fakeApi(), { open: true, bottom: 52 });
    const panel = $(".pins-panel")!;
    expect(panel.style.bottom).toBe("68px");
    expect(panel.style.getPropertyValue("--pp-room")).toBe("calc(100vh - 84px)");
    expect(panel.style.top).toBe("");
  });

  it("fades the pins and hides the panel while a new comment is being made", async () => {
    const { draw } = await show(fakeApi(), { open: true });
    expect($(".pins-panel")).not.toBeNull();
    draw({ picking: true });
    expect($(".pins")!.className).toBe("pins quiet");
    expect($(".pin")!.tabIndex).toBe(-1);
    expect($(".pins-panel")).toBeNull();
  });

  it("uses Pinpoint's own tooltips, never the browser's title box (D-067), on the pins, the list and a comment", async () => {
    const { draw } = await show(fakeApi(), { open: true });
    expect($$(".pin").length).toBeGreaterThan(0);
    expect(root.querySelectorAll("[title]")).toHaveLength(0);
    await press($$(".pin")[0]!);
    draw({ open: true });
    await settle();
    expect($(".pins-heading")).not.toBeNull();
    expect(root.querySelectorAll("[title]")).toHaveLength(0);
  });

  it("opens a comment from its pin", async () => {
    const { props, draw } = await show(fakeApi());
    await press($$(".pin")[1]!);
    expect(props.onOpen).toHaveBeenCalledWith(true);
    draw({ open: true });
    await settle();
    expect($(".pins-heading")!.textContent).toBe("Comment 2");
    expect($(".pin.chosen")!.textContent).toBe("2");
  });
});

describe("the panel", () => {
  it("lists this page's comments, narrowed four ways with counts, done ones on request, and keeps the choices", async () => {
    await show(fakeApi(), { open: true });
    const titles = () => $$(".pins-title").map((t) => t.textContent);
    expect(titles()).toEqual(["Comment 1", "Comment 2", "Comment 3"]);
    expect($$(".pins-filters button").map((b) => b.textContent)).toEqual(["All 3", "Mine 1", "Waiting 1", "To check 1"]);
    await press(button(/^Mine/));
    expect(titles()).toEqual(["Comment 2"]);
    await press(button(/^To check/));
    expect(titles()).toEqual(["Comment 3"]);
    await press(button(/^All/));
    act(() => {
      $$(".pins-switches input")[0]!.click();
    });
    expect(titles()).toEqual(["Comment 1", "Comment 2", "Comment 3", "Comment 4"]);
    expect(readChoices(window, "sample")).toEqual({ filter: "all", withDone: true, onPage: true });
    act(() => {
      $$(".pins-switches input")[1]!.click();
    });
    expect($$(".pin")).toEqual([]);
    expect(readChoices(window, "sample").onPage).toBe(false);
  });

  it("says why a filter shows nothing, and what to do on a page with no comments", async () => {
    pins = [pinOf(1)];
    await show(fakeApi(), { open: true });
    await press(button(/^Mine/));
    expect($(".pins-note")!.textContent).toMatch(/^None of this page's comments are yours/);
    pins = [];
    render(null, root);
    await show(fakeApi(), { open: true });
    expect($(".pins-note")!.textContent).toMatch(/^No comments on this page yet/);
  });

  it("puts those it cannot place under Could not place, saying why, with their close-up", async () => {
    // 7: a closed tooltip: nothing its file draws is on the page (D-187).
    pins = [pinOf(1), pinOf(5, { close_up: "pic-5", anchor: exampleAnchor({ pp_id: "gone", usage_chain: [], text: "nothing like it", css_path: "" }) }), pinOf(6), pinOf(7, { anchor: exampleAnchor({ pp_id: "src/tooltip.tsx:9:4", usage_chain: [], text: "Open Sales Report", css_path: "" }) })];
    document.querySelector<HTMLElement>('[data-pp="part-1"]')!.setAttribute("data-pp", "part-6");
    const hidden = document.createElement("p");
    hidden.setAttribute("data-pp", "part-1");
    hidden.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    document.body.append(hidden);
    await show(fakeApi(), { open: true });
    expect($(".pins-sub")!.textContent).toBe("Could not place");
    const lost = $$(".pins-lost");
    expect(lost.map((l) => l.querySelector(".pins-title")!.textContent)).toEqual(["Comment 1", "Comment 5", "Comment 7"]);
    expect(lost[0]!.textContent).toMatch(/hidden right now/);
    expect(lost[1]!.textContent).toMatch(/no longer here/);
    expect(lost[2]!.textContent).toMatch(/Not showing right now/);
    expect(lost[1]!.querySelector("img")!.getAttribute("src")).toBe("http://pp.test/files/pic-5?sig=1");
  });

  it("links to the page's comments in the inbox, and says when only the newest are shown", async () => {
    const api = fakeApi({ pins: vi.fn(async () => ({ items: pins, more: true })) });
    await show(api, { open: true });
    expect($(".pins-inbox")!.getAttribute("href")).toBe("http://pp.test/inbox/projects/sample/comments?env=demo");
    expect($(".pins-inbox")!.getAttribute("target")).toBe("_blank");
    expect(root.textContent).toMatch(/Showing the newest 4\. The inbox has every comment on this page\./);
  });

  it("asks to sign in when the server wants it, showing no count", async () => {
    const api = fakeApi({ pins: vi.fn(async () => Promise.reject(new SendError("Sign in to leave comments on this app.", true, true))) });
    const { props } = await show(api, { open: true });
    expect(props.onCount).toHaveBeenLastCalledWith(null);
    await press(button("Sign in"));
    expect(props.onSignIn).toHaveBeenCalled();
  });

  it("says why the first read failed and reads again on request, keeping what it shows when a later read fails", async () => {
    const pinsRead = vi.fn().mockRejectedValueOnce(new SendError("Pinpoint can't connect right now.", true));
    pinsRead.mockImplementation(async () => ({ items: pins, more: false }));
    const { draw } = await show(fakeApi({ pins: pinsRead }), { open: true });
    expect($(".problem-text")!.textContent).toBe("Pinpoint can't connect right now.");
    await press(button("Try again"));
    expect($$(".pins-title")).toHaveLength(3);
    pinsRead.mockRejectedValueOnce(new SendError("Pinpoint can't connect right now.", true));
    draw({ fresh: 1 });
    await settle();
    expect($$(".pins-title")).toHaveLength(3);
  });
});

describe("one comment in the panel", () => {
  async function opened(number: number, api = fakeApi(), more: Partial<PinsAreaProps> = {}) {
    const shown = await show(api, { open: true, ...more });
    await press($$(".pins-line").find((l) => l.textContent?.includes(`Comment ${number}`))!);
    return { ...shown, api };
  }

  it("shows a reply from someone else within 10 seconds while open, and at once on coming back to the window (D-181)", async () => {
    vi.useFakeTimers();
    const { api } = await opened(1);
    const reads = () => vi.mocked(api.comment).mock.calls.length;
    const first = reads();
    threads.set("SAMPLE-1", fullOf(pins[0]!, [line({}), line({ type: "reply", by: { name: "Michael Reviewer" }, text: "I will take this one." })]));
    await act(async () => {
      vi.advanceTimersByTime(THREAD_FRESH_MS - 1);
    });
    expect(reads()).toBe(first);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await settle();
    expect(reads()).toBe(first + 1);
    expect($$(".msg").some((m) => m.textContent?.includes("I will take this one."))).toBe(true);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    await act(async () => {
      vi.advanceTimersByTime(THREAD_FRESH_MS);
    });
    expect(reads()).toBe(first + 1);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(reads()).toBe(first + 2);
  });

  it("keeps the thread shown when a later read fails, and drops a read asked before a change", async () => {
    vi.useFakeTimers();
    const { api } = await opened(1);
    vi.mocked(api.comment).mockRejectedValueOnce(new SendError("Pinpoint can't connect right now.", true));
    await act(async () => {
      vi.advanceTimersByTime(THREAD_FRESH_MS);
    });
    await settle();
    expect($(".pins-number")!.textContent).toBe("SAMPLE-1");
    expect($(".problem-text")).toBeNull();
    let late: (got: PinComment) => void = () => {};
    vi.mocked(api.comment).mockImplementationOnce(() => new Promise<PinComment>((done) => (late = done)));
    await act(async () => {
      vi.advanceTimersByTime(THREAD_FRESH_MS);
    });
    await press(button("Claim"));
    await settle();
    late(fullOf(pins[0]!, [line({})]));
    await settle();
    expect($$(".msg, .act").some((m) => m.textContent?.includes("Dele Developer"))).toBe(true);
  });

  it("shows the comment and its thread, with the actions the role allows on its status", async () => {
    await opened(1);
    expect($(".pins-number")!.textContent).toBe("SAMPLE-1");
    expect($(".pins-status")!.textContent).toBe("Open");
    expect($$(".pins-thread li").map((l) => l.textContent)).toEqual(["Rita Reviewer made it" + timeAgo(AT)]);
    expect($$(".pins-actions button").map((b) => b.textContent)).toEqual(["Claim", "Pass on", "Won't do"]);
    expect($(".pins-inbox")!.getAttribute("href")).toBe("http://pp.test/inbox/projects/sample/comments?env=demo&c=SAMPLE-1");
  });

  it("offers a reviewer only what is theirs, and no reply box to a role without reply", async () => {
    await opened(3, fakeApi({ permissions: vi.fn(async () => ["view", "accept_own"] as Permission[]) }));
    expect($(".pins-actions")).toBeNull();
    expect($(".pins-reply")).toBeNull();
    pins[2] = { ...pins[2]!, mine: { made: true, claimed: false, passed: false, tagged: false } };
    render(null, root);
    await opened(3, fakeApi({ permissions: vi.fn(async () => ["view", "accept_own", "reply"] as Permission[]) }));
    expect($$(".pins-actions button").map((b) => b.textContent)).toEqual(["Accept", "Reopen"]);
    expect($(".pins-reply")).not.toBeNull();
  });

  it("claims at a press, shows the change and reads the pins again", async () => {
    const { api } = await opened(1);
    const before = vi.mocked(api.pins).mock.calls.length;
    await press(button("Claim"));
    expect(api.act).toHaveBeenCalledWith("SAMPLE-1", "claim", {});
    expect($(".pins-status")!.textContent).toBe("In progress");
    expect(root.textContent).toMatch(/Dele Developer claimed it/);
    expect(vi.mocked(api.pins).mock.calls.length).toBeGreaterThan(before);
  });

  it("asks why for won't do, checks it, and says the server's refusal in the box keeping the words", async () => {
    const act$ = vi.fn().mockRejectedValueOnce(new SendError("SAMPLE-1 was claimed by Grace Hopper a moment ago.", false, false, "wrong_status"));
    const { api } = await opened(1, fakeApi({ act: act$ }));
    await press(button("Won't do"));
    await press(button("Mark won't do"));
    expect($(".pins-box")!.textContent).toMatch(/Write something first\./);
    expect(api.act).not.toHaveBeenCalled();
    type(field("Why it will not be done"), "Out of scope.");
    await press(button("Mark won't do"));
    expect(api.act).toHaveBeenCalledWith("SAMPLE-1", "wont_do", { text: "Out of scope." });
    expect($(".pins-box")!.textContent).toMatch(/SAMPLE-1 was claimed by Grace Hopper a moment ago\./);
    expect((field("Why it will not be done") as HTMLTextAreaElement).value).toBe("Out of scope.");
    await press(button("Cancel"));
    expect($(".pins-box")).toBeNull();
  });

  it("asks for the whole commit and a note to mark it fixed", async () => {
    pins[1] = { ...pins[1]!, mine: { made: false, claimed: true, passed: false, tagged: false } };
    const { api } = await opened(2);
    await press(button("Mark fixed"));
    type(field("The commit that fixed it"), "abc1234");
    type(field("What was changed"), "Totals now include refunds.");
    await press(button("Mark fixed"));
    expect($(".pins-box")!.textContent).toMatch(/The whole commit: 40 letters and digits/);
    expect(api.act).not.toHaveBeenCalled();
    type(field("The commit that fixed it"), "  abcdef0123456789abcdef0123456789abcdef01 ");
    await press(button("Mark fixed"));
    expect(api.act).toHaveBeenCalledWith("SAMPLE-2", "fix", { commit: "abcdef0123456789abcdef0123456789abcdef01", note: "Totals now include refunds." });
  });

  it("passes it on to someone chosen from who can see the project, with a note", async () => {
    const { api } = await opened(1);
    await press(button("Pass on"));
    const to = field("Pass it to") as HTMLSelectElement;
    expect([...to.options].map((o) => o.textContent)).toEqual(["Choose someone", "Tobi Developer"]);
    type(field("A note for them"), "Yours, Tobi.");
    await press($$(".pins-box button").find((b) => b.textContent === "Pass on")!);
    expect($(".pins-box")!.textContent).toMatch(/Choose who to pass it to\./);
    act(() => {
      to.value = "p-tobi";
      to.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await press($$(".pins-box button").find((b) => b.textContent === "Pass on")!);
    expect(api.act).toHaveBeenCalledWith("SAMPLE-1", "pass", { to: "p-tobi", note: "Yours, Tobi." });
  });

  it("sends a reply with Ctrl+Enter and shows it in the thread", async () => {
    const { api } = await opened(1);
    const reply = field("Reply");
    type(reply, "Seen on Chrome too.");
    act(() => {
      reply.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
    });
    await settle();
    expect(api.reply).toHaveBeenCalledWith("SAMPLE-1", "Seen on Chrome too.");
    const said = $$(".msg").find((m) => m.textContent?.includes("Seen on Chrome too."))!;
    expect(said.querySelector("b")!.textContent).toBe("Dele Developer");
    expect((field("Reply") as HTMLTextAreaElement).value).toBe("");
  });

  it("says when it was made on an older version, and when it may not be the right part, with the close-up", async () => {
    pins[0] = { ...pins[0]!, commit: "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", close_up: "pic-1", anchor: exampleAnchor({ pp_id: "gone", usage_chain: [], text: "part-1", css_path: "" }) };
    await opened(1);
    expect(root.textContent).toMatch(/Made on an older version \(1111111\)/);
    expect(root.textContent).toMatch(/not sure this is the part it was made on/);
    expect($(".close-up img")!.getAttribute("src")).toBe("http://pp.test/files/pic-1?sig=1");
  });

  it("goes back to the list", async () => {
    await opened(1);
    await press(button("All comments on this page"));
    expect($(".pins-filters")).not.toBeNull();
  });
});

describe("staying fresh (D-104)", () => {
  it("shows none of the last page's pins when the new page's cannot be read", async () => {
    const pinsRead = vi.fn(async () => ({ items: pins, more: false }));
    await show(fakeApi({ pins: pinsRead }));
    expect($$(".pin")).toHaveLength(3);
    pinsRead.mockRejectedValue(new SendError("Pinpoint can't connect right now.", true));
    window.history.pushState(null, "", "/orders/9");
    await vi.waitFor(() => expect(pinsRead).toHaveBeenLastCalledWith("demo", "/orders/9"), { timeout: PAGE_LOOK_MS * 4 });
    await settle();
    expect($$(".pin")).toHaveLength(0);
  });

  it("finds the parts again when the app's page changes, not when Pinpoint's own does", async () => {
    await show(fakeApi());
    const part = document.querySelector<HTMLElement>('[data-pp="part-1"]')!;
    part.getBoundingClientRect = () => ({ left: 400, top: 50, width: 200, height: 30, right: 600, bottom: 80, x: 400, y: 50, toJSON: () => ({}) }) as DOMRect;
    const pause = () => act(() => new Promise((done) => setTimeout(done, FIND_AGAIN_MS + 100)));
    root.querySelector(".pin")!.setAttribute("class", "pin pin-waiting"); // Pinpoint's own
    await pause();
    expect($(".pin")!.style.left).toBe("100px");
    part.setAttribute("class", "moved"); // the app's
    await pause();
    expect($(".pin")!.style.left).toBe("400px");
  });

  it("groups the dots that would touch into one count, which lists just them in the panel (D-179)", async () => {
    pins = [pinOf(1), pinOf(2, { anchor: exampleAnchor({ pp_id: "part-1", usage_chain: [], text: null, css_path: "" }) }), pinOf(3)];
    const { props } = await show(fakeApi());
    const group = $(".pin-group")!;
    expect([group.textContent, group.getAttribute("aria-label"), group.style.left, group.style.top]).toEqual(["2", "2 comments here: SAMPLE-1, SAMPLE-2", "100px", "50px"]);
    expect($$(".pin:not(.pin-group)").map((p) => p.textContent)).toEqual(["3"]);
    act(() => group.click());
    expect(props.onOpen).toHaveBeenLastCalledWith(true);
  });

  it("lists a group's comments alone in the panel until Show all, and outlines the part a dot points at", async () => {
    pins = [pinOf(1), pinOf(2, { anchor: exampleAnchor({ pp_id: "part-1", usage_chain: [], text: null, css_path: "" }) }), pinOf(3)];
    await show(fakeApi(), { open: true });
    expect($$(".pins-line")).toHaveLength(3);
    act(() => $(".pin-group")!.click());
    expect($$(".pins-line").map((l) => l.textContent?.includes("Comment 3"))).toEqual([false, false]);
    expect($(".pins-notice")!.textContent).toMatch(/^2 comments at one spot on the page/);
    act(() => $$(".pins-notice button")[0]!.click());
    expect($$(".pins-line")).toHaveLength(3);
    expect($(".pin-part")).toBeNull();
    act(() => {
      $(".pin:not(.pin-group)")!.dispatchEvent(new FocusEvent("focus"));
    });
    expect($(".pin-part")!.style.left).toBe(`${(document.querySelector('[data-pp="part-3"]') as HTMLElement).getBoundingClientRect().left - 4}px`);
  });

  it("reads the pins of the page the app moves to", async () => {
    const api = fakeApi();
    await show(api);
    window.history.pushState(null, "", "/orders/8?tab=refunds");
    await vi.waitFor(() => expect(api.pins).toHaveBeenLastCalledWith("demo", "/orders/8"), { timeout: PAGE_LOOK_MS * 4 });
  });

  it("reads them again every 30 seconds while the page is looked at, and not while it is hidden", async () => {
    vi.useFakeTimers();
    const api = fakeApi();
    await show(api);
    const first = vi.mocked(api.pins).mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(29_999);
    });
    expect(vi.mocked(api.pins).mock.calls.length).toBe(first);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(vi.mocked(api.pins).mock.calls.length).toBe(first + 1);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(vi.mocked(api.pins).mock.calls.length).toBe(first + 1);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(vi.mocked(api.pins).mock.calls.length).toBe(first + 2);
  });

  it("reads them again when the person comes back to the window (D-181)", async () => {
    const api = fakeApi();
    await show(api);
    const first = vi.mocked(api.pins).mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(vi.mocked(api.pins).mock.calls.length).toBe(first + 1);
  });

  it("reads them again once the person sent a comment", async () => {
    const api = fakeApi();
    const { draw } = await show(api);
    const first = vi.mocked(api.pins).mock.calls.length;
    draw({ fresh: 1 });
    await settle();
    expect(vi.mocked(api.pins).mock.calls.length).toBe(first + 1);
  });
});

describe("opened from Open in app (13.3, D-158)", () => {
  const stepOn = (id: string, more: Partial<StepRecord> = {}): StepRecord => ({ kind: "click", pp_id: id, index: 0, name: id, key: null, path: OPENED_AT, wrote: false, at: AT, ...more });
  const scrolled: Element[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    window.history.replaceState(null, "", `${OPENED_AT}?pp=1&pp_open=SAMPLE-1`);
  });

  it("repeats the steps, flashes the part, opens its thread and forgets pp_open", async () => {
    let pressed = 0;
    document.querySelector('[data-pp="part-2"]')!.addEventListener("click", () => pressed++);
    threads.set("SAMPLE-1", fullOf(pins[0]!, [line({})], [stepOn("part-2")]));
    const api = fakeApi();
    const { props, draw } = await show(api, { opening: "sample-1" });
    await vi.waitFor(() => expect(props.onOpen).toHaveBeenCalledWith(true), { timeout: 2000 });
    expect(api.comment).toHaveBeenCalledWith("SAMPLE-1");
    expect(pressed).toBe(1);
    expect(scrolled).toEqual([document.querySelector('[data-pp="part-1"]')]);
    expect($(".flash")).not.toBeNull();
    expect(window.location.search).toBe("?pp=1");
    draw({ open: true });
    await settle();
    expect($(".pins-heading")!.textContent).toBe("Comment 1");
    expect($(".pins-steps")).toBeNull(); // every step was repeated
  });

  it("lists the steps it did not repeat, and why", async () => {
    threads.set("SAMPLE-1", fullOf(pins[0]!, [line({})], [stepOn("part-2"), stepOn("part-3", { name: "Button: Save", wrote: true })]));
    const { props, draw } = await show(fakeApi(), { opening: "SAMPLE-1" });
    await vi.waitFor(() => expect(props.onOpen).toHaveBeenCalledWith(true), { timeout: 2000 });
    draw({ open: true });
    await settle();
    expect($(".pins-steps")!.previousElementSibling!.textContent).toBe("Pinpoint does not repeat a step that changes data. To reach the part it was made on, do these yourself:");
    expect($$(".pins-steps li").map((l) => l.textContent)).toEqual(["Press Button: Save"]);
  });

  it("says when the comment cannot be opened, or is not among this page's comments", { timeout: 10_000 }, async () => {
    const refused = fakeApi({ comment: vi.fn().mockRejectedValue(new SendError("There is no comment with that number.", false)) });
    const first = await show(refused, { opening: "SAMPLE-9" });
    await vi.waitFor(() => expect(first.props.onOpen).toHaveBeenCalledWith(true), { timeout: 2000 });
    first.draw({ open: true });
    await settle();
    expect($(".pins-notice")!.textContent).toBe("SAMPLE-9 could not be opened. There is no comment with that number.");
    render(null, root);
    window.history.replaceState(null, "", `${OPENED_AT}?pp_open=SAMPLE-99`);
    threads.set("SAMPLE-99", fullOf(pinOf(99), [line({})]));
    const second = await show(fakeApi(), { opening: "SAMPLE-99" });
    // Its part is not on the page: looked for until PART_WAIT_MS has gone.
    await vi.waitFor(() => expect(second.props.onOpen).toHaveBeenCalledWith(true), { timeout: PART_WAIT_MS + 1000 });
    second.draw({ open: true });
    await settle();
    expect($(".pins-notice")!.textContent).toBe("SAMPLE-99 is not among this page's comments here. Open it in Pinpoint to see it.");
  });

  it("waits for a sign-in, with the panel open saying so, then goes to the comment", async () => {
    const pinsRead = vi.fn().mockRejectedValueOnce(new SendError("Sign in to see the comments.", false, true));
    pinsRead.mockImplementation(async () => ({ items: pins, more: false }));
    const api = fakeApi({ pins: pinsRead });
    const { props, draw } = await show(api, { opening: "SAMPLE-1" });
    expect(props.onOpen).toHaveBeenCalledWith(true);
    expect(api.comment).not.toHaveBeenCalled();
    draw({ fresh: 1 }); // signed in
    await vi.waitFor(() => expect(api.comment).toHaveBeenCalledWith("SAMPLE-1"), { timeout: 2000 });
  });

  it("goes nowhere for what is not a comment number", async () => {
    const api = fakeApi();
    await show(api, { opening: "<b>hello</b>" });
    await settle();
    expect(api.comment).not.toHaveBeenCalled();
  });
});

describe("the pins' words", () => {
  it("narrow the pins: mine is made by, held by, passed on to or tagging the person; done ones only on request", () => {
    const mine = (m: Partial<Pin["mine"]>) => pinOf(1, { mine: { made: false, claimed: false, passed: false, tagged: false, ...m } });
    expect([mine({ made: true }), mine({ claimed: true }), mine({ passed: true }), mine({ tagged: true }), mine({})].map((p) => passes(p, "mine", false))).toEqual([true, true, true, true, false]);
    expect(passes(pinOf(1, { status: "accepted" }), "all", false)).toBe(false);
    expect(passes(pinOf(1, { status: "accepted" }), "all", true)).toBe(true);
    expect(passes(pinOf(1, { status: "live" }), "check", false)).toBe(true);
    expect(passes(pinOf(1, { status: "reopened" }), "waiting", false)).toBe(true);
  });

  it("say each thread line and how long ago in plain words", () => {
    expect(threadWords(line({ type: "passed", by: { name: "Ada" }, to: { name: "Tobi" }, text: "Over to you." }))).toBe("Ada passed it on to Tobi");
    expect(threadWords(line({ type: "passed", by: { name: "Ada" }, to: { name: "Tobi" } }))).toBe("Ada made it for Tobi");
    expect(threadWords(line({ type: "cleared", by: { name: "Dee" } }))).toBe("Dee cleared it for agents"); // D-220
    expect(threadWords(line({ type: "tagged", by: { name: "Ada" }, to: { name: "Tobi" } }))).toBe("Ada tagged Tobi");
    expect(threadWords(line({ type: "claimed", by: { name: "Ada" }, to: { name: "Tobi" } }))).toBe("Ada took it over from Tobi");
    expect(threadWords(line({ type: "fix_live", by: null, commit: "1234567890" }))).toBe("The fix went live in the deploy of 1234567");
    expect(threadWords(line({ type: "status", by: { name: "Ada" }, from_status: "in_progress", to_status: "open" }))).toBe("Ada let it go; it is open again");
    expect(threadWords(line({ type: "status", by: { name: "Ada" }, from_status: "fixed", to_status: "reopened" }))).toBe("Ada reopened it");
    expect(threadWords(line({ type: "fix_linked", by: { name: "Ada" }, commit: null }))).toBe("Ada marked it fixed, with no commit linked");
    expect(threadWords(line({ type: "fix_linked", by: { name: "Ada" }, commit: "abcdef123456" }))).toBe("Ada marked it fixed in abcdef1");
    // Only what someone wrote is a message (D-179); an added link or image never is.
    expect([line({ type: "reply", text: "Seen." }), line({ type: "status", text: "Still wrong." }), line({ type: "claimed" }), line({ type: "reply", text: "  " }), line({ type: "extra_added", text: "https://x.test" })].map(isMessage)).toEqual([true, true, false, false, false]);
    const now = Date.parse(AT);
    expect([0, 120, 7200, 3 * 86_400].map((s) => timeAgo(new Date(now - s * 1000).toISOString(), now))).toEqual(["just now", "2 min ago", "2 h ago", "3 days ago"]);
  });
});
