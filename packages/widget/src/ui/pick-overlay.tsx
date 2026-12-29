// What picking draws over the page (design.md 6.3, D-049, D-050): the outline, its label (the plain
// name, and tips saying what the mouse and keys do now), the right-click menu of kinds, and the chip
// offered over selected words. The outline and label never catch the mouse.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { CommentKind } from "@pinpointjs/shared";
import { Icon, Key, type IconName } from "./icons";
import type { Outline, Point } from "../pick/picker";
import type { PickedWords } from "../pick/words";
import type { ScreenBox } from "../picture/take-pictures";
import { roomHeight, roomWidth } from "./bar-room";

// Preact 11 no longer adds "px" to plain numbers in a style, so every length says its unit.
export const px = (n: number) => `${Math.round(n * 100) / 100}px`;

const EDGE = 4;
const GAP = 4;
const LABEL_MOST = 360; // the widest the label grows before its name ends in "…"

// Where the label goes: above the box if it fits on the screen, else below it, else inside its top
// edge (a box that fills the screen). Always wholly on the screen.
export function placeLabel(box: ScreenBox, size: { w: number; h: number }, screenW: number, screenH: number): { left: number; top: number } {
  const above = box.y - GAP - size.h;
  const below = box.y + box.h + GAP;
  const top = above >= EDGE ? above : below + size.h <= screenH - EDGE ? below : Math.max(EDGE, box.y + GAP);
  return {
    left: Math.max(EDGE, Math.min(box.x, screenW - size.w - EDGE)),
    top: Math.min(top, screenH - size.h - EDGE),
  };
}

// The plain name, placed after measuring its size. Only the name, on one line, so it covers
// little of the page (D-053); the tips are in the toolbar.
// It is placed again whenever its size or the screen's width changes: Pinpoint's own font can
// arrive after the first measuring and make it wider, and an app that opens a menu can hide the
// page's scrollbar. It is never wider than the screen, so it is always whole (D-071).
function Label({ box, name }: { box: ScreenBox; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; most: number } | null>(null);
  const [changed, setChanged] = useState(0);
  useLayoutEffect(() => {
    const most = Math.max(0, Math.min(LABEL_MOST, roomWidth() - 2 * EDGE));
    const element = ref.current!;
    element.style.maxWidth = px(most);
    const r = element.getBoundingClientRect();
    setPlace({ ...placeLabel(box, { w: r.width, h: r.height }, roomWidth(), roomHeight()), most });
  }, [box.x, box.y, box.w, box.h, name, changed]);
  useEffect(() => {
    const element = ref.current!;
    const win = element.ownerDocument.defaultView!;
    const again = () => setChanged((n) => n + 1);
    let last = { w: -1, h: -1 };
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            const r = element.getBoundingClientRect();
            if (Math.abs(r.width - last.w) < 0.5 && Math.abs(r.height - last.h) < 0.5) return;
            last = { w: r.width, h: r.height };
            again();
          })
        : null;
    observer?.observe(element);
    win.addEventListener("resize", again);
    void element.ownerDocument.fonts?.ready.then(again);
    return () => {
      observer?.disconnect();
      win.removeEventListener("resize", again);
    };
  }, []);
  return (
    <div
      ref={ref}
      class="label"
      style={place ? { left: px(place.left), top: px(place.top), maxWidth: px(place.most) } : { left: "0px", top: "0px", visibility: "hidden" }}
    >
      <div class="name">{name}</div>
    </div>
  );
}

export function OutlineView({ outline }: { outline: Outline }) {
  if (!outline) return null;
  const { box } = outline;
  const kind = ["outline", outline.area ? "area" : "", outline.locked ? "locked" : ""].filter(Boolean).join(" ");
  return (
    <>
      <div class={kind} style={{ left: px(box.x - 2), top: px(box.y - 2), width: px(box.w + 4), height: px(box.h + 4) }} />
      {outline.name && <Label box={box} name={outline.name} />}
    </>
  );
}

// The right-click menu on a selection: the four kinds of comment, each opening the form with that
// kind chosen. It takes the keyboard at once: arrows move between kinds, the kind's letter or
// Enter chooses, Esc closes.
export const MENU_KINDS: { kind: CommentKind; label: string; icon: IconName; letter: string }[] = [
  { kind: "change", label: "Change", icon: "change", letter: "C" },
  { kind: "bug", label: "Bug", icon: "bug", letter: "B" },
  { kind: "question", label: "Question", icon: "question", letter: "Q" },
  { kind: "note", label: "Note", icon: "note", letter: "N" },
];
const MENU_W = 232;
const MENU_H = 196; // a first guess; the menu is measured once drawn (its fonts decide its height)

type MenuProps = { point: Point; name: string | null; onChoose: (kind: CommentKind) => void; onClose: () => void };

export function CommentMenu({ point, name, onChoose, onClose }: MenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>(".menu-item") ?? [])];
  // Focus as soon as it is drawn, so a key pressed straight after the right-click reaches it.
  useLayoutEffect(() => items()[0]?.focus({ preventScroll: true }), []);
  const [height, setHeight] = useState(MENU_H);
  useLayoutEffect(() => {
    const drawn = menu.current?.getBoundingClientRect().height;
    if (drawn && Math.abs(drawn - height) > 0.5) setHeight(drawn);
  });
  const left = Math.max(EDGE, Math.min(point.x, roomWidth() - MENU_W - EDGE));
  const top = Math.max(EDGE, Math.min(point.y, roomHeight() - height - EDGE));
  return (
    <div
      ref={menu}
      class="menu"
      role="menu"
      aria-label="Comment as"
      style={{ left: px(left), top: px(top) }}
      onKeyDown={(event) => {
        const all = items();
        const at = all.indexOf(event.target as HTMLButtonElement);
        const chosen = MENU_KINDS.find((k) => k.letter === event.key.toUpperCase() && !event.altKey && !event.ctrlKey && !event.metaKey);
        if (event.key === "Escape") onClose();
        else if (event.key === "ArrowDown") all[(at + 1) % all.length]?.focus();
        else if (event.key === "ArrowUp") all[(at - 1 + all.length) % all.length]?.focus();
        else if (chosen) onChoose(chosen.kind);
        else return;
        event.preventDefault();
      }}
    >
      <div class="menu-head">
        <span class="menu-title">Comment as</span>
        {name && <span class="menu-name">{name}</span>}
      </div>
      {MENU_KINDS.map(({ kind, label, icon, letter }) => (
        <button key={kind} type="button" role="menuitem" class="menu-item" data-kind={kind} onClick={() => onChoose(kind)}>
          <Icon name={icon} />
          <span class="menu-label">{label}</span>
          <Key>{letter}</Key>
        </button>
      ))}
    </div>
  );
}

export function WordsChip({ words, onComment }: { words: PickedWords; onComment: () => void }) {
  const { box } = words;
  const top = box.bottom + 8 + 36 < roomHeight() ? box.bottom + 8 : Math.max(EDGE, box.top - 44);
  return (
    <div class="chip" style={{ left: px(Math.max(EDGE, Math.min(box.left, roomWidth() - 220))), top: px(top) }}>
      <button type="button" class="button main" onClick={onComment}>
        Comment on these words
      </button>
    </div>
  );
}
