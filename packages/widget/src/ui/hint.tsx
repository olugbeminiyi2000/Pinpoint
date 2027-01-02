import type { ComponentChildren, JSX } from "preact";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";

export const HINT_DELAY_MS = 300;
const EDGE = 8;
const GAP = 8;

export type Hint = {
  text: ComponentChildren;
  quiet?: string;
  keys?: string;
  describes?: boolean;
};

type Handlers = {
  onPointerEnter: (event: PointerEvent) => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
  onFocus: (event: FocusEvent) => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
  "aria-describedby": string | undefined;
};

export function useHint(hint: Hint): { props: Handlers; card: JSX.Element | null } {
  const [at, setAt] = useState<DOMRect | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const hide = () => {
    clearTimeout(timer.current);
    setAt(null);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const props: Handlers = {
    onPointerEnter: (event) => {
      if (event.pointerType !== "mouse") return;
      const control = event.currentTarget as HTMLElement;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setAt(control.getBoundingClientRect()), HINT_DELAY_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
    onFocus: (event) => {
      const control = event.currentTarget as HTMLElement;
      if (focusFromKeys(control)) setAt(control.getBoundingClientRect());
    },
    onBlur: hide,
    onKeyDown: (event) => {
      if (event.key === "Escape") hide();
    },
    "aria-describedby": at && hint.describes ? id : undefined,
  };
  return { props, card: at ? <HintCard id={id} at={at} hint={hint} /> : null };
}

function focusFromKeys(control: HTMLElement): boolean {
  try {
    return control.matches(":focus-visible");
  } catch {
    return false;
  }
}

function HintCard({ id, at, hint }: { id: string; at: DOMRect; hint: Hint }) {
  const card = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const element = card.current!;
    const win = element.ownerDocument.defaultView!;
    setPlace(hintPlace(at, element.offsetWidth, element.offsetHeight, win.document.documentElement.clientWidth || win.innerWidth, win.innerHeight));
  }, [at]);
  return (
    <span
      ref={card}
      id={id}
      class={place ? "hint shown" : "hint"}
      role="tooltip"
      aria-hidden={hint.describes ? undefined : "true"}
      style={place ? { left: `${place.left}px`, top: `${place.top}px` } : { left: "0px", top: "0px" }}
    >
      {hint.text}
      {hint.quiet && <span class="hint-quiet">{hint.quiet}</span>}
      {hint.keys && <kbd class="key">{hint.keys}</kbd>}
    </span>
  );
}

export function hintPlace(at: { left: number; top: number; width: number; bottom: number }, width: number, height: number, screenWidth: number, screenHeight: number) {
  const centred = at.left + at.width / 2 - width / 2;
  const left = Math.max(EDGE, Math.min(centred, screenWidth - width - EDGE));
  const above = at.top - GAP - height;
  const top = above >= EDGE ? above : Math.min(at.bottom + GAP, screenHeight - height - EDGE);
  return { left: Math.round(left), top: Math.round(top) };
}
