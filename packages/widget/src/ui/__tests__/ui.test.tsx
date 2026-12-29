// @vitest-environment jsdom
// The widget's own controls, drawn with Preact in a plain page (the shield is tested in picker.test).
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { statusOf } from "../app";
import { CommentForm, leftTone } from "../comment-form";
import { CommentMenu, OutlineView } from "../pick-overlay";
import { Toolbar, type Status } from "../toolbar";
import { Notice, SENT_SHOWN_MS } from "../notice";
import { HelpPanel, readShowTips, saveShowTips, Tips, TIPS_SELECTED } from "../tips";
import { giveRoom } from "../../pick/give-room";
import { roomHeight, setBarHeight } from "../bar-room";
import { HINT_DELAY_MS, hintPlace } from "../hint";
import { NotAnImage, shrinkImage } from "@pinpointjs/shared/extras";

// jsdom cannot draw images: the shrink stands in, giving a small WebP or refusing (D-169).
vi.mock("@pinpointjs/shared/extras", async (real) => ({ ...(await real<typeof import("@pinpointjs/shared/extras")>()), shrinkImage: vi.fn() }));

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  localStorage.clear();
});
afterEach(() => {
  render(null, root);
  root.remove();
});
// The mouse (or a finger) coming onto a control: Pinpoint's tooltips answer only to the mouse.
const pointer = (target: Element, type: string, pointerType = "mouse") => {
  const event = new Event(type);
  Object.defineProperty(event, "pointerType", { value: pointerType });
  act(() => {
    target.dispatchEvent(event);
  });
};
const wait = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});
// What the tooltip says once the mouse has rested on the control.
const hintFor = (target: Element) => {
  vi.useFakeTimers();
  try {
    pointer(target, "pointerenter");
    wait(HINT_DELAY_MS);
    const says = document.querySelector(".hint")?.textContent ?? null;
    pointer(target, "pointerleave");
    return says;
  } finally {
    vi.useRealTimers();
  }
};
const key = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

describe("the right-click menu (D-050)", () => {
  const draw = () => {
    const onChoose = vi.fn();
    const onClose = vi.fn();
    render(<CommentMenu point={{ x: 10, y: 10 }} name="Heading: Dashboard" onChoose={onChoose} onClose={onClose} />, root);
    return { onChoose, onClose, items: [...root.querySelectorAll<HTMLButtonElement>(".menu-item")] };
  };
  it("offers the four kinds, each with an icon and its letter, and says what it is on", () => {
    const { items } = draw();
    expect(items.map((b) => b.querySelector(".menu-label")!.textContent)).toEqual(["Change", "Bug", "Question", "Note"]);
    expect(items.every((b) => b.querySelector("svg") && b.querySelector("kbd"))).toBe(true);
    expect(root.querySelector(".menu-name")!.textContent).toBe("Heading: Dashboard");
  });
  it("takes the keyboard at once: arrows move, a letter chooses, Esc closes", () => {
    const { items, onChoose, onClose } = draw();
    expect(document.activeElement).toBe(items[0]);
    key(items[0]!, "ArrowDown");
    expect(document.activeElement).toBe(items[1]);
    key(items[1]!, "ArrowUp");
    key(items[0]!, "ArrowUp");
    expect(document.activeElement).toBe(items[3]);
    key(items[3]!, "q");
    expect(onChoose).toHaveBeenCalledWith("question");
    key(items[3]!, "Escape");
    expect(onClose).toHaveBeenCalled();
  });
  it("a click on a kind chooses it", () => {
    const { items, onChoose } = draw();
    items[1]!.click();
    expect(onChoose).toHaveBeenCalledWith("bug");
  });
});

describe("the form opens with the kind chosen (D-050)", () => {
  it("has Bug pressed and asks what goes wrong", () => {
    render(<CommentForm name="Heading: Dashboard" kind="bug" box={{ x: 0, y: 0, w: 10, h: 10 }} words={null} maxChars={null} commentsLeft={null} people={[]} extrasMost={0} onSend={vi.fn()} onCancel={vi.fn()} />, root);
    const pressed = root.querySelector(".kinds button[aria-pressed=true]")!;
    expect(pressed.textContent).toBe("Bug");
    expect(pressed.querySelector("svg")).not.toBeNull();
    expect(root.querySelector("textarea")!.placeholder).toBe("What goes wrong?");
  });
});

describe("what the notice says once a comment is sent", () => {
  it("names a whole-screen picture left out for want of space apart from one that failed to send (9.5)", () => {
    expect(statusOf({ state: "sent", number: "SAMPLE-3", missingPictures: 0, screenLeftOut: false, missingExtras: 0 })).toEqual({ text: "Sent as SAMPLE-3", tone: "ok" });
    expect(statusOf({ state: "sent", number: "SAMPLE-3", missingPictures: 0, screenLeftOut: true, missingExtras: 0 })).toEqual({ text: "Sent as SAMPLE-3, without the whole-screen picture: this project has used all its space", tone: "problem" });
    expect(statusOf({ state: "sent", number: "SAMPLE-3", missingPictures: 1, screenLeftOut: false, missingExtras: 0 })?.text).toBe("Sent as SAMPLE-3, without a picture");
    expect(statusOf({ state: "sent", number: "SAMPLE-3", missingPictures: 0, screenLeftOut: false, missingExtras: 1 })?.text).toBe("Sent as SAMPLE-3, without a link or image you added");
    expect(statusOf({ state: "sent", number: "SAMPLE-3", missingPictures: 2, screenLeftOut: false, missingExtras: 2 })).toEqual({ text: "Sent as SAMPLE-3, without its pictures and 2 links or images you added", tone: "problem" });
  });
});

describe("the form and today's comments (9.5, D-119)", () => {
  const draw = (commentsLeft: number | null) => {
    const onSend = vi.fn();
    render(<CommentForm name="Button: Refund" kind="change" box={{ x: 0, y: 0, w: 10, h: 10 }} words={null} maxChars={5000} commentsLeft={commentsLeft} people={[]} extrasMost={0} onSend={onSend} onCancel={vi.fn()} />, root);
    const text = root.querySelector<HTMLTextAreaElement>("textarea")!;
    text.value = "Move it above the table.";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    return { onSend, form: root.querySelector("form")!, count: () => root.querySelector(".count-line")!.textContent, tag: () => root.querySelector(".left-tag")?.className ?? null, send: root.querySelector<HTMLButtonElement>("button[type=submit]")! };
  };
  it("says how many are left only when few are", async () => {
    const many = draw(11);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(many.count()).toBe("24 / 5000");
    expect(many.tag()).toBeNull();
    const few = draw(10);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(few.count()).toBe("24 / 500010 comments left today");
    expect(few.tag()).toBe("left-tag ok");
    const one = draw(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(one.count()).toBe("24 / 50001 comment left today");
    expect(one.tag()).toBe("left-tag danger");
    expect(draw(null).count()).not.toMatch(/left today/);
  });
  it("turns the tag from green to amber to red as they run out (D-122)", () => {
    expect([10, 6, 5, 3, 2, 1].map(leftTone)).toEqual(["ok", "ok", "warn", "warn", "danger", "danger"]);
  });
  it("with none left, says so and sends nothing", async () => {
    const { onSend, form, send } = draw(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(root.querySelector(".problem-text")!.textContent).toMatch(/^No comments left for now: this project takes a set number from each person a day\. You can comment again (today|tomorrow|\w+day \d+ \w+) at .+\.$/);
    expect(send.disabled).toBe(true);
    form.requestSubmit();
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe("the form's optional title (D-061)", () => {
  const draw = () => {
    const onSend = vi.fn();
    render(<CommentForm name="Button: Refund" kind="change" box={{ x: 0, y: 0, w: 10, h: 10 }} words={null} maxChars={null} commentsLeft={null} people={[]} extrasMost={0} onSend={onSend} onCancel={vi.fn()} />, root);
    const title = root.querySelector<HTMLInputElement>("input.title")!;
    const text = root.querySelector<HTMLTextAreaElement>("textarea")!;
    const type = (box: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      box.value = value;
      box.dispatchEvent(new Event("input", { bubbles: true }));
    };
    return { onSend, title, text, type, form: root.querySelector("form")! };
  };
  it("sends the title trimmed, and null when it is left empty", async () => {
    const { onSend, title, text, type, form } = draw();
    expect(title.getAttribute("aria-label")).toBe("Title (optional)");
    expect(title.maxLength).toBe(120);
    expect(title.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // above the text
    type(text, "Move it above the table.");
    await new Promise((resolve) => setTimeout(resolve, 20));
    form.requestSubmit();
    expect(onSend).toHaveBeenLastCalledWith(expect.objectContaining({ title: null, text: "Move it above the table." }));
    type(title, "  Refund button is hidden ");
    await new Promise((resolve) => setTimeout(resolve, 20));
    form.requestSubmit();
    expect(onSend).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Refund button is hidden" }));
  });
  it("Enter in the title goes on to the text, and sends nothing", () => {
    const { onSend, title, text } = draw();
    title.focus();
    key(title, "Enter");
    expect(document.activeElement).toBe(text);
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe("tips (D-050)", () => {
  it("show keys and icons before each thing they do", () => {
    render(<Tips tips={TIPS_SELECTED} />, root);
    const tips = [...root.querySelectorAll(".tip")];
    expect(tips.map((t) => t.lastChild!.textContent)).toEqual(["Comment", "Quick comment", "Adjust the box", "Undo choice", "Use the page as normal"]);
    expect(tips[0]!.querySelector("svg")).not.toBeNull();
    expect([...tips[3]!.querySelectorAll("kbd")].map((k) => k.textContent)).toEqual(["Esc"]);
  });
  it("sit in the toolbar, for what can be done now; the outline's label is the name alone (D-053)", () => {
    const bar = (selected: boolean) => (
      <Toolbar unfolded picking canPick now="Now" selected={selected} showTips helpOpen={false} onComment={vi.fn()} onShrink={vi.fn()} onShowBar={vi.fn()} onHideTips={vi.fn()} onHelp={vi.fn()} onTurnOff={vi.fn()} onHeight={vi.fn()} />
    );
    render(bar(false), root);
    expect([...root.querySelectorAll(".bar-tips .tip")].map((t) => t.lastChild!.textContent)).toContain("Click to choose");
    render(bar(true), root);
    expect([...root.querySelectorAll(".bar-tips .tip")].map((t) => t.lastChild!.textContent)).toContain("Comment");
    render(<OutlineView outline={{ element: null, name: "Button: Save", box: { x: 10, y: 300, w: 50, h: 20 }, area: false, locked: true }} />, root);
    expect(root.querySelector(".label")!.textContent).toBe("Button: Save");
    expect(root.querySelector(".label .tips")).toBeNull();
  });
  it("the bar's Freeze button freezes the page and shows it is pressed, and F is a tip (D-186)", () => {
    const onFreeze = vi.fn();
    const bar = (picking: boolean, frozen: boolean) => (
      <Toolbar unfolded picking={picking} frozen={frozen} onFreeze={onFreeze} canPick now="Now" selected={false} showTips helpOpen={false} onComment={vi.fn()} onShrink={vi.fn()} onShowBar={vi.fn()} onHideTips={vi.fn()} onHelp={vi.fn()} onTurnOff={vi.fn()} onHeight={vi.fn()} />
    );
    render(bar(false, false), root);
    expect(root.querySelector("[aria-label='Freeze the page']")).toBeNull();
    render(bar(true, false), root);
    const button = root.querySelector<HTMLButtonElement>("[aria-label='Freeze the page']")!;
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("F");
    button.click();
    expect(onFreeze).toHaveBeenCalledTimes(1);
    render(bar(true, true), root);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect([...root.querySelectorAll(".bar-tips .tip")].map((t) => t.lastChild!.textContent)).toContain("Freeze the page");
  });
  it("stay hidden in this browser once hidden, and come back", () => {
    expect(readShowTips(window)).toBe(true);
    saveShowTips(window, false);
    expect(readShowTips(window)).toBe(false);
    saveShowTips(window, true);
    expect(readShowTips(window)).toBe(true);
  });
  it("can be turned back on from Help, which lists what there is to do", () => {
    const onShowTips = vi.fn();
    render(<HelpPanel showTips={false} bottom={60} onShowTips={onShowTips} onClose={vi.fn()} />, root);
    expect([...root.querySelectorAll(".help h3")].map((h) => h.textContent)).toEqual(["Turning it on and off", "Choosing what to comment on", "Getting the box just right", "Commenting"]);
    root.querySelector<HTMLInputElement>(".help-switch input")!.click();
    expect(onShowTips).toHaveBeenCalledWith(true);
  });
  it("Help closes with Esc", () => {
    const onClose = vi.fn();
    render(<HelpPanel showTips bottom={60} onShowTips={vi.fn()} onClose={onClose} />, root);
    key(root.querySelector(".help")!, "Escape");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the bar and the small button (D-055)", () => {
  const toolbar = (unfolded: boolean, onComment = vi.fn(), onHeight = vi.fn(), more: { picking?: boolean; onShrink?: () => void; onShowBar?: () => void } = {}) => (
    <Toolbar
      unfolded={unfolded}
      picking={more.picking ?? unfolded}
      canPick
      now="Now"
      selected={false}
      showTips
      helpOpen={false}
      onComment={onComment}
      onShrink={more.onShrink ?? vi.fn()}
      onShowBar={more.onShowBar ?? vi.fn()}
      onHideTips={vi.fn()}
      onHelp={vi.fn()}
      onTurnOff={vi.fn()}
      onHeight={onHeight}
    />
  );
  it("folds into one small button that starts commenting", () => {
    const onComment = vi.fn();
    render(toolbar(false, onComment), root);
    expect(root.querySelector(".toolbar")).toBeNull();
    const button = root.querySelector<HTMLButtonElement>(".fold-button")!;
    expect(button.getAttribute("aria-label")).toBe("Enter comment mode");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Alt+C");
    // Pinpoint's own tooltip, never the browser's title box.
    expect(button.hasAttribute("title")).toBe(false);
    expect(hintFor(button)).toBe("Enter comment modeAlt+C");
    // Pinpoint's own mark, the tap pointer with its click marks, not the old ring (D-060).
    expect(button.querySelector("svg.pp-mark .pp-mark-arrow")).not.toBeNull();
    expect(button.querySelectorAll("svg.pp-mark .pp-mark-rays path")).toHaveLength(3);
    expect(button.querySelector(".mark")).toBeNull();
    button.click();
    expect(onComment).toHaveBeenCalledTimes(1);
  });
  it("opens into the bar, whose Comment button has no icon, and says what it takes when it folds", () => {
    const onHeight = vi.fn();
    render(toolbar(true, vi.fn(), onHeight), root);
    expect(root.querySelector(".fold-button")).toBeNull();
    const main = root.querySelector(".toolbar .button.main")!;
    expect(main.textContent).toBe("Exit comment mode");
    expect(main.querySelector("svg")).toBeNull();
    onHeight.mockClear();
    render(toolbar(false, vi.fn(), onHeight), root);
    expect(onHeight).toHaveBeenCalled(); // the corner's size: measured in the browser check (jsdom draws nothing)
  });
  it("shrinks into the small button while picking goes on, which says so and opens the bar again (D-064)", () => {
    const onShrink = vi.fn();
    render(toolbar(true, vi.fn(), vi.fn(), { onShrink }), root);
    const shrink = root.querySelector<HTMLButtonElement>('.toolbar button[aria-label="Shrink to the corner"]')!;
    expect(shrink.querySelector("svg")).not.toBeNull();
    shrink.click();
    expect(onShrink).toHaveBeenCalledTimes(1);
    const onComment = vi.fn();
    const onShowBar = vi.fn();
    render(toolbar(false, onComment, vi.fn(), { picking: true, onShowBar }), root);
    expect(root.querySelector(".toolbar")).toBeNull();
    expect(root.querySelector(".folded")!.classList.contains("on")).toBe(true);
    const button = root.querySelector<HTMLButtonElement>(".fold-button")!;
    expect(button.getAttribute("aria-label")).toBe("Comment mode is on. Show the bar");
    expect(button.hasAttribute("aria-keyshortcuts")).toBe(false);
    expect(hintFor(button)).toBe("Comment mode is onShow the bar");
    button.click();
    expect(onShowBar).toHaveBeenCalledTimes(1);
    expect(onComment).not.toHaveBeenCalled(); // picking is not stopped
  });
  it("offers no Shrink button when not picking", () => {
    render(toolbar(true, vi.fn(), vi.fn(), { picking: false }), root);
    expect(root.querySelector('.toolbar button[aria-label="Shrink to the corner"]')).toBeNull();
    render(toolbar(false), root);
    expect(root.querySelector(".folded")!.classList.contains("on")).toBe(false);
  });
  it("tell how a sending went: a turning ring while sending, sent for a few seconds, a problem until closed (D-056)", async () => {
    vi.useFakeTimers();
    try {
      const onClose = vi.fn();
      const notice = (status: Status) => <Notice status={status} bottom={60} onClose={onClose} />;
      const shown = () => root.querySelector(".notice .notice-text")?.textContent ?? null;
      render(notice({ text: "Sending…", tone: "plain" }), root);
      expect(shown()).toBe("Sending…");
      expect(root.querySelector(".notice .spinner")).not.toBeNull();
      expect(root.querySelector<HTMLElement>(".notice")!.style.bottom).toBe("60px");
      render(notice({ text: "Sent as SAMPLE-3", tone: "ok" }), root);
      await vi.advanceTimersByTimeAsync(10);
      expect(shown()).toBe("Sent as SAMPLE-3");
      expect(root.querySelector(".notice.ok svg")).not.toBeNull();
      await vi.advanceTimersByTimeAsync(SENT_SHOWN_MS);
      expect(shown()).toBeNull();
      render(notice({ text: "Not sent. Trying again.", tone: "problem" }), root);
      await vi.advanceTimersByTimeAsync(SENT_SHOWN_MS * 3);
      expect(shown()).toBe("Not sent. Trying again.");
      root.querySelector<HTMLButtonElement>(".notice-close")!.click();
      expect(onClose).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it("link a sent comment to what was saved, and stay while the mouse is on it (D-057)", async () => {
    vi.useFakeTimers();
    try {
      render(<Notice status={{ text: "Sent as SAMPLE-3", tone: "ok", link: "http://localhost:3475/saved/sample/SAMPLE-3" }} bottom={60} onClose={vi.fn()} />, root);
      const link = root.querySelector<HTMLAnchorElement>(".notice-link")!;
      expect(link.getAttribute("href")).toBe("http://localhost:3475/saved/sample/SAMPLE-3");
      expect(link.target).toBe("_blank");
      root.querySelector(".notice")!.dispatchEvent(new MouseEvent("mouseenter"));
      await vi.advanceTimersByTimeAsync(SENT_SHOWN_MS * 2);
      expect(root.querySelector(".notice")).not.toBeNull();
      root.querySelector(".notice")!.dispatchEvent(new MouseEvent("mouseleave"));
      await vi.advanceTimersByTimeAsync(SENT_SHOWN_MS + 100); // the timer starts again after the next frame
      expect(root.querySelector(".notice")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it("leave the bar with no sending line", () => {
    render(<Toolbar unfolded picking canPick now="Now" selected={false} showTips helpOpen={false} onComment={vi.fn()} onShrink={vi.fn()} onShowBar={vi.fn()} onHideTips={vi.fn()} onHelp={vi.fn()} onTurnOff={vi.fn()} onHeight={vi.fn()} />, root);
    expect(root.querySelector(".toolbar [role=status]")).toBeNull();
  });
  it("gives the page room at its bottom, added to its own, and puts its own value back, never touching <html>'s attributes (D-059)", () => {
    const html = document.documentElement;
    const rule = () => [...document.querySelectorAll("style[data-pinpoint-ui]")].map((node) => node.textContent);
    html.style.setProperty("padding-bottom", "10px");
    const before = html.getAttribute("style");
    const room = giveRoom(document);
    room.set(52);
    expect(rule()).toEqual(["html{padding-bottom:62px!important}"]);
    room.set(70); // the tips wrapped onto a second line
    expect(rule()).toEqual(["html{padding-bottom:80px!important}"]);
    expect(html.getAttribute("style")).toBe(before);
    room.set(0);
    expect(rule()).toEqual([]);
    expect(html.getAttribute("style")).toBe(before);
    html.removeAttribute("style");
    const again = giveRoom(document);
    again.restore(); // a room never set changes nothing
    const last = giveRoom(document);
    last.set(40);
    expect(rule()).toEqual(["html{padding-bottom:40px!important}"]);
    expect(html.hasAttribute("style")).toBe(false);
    last.restore();
    expect(rule()).toEqual([]);
  });
  it("keeps the label, the menu and the form above the bar", () => {
    setBarHeight(52);
    expect(roomHeight({ innerHeight: 800 })).toBe(748);
    render(<CommentMenu point={{ x: 100, y: 790 }} name="Button: Save" onChoose={vi.fn()} onClose={vi.fn()} />, root);
    const menu = root.querySelector<HTMLElement>(".menu")!;
    expect(parseFloat(menu.style.top) + 196).toBeLessThanOrEqual(window.innerHeight - 52); // jsdom draws nothing: the first guess of its height
    setBarHeight(0);
    expect(roomHeight({ innerHeight: 800 })).toBe(800);
  });
});

describe("the pins' button beside the small button (6.6, D-157)", () => {
  const bar = (pins: { count: number | null; open: boolean; onToggle: () => void } | undefined, picking = false, unfolded = false) => (
    <Toolbar unfolded={unfolded} picking={picking} canPick now="Now" selected={false} showTips helpOpen={false} pins={pins}
      onComment={vi.fn()} onShrink={vi.fn()} onShowBar={vi.fn()} onHideTips={vi.fn()} onHelp={vi.fn()} onTurnOff={vi.fn()} onHeight={vi.fn()} />
  );
  it("shows how many comments the page has, even none, so the filters can always be reached, and opens and closes the panel", () => {
    const onToggle = vi.fn();
    render(bar({ count: 0, open: false, onToggle }), root);
    const button = root.querySelector<HTMLButtonElement>(".folded .pins-button")!;
    expect(button.textContent).toBe("0");
    expect(button.getAttribute("aria-label")).toBe("This page's comments: 0");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(hintFor(button)).toBe("This page's comments0 comments");
    button.click();
    expect(onToggle).toHaveBeenCalledOnce();
    render(bar({ count: 1, open: true, onToggle }), root);
    expect(root.querySelector(".pins-button")!.getAttribute("aria-expanded")).toBe("true");
    expect(hintFor(root.querySelector(".pins-button")!)).toBe("Hide this page's comments1 comment");
  });
  it("is not there before the pins are read or when signed out, while shrunk for making a comment, or with the bar open", () => {
    const onToggle = vi.fn();
    for (const shape of [bar({ count: null, open: false, onToggle }), bar(undefined), bar({ count: 3, open: false, onToggle }, true), bar({ count: 3, open: false, onToggle }, false, true)]) {
      render(shape, root);
      expect(root.querySelector(".pins-button")).toBeNull();
    }
  });
});

describe("Pinpoint's own tooltip, never the browser's title box (D-067)", () => {
  const bar = (picking: boolean, unfolded = true) => (
    <Toolbar unfolded={unfolded} picking={picking} canPick now="Now" selected={false} showTips helpOpen={false}
      onComment={vi.fn()} onShrink={vi.fn()} onShowBar={vi.fn()} onHideTips={vi.fn()} onHelp={vi.fn()} onTurnOff={vi.fn()} onHeight={vi.fn()} />
  );
  it("no control Pinpoint draws has a title box", () => {
    const shapes = [
      bar(true),
      bar(false),
      bar(false, false),
      bar(true, false),
      <HelpPanel bottom={60} showTips onShowTips={vi.fn()} onClose={vi.fn()} />,
      <Notice status={{ text: "Could not send", tone: "problem" }} bottom={60} onClose={vi.fn()} />,
    ];
    for (const shape of shapes) {
      render(shape, root);
      expect(root.querySelectorAll("button").length).toBeGreaterThan(0);
      expect(root.querySelectorAll("[title]")).toHaveLength(0);
    }
  });
  it("every icon and short control in the bar, Help and the notification has one", () => {
    render(bar(true), root);
    const says = (selector: string) => hintFor(root.querySelector(selector)!);
    expect(says(".button.main")).toBe("Exit comment modeAlt+C");
    expect(says('[aria-label="Shrink to the corner"]')).toBe("Shrink to the cornerComment mode stays on");
    expect(says('[aria-label="How to use Pinpoint"]')).toBe("How to use Pinpoint");
    expect(says(".button.quiet")).toBe("Turn Pinpoint off in this browser. To turn it on again, press Open the app in your Pinpoint inbox.");
    expect(says(".bar-tips .link")).toBe("The tips come back from Help");
    render(<HelpPanel bottom={60} showTips onShowTips={vi.fn()} onClose={vi.fn()} />, root);
    expect(says('.help-head [aria-label="Close"]')).toBe("CloseEsc");
    render(<Notice status={{ text: "Could not send", tone: "problem" }} bottom={60} onClose={vi.fn()} />, root);
    expect(says(".notice-close")).toBe("Close");
  });
  it("waits on the mouse, goes when it leaves, on a press or Esc, and never answers a finger", () => {
    render(bar(true), root);
    const shrink = root.querySelector('[aria-label="Shrink to the corner"]')!;
    const shown = () => root.querySelector(".hint");
    vi.useFakeTimers();
    try {
      pointer(shrink, "pointerenter");
      wait(HINT_DELAY_MS - 1);
      expect(shown()).toBeNull(); // not at once: the mouse may only be passing
      wait(1);
      expect(shown()!.getAttribute("role")).toBe("tooltip");
      // It says more than the button's name, so the button is described by it while shown.
      expect(shrink.getAttribute("aria-describedby")).toBe(shown()!.id);
      pointer(shrink, "pointerleave");
      expect(shown()).toBeNull();
      expect(shrink.hasAttribute("aria-describedby")).toBe(false);
      pointer(shrink, "pointerenter");
      wait(HINT_DELAY_MS);
      pointer(shrink, "pointerdown");
      expect(shown()).toBeNull();
      pointer(shrink, "pointerenter");
      wait(HINT_DELAY_MS);
      act(() => {
        key(shrink, "Escape");
      });
      expect(shown()).toBeNull();
      pointer(shrink, "pointerenter", "touch");
      wait(HINT_DELAY_MS * 3);
      expect(shown()).toBeNull();
      // A tooltip that only repeats the button's name is hidden from screen readers.
      const help = root.querySelector('[aria-label="How to use Pinpoint"]')!;
      pointer(help, "pointerenter");
      wait(HINT_DELAY_MS);
      expect(shown()!.getAttribute("aria-hidden")).toBe("true");
      expect(help.hasAttribute("aria-describedby")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
  it("sits centred above its control, moved in to stay on screen, and below it when there is no room above", () => {
    const at = (left: number, top: number) => ({ left, top, width: 34, bottom: top + 34 });
    expect(hintPlace(at(500, 800), 120, 30, 1280, 900)).toEqual({ left: 457, top: 762 });
    expect(hintPlace(at(1230, 800), 200, 30, 1280, 900)).toEqual({ left: 1072, top: 762 }); // the right edge
    expect(hintPlace(at(0, 800), 200, 30, 1280, 900)).toEqual({ left: 8, top: 762 }); // the left edge
    expect(hintPlace(at(500, 20), 120, 30, 1280, 900)).toEqual({ left: 457, top: 62 }); // no room above
  });
});

describe("everyday words on screen, for any reviewer (D-068)", () => {
  const ENGINEER_WORDS = /\b(element|elements|picking|outline|outlined|select|selected|selecting|selection)\b/i;
  const bar = (picking: boolean, selected: boolean, unfolded = true) => (
    <Toolbar unfolded={unfolded} picking={picking} canPick now={null} selected={selected} showTips helpOpen={false}
      onComment={vi.fn()} onShrink={vi.fn()} onShowBar={vi.fn()} onHideTips={vi.fn()} onHelp={vi.fn()} onTurnOff={vi.fn()} onHeight={vi.fn()} />
  );
  // Each piece of text on its own, so the words of side-by-side parts are not run together.
  const texts = (node: Node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walker.nextNode()) found.push(walker.currentNode.textContent ?? "");
    return found.join(" ");
  };
  it("the bar, its tips, Help and every tooltip say nothing an engineer would", () => {
    const said: string[] = [];
    for (const shape of [bar(true, false), bar(true, true), bar(false, false), bar(true, false, false), bar(false, false, false)]) {
      render(shape, root);
      said.push(texts(root));
      for (const control of root.querySelectorAll("button")) {
        said.push(control.getAttribute("aria-label") ?? "", hintFor(control) ?? "");
      }
    }
    render(<HelpPanel bottom={60} showTips onShowTips={vi.fn()} onClose={vi.fn()} />, root);
    said.push(texts(root));
    render(<Tips tips={TIPS_SELECTED} />, root);
    said.push(texts(root));
    expect(said.join(" | ")).not.toMatch(ENGINEER_WORDS);
  });
});

// Tagging, who it is for, and links and images in the box (D-169).
describe("the form's people, links and images (D-169)", () => {
  const PEOPLE = [
    { id: "p-dana", name: "Dana Developer" },
    { id: "p-dele", name: "Dele Okafor" },
  ];
  const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
  const draw = (people = PEOPLE, extrasMost = 2) => {
    const onSend = vi.fn();
    const onCancel = vi.fn();
    render(<CommentForm name="Button: Refund" kind="change" box={{ x: 0, y: 0, w: 10, h: 10 }} words={null} maxChars={null} commentsLeft={null} people={people} extrasMost={extrasMost} onSend={onSend} onCancel={onCancel} />, root);
    const text = root.querySelector<HTMLTextAreaElement>("textarea")!;
    const type = (value: string) => {
      text.value = value;
      text.setSelectionRange(value.length, value.length);
      text.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const key = (k: string) => text.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const offered = () => [...root.querySelectorAll('[role="option"]')].map((o) => [o.textContent, o.getAttribute("aria-selected")]);
    const button = (name: string) => [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;
    return { onSend, onCancel, text, type, key, offered, button, form: root.querySelector("form")! };
  };

  it("offers the people an @ fits, moves with the arrows, and Enter writes the name in", async () => {
    const f = draw();
    expect(f.text.placeholder).toBe("What should change? Type @ to tag someone.");
    f.type("Ask @d");
    await tick();
    expect(f.offered()).toEqual([["DDDana Developer", "true"], ["DODele Okafor", "false"]]);
    expect(f.text.getAttribute("aria-activedescendant")).toBe("pp-tag-0");
    f.key("ArrowDown");
    await tick();
    expect(f.offered().map((o) => o[1])).toEqual(["false", "true"]);
    f.key("Enter");
    await tick();
    expect(f.text.value).toBe("Ask @Dele Okafor ");
    expect(f.offered()).toEqual([]);
  });

  it("tags a person once, however often they are chosen", async () => {
    const f = draw();
    f.type("@da");
    await tick();
    f.key("Enter");
    await tick();
    f.type(`${f.text.value}and @da`);
    await tick();
    f.key("Enter");
    await tick();
    expect(f.text.value).toBe("@Dana Developer and @Dana Developer ");
    f.form.requestSubmit();
    expect(f.onSend).toHaveBeenCalledWith(expect.objectContaining({ tagged: ["p-dana"] }));
  });

  it("puts the list away with Esc, leaving the comment open", async () => {
    const f = draw();
    f.type("@");
    await tick();
    expect(f.offered()).toHaveLength(2);
    f.key("Escape");
    await tick();
    expect(f.offered()).toEqual([]);
    expect(f.onCancel).not.toHaveBeenCalled();
  });

  it("sends who it is for, who is still tagged, and the links added", async () => {
    const f = draw();
    f.type("@da");
    await tick();
    f.key("Enter");
    await tick();
    const select = root.querySelector<HTMLSelectElement>(".for-line select")!;
    select.value = "p-dele";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    f.button("Add a link").click();
    // The address takes the keyboard once Preact has run its effects, at the next frame at the latest.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const [address, words] = [...root.querySelectorAll<HTMLInputElement>(".link-add input")];
    expect(document.activeElement).toBe(address);
    address!.value = "figma.com/x";
    address!.dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    f.button("Add the link").click();
    await tick();
    expect(root.querySelector(".link-add .problem-text")?.textContent).toBe("Give the full address, starting with http:// or https://.");
    address!.value = "https://www.figma.com/file/abc";
    address!.dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    words!.value = "Checkout frame";
    words!.dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    f.button("Add the link").click();
    await tick();
    expect([...root.querySelectorAll(".extra-chip")].map((c) => c.textContent)).toEqual(["Checkout frame"]);
    f.form.requestSubmit();
    expect(f.onSend).toHaveBeenCalledWith(
      expect.objectContaining({ text: "@Dana Developer ", forPerson: "p-dele", tagged: ["p-dana"], extras: [{ kind: "link", url: "https://www.figma.com/file/abc", label: "Checkout frame" }] }),
    );
  });

  it("drops a tag whose name was taken out of the words, and a link taken away", async () => {
    const f = draw();
    f.type("@da");
    await tick();
    f.key("Enter");
    await tick();
    f.type("Changed my mind");
    f.button("Add a link").click();
    await tick();
    const address = root.querySelector<HTMLInputElement>(".link-add input")!;
    address.value = "https://example.com/doc";
    address.dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    f.button("Add the link").click();
    await tick();
    root.querySelector<HTMLButtonElement>('button[aria-label="Take away example.com/doc"]')!.click();
    await tick();
    f.form.requestSubmit();
    expect(f.onSend).toHaveBeenCalledWith(expect.objectContaining({ forPerson: null, tagged: [], extras: [] }));
  });

  it("says when the project's most is reached, instead of offering more", async () => {
    const f = draw(PEOPLE, 1);
    f.button("Add a link").click();
    await tick();
    const address = root.querySelector<HTMLInputElement>(".link-add input")!;
    address.value = "https://example.com/a";
    address.dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    f.button("Add the link").click();
    await tick();
    expect(root.querySelector(".extras-full")?.textContent).toBe("One link or image is the most this project takes on a comment.");
    expect(f.button("Add a link")).toBeUndefined();
  });

  it("adds an image shrunk in the browser, or says why it could not", async () => {
    const shrunk = { blob: new Blob(["webp"], { type: "image/webp" }), width: 800, height: 600 };
    vi.mocked(shrinkImage).mockResolvedValueOnce(shrunk).mockRejectedValueOnce(new NotAnImage("That file is not an image. Choose a PNG, JPEG, WebP or GIF picture."));
    const f = draw();
    f.type("See the mock-up");
    const file = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const choose = (name: string) => {
      Object.defineProperty(file, "files", { value: [new File(["x"], name, { type: "image/png" })], configurable: true });
      file.dispatchEvent(new Event("change", { bubbles: true }));
    };
    choose("mock.png");
    await tick();
    expect([...root.querySelectorAll(".extra-chip")].map((c) => c.textContent)).toEqual(["mock.png"]);
    choose("notes.txt");
    await tick();
    expect(root.querySelector(".extras .problem-text")?.textContent).toBe("That file is not an image. Choose a PNG, JPEG, WebP or GIF picture.");
    f.form.requestSubmit();
    expect(f.onSend).toHaveBeenCalledWith(expect.objectContaining({ extras: [{ kind: "image", name: "mock.png", ...shrunk }] }));
  });

  it("shows none of it with nobody to tag and no links or images taken", async () => {
    const f = draw([], 0);
    f.type("@d");
    await tick();
    expect(f.offered()).toEqual([]);
    expect(f.text.placeholder).toBe("What should change?");
    expect(root.querySelector(".for-line")).toBeNull();
    expect(root.querySelector(".extras")).toBeNull();
  });
});
