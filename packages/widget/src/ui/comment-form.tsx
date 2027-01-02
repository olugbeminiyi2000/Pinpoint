import { useEffect, useRef, useState } from "preact/hooks";
import type { CommentKind } from "@pinpointjs/shared";
import { COMMENTS_LEFT_SHOWN_FROM, COMMENT_TITLE_MAX, whenCommentsReturn } from "@pinpointjs/shared/limits";
import type { ScreenBox } from "../picture/take-pictures";
import type { NewExtra, PassTarget } from "../send/api-client";
import { fitting, putTag, taggedIn, typingTag } from "../send/tagging";
import { FormExtras, type Added } from "./form-extras";
import { roomHeight, roomWidth } from "./bar-room";
import { Icon } from "./icons";
import { MENU_KINDS, px } from "./pick-overlay";

const ASKS: Record<CommentKind, string> = {
  change: "What should change?",
  bug: "What goes wrong?",
  question: "What would you like to know?",
  note: "Your note",
};
const WIDTH = 372;
const HEIGHT = 420;
const GAP = 12;

export function formPlace(box: ScreenBox, screenW: number, screenH: number): { left: number; top: number } {
  const clampTop = (top: number) => Math.max(GAP, Math.min(top, screenH - HEIGHT - GAP));
  const clampLeft = (left: number) => Math.max(GAP, Math.min(left, screenW - WIDTH - GAP));
  if (box.x + box.w + GAP + WIDTH + GAP <= screenW) return { left: box.x + box.w + GAP, top: clampTop(box.y) };
  if (box.x - GAP - WIDTH >= GAP) return { left: box.x - GAP - WIDTH, top: clampTop(box.y) };
  if (box.y + box.h + GAP + HEIGHT <= screenH) return { left: clampLeft(box.x), top: box.y + box.h + GAP };
  return { left: clampLeft(box.x), top: clampTop(box.y - GAP - HEIGHT) };
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function leftTone(left: number): "ok" | "warn" | "danger" {
  return left <= 2 ? "danger" : left <= 5 ? "warn" : "ok";
}

export type FormResult = { kind: CommentKind; title: string | null; text: string; includeScreen: boolean; forPerson: string | null; tagged: string[]; extras: NewExtra[] };

type Props = {
  name: string;
  kind: CommentKind;
  box: ScreenBox;
  words: string | null;
  maxChars: number | null;
  commentsLeft: number | null;
  people: PassTarget[];
  extrasMost: number;
  onSend: (result: FormResult) => void;
  onCancel: () => void;
};

export function CommentForm({ name, kind: chosen, box, words, maxChars, commentsLeft, people, extrasMost, onSend, onCancel }: Props) {
  const [kind, setKind] = useState<CommentKind>(chosen);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [includeScreen, setIncludeScreen] = useState(true);
  const [tried, setTried] = useState(false);
  const [forPerson, setForPerson] = useState("");
  const [tags, setTags] = useState<PassTarget[]>([]);
  const [offer, setOffer] = useState<{ tag: { start: number }; caret: number; people: PassTarget[]; active: number } | null>(null);
  const [added, setAdded] = useState<Added[]>([]);
  const textBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => textBox.current?.focus({ preventScroll: true }), []);

  const length = text.trim().length;
  const over = maxChars !== null && length > maxChars;
  const noneLeft = commentsLeft === 0;
  const problem = noneLeft
    ? `No comments left for now: this project takes a set number from each person a day. You can comment again ${whenCommentsReturn(new Date())}.`
    : tried && length === 0
      ? "Write your comment first."
      : over
        ? `Too long: this project takes up to ${maxChars} characters.`
        : null;
  const left = commentsLeft !== null && commentsLeft > 0 && commentsLeft <= COMMENTS_LEFT_SHOWN_FROM ? `${commentsLeft} comment${commentsLeft === 1 ? "" : "s"} left today` : null;
  const send = () => {
    setTried(true);
    if (length === 0 || over || noneLeft) return;
    onSend({ kind, title: title.trim() || null, text, includeScreen, forPerson: forPerson || null, tagged: taggedIn(text, tags), extras: added.map((a) => a.extra) });
  };
  const look = (box: HTMLTextAreaElement) => {
    const tag = people.length ? typingTag(box.value, box.selectionStart) : null;
    const fits = tag ? fitting(people, tag.query) : [];
    setOffer(tag && fits.length ? { tag, caret: box.selectionStart, people: fits, active: 0 } : null);
  };
  const choose = (person: PassTarget) => {
    if (!offer) return;
    const put = putTag(text, offer.tag, offer.caret, person.name);
    setText(put.text);
    setTags((now) => (now.some((p) => p.id === person.id) ? now : [...now, person]));
    setOffer(null);
    requestAnimationFrame(() => {
      textBox.current?.focus();
      textBox.current?.setSelectionRange(put.caret, put.caret);
    });
  };
  const place = formPlace(box, roomWidth(), roomHeight());

  return (
    <form
      class="form"
      style={{ left: px(place.left), top: px(place.top) }}
      aria-label="New comment"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          send();
        }
      }}
    >
      <h2>New comment</h2>
      <p class="where">
        On {name}
        {words && <>, the words "{words.length > 60 ? words.slice(0, 59) + "…" : words}"</>}
      </p>
      <div class="kinds" role="group" aria-label="Kind">
        {MENU_KINDS.map(({ kind: value, label, icon }) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
            <Icon name={icon} size={14} />
            {label}
          </button>
        ))}
      </div>
      <input
        class="title"
        type="text"
        aria-label="Title (optional)"
        placeholder="Title (optional)"
        maxLength={COMMENT_TITLE_MAX}
        value={title}
        onInput={(event) => setTitle((event.currentTarget as HTMLInputElement).value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            textBox.current?.focus();
          }
        }}
      />
      <textarea
        ref={textBox}
        aria-label="Comment"
        placeholder={people.length ? `${ASKS[kind]} Type @ to tag someone.` : ASKS[kind]}
        value={text}
        aria-autocomplete={people.length ? "list" : undefined}
        aria-controls={offer ? "pp-tag-offer" : undefined}
        aria-activedescendant={offer ? `pp-tag-${offer.active}` : undefined}
        onInput={(event) => {
          setText((event.currentTarget as HTMLTextAreaElement).value);
          look(event.currentTarget as HTMLTextAreaElement);
        }}
        onClick={(event) => look(event.currentTarget as HTMLTextAreaElement)}
        onKeyUp={(event) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) look(event.currentTarget as HTMLTextAreaElement);
        }}
        onKeyDown={(event) => {
          if (!offer || event.ctrlKey || event.metaKey) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setOffer({ ...offer, active: (offer.active + step + offer.people.length) % offer.people.length });
          } else if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            choose(offer.people[offer.active]!);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setOffer(null);
          }
        }}
      />
      {offer && (
        <ul class="tag-offer" id="pp-tag-offer" role="listbox" aria-label="People to tag">
          {offer.people.map((person, n) => (
            <li
              key={person.id}
              id={`pp-tag-${n}`}
              role="option"
              aria-selected={n === offer.active}
              class={n === offer.active ? "tag-person active" : "tag-person"}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(person);
              }}
            >
              <span class="tag-initials" aria-hidden="true">
                {initialsOf(person.name)}
              </span>
              {person.name}
            </li>
          ))}
        </ul>
      )}
      {people.length > 0 && (
        <label class="for-line">
          <span>For</span>
          <select value={forPerson} onChange={(event) => setForPerson((event.currentTarget as HTMLSelectElement).value)}>
            <option value="">No one in particular</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {extrasMost > 0 && <FormExtras added={added} most={extrasMost} onChange={setAdded} />}
      {problem && <p class="problem-text">{problem}</p>}
      <label class="check">
        <input type="checkbox" checked={includeScreen} onChange={(event) => setIncludeScreen((event.currentTarget as HTMLInputElement).checked)} />
        Include the whole screen
      </label>
      <div class="row">
        <span class="count-line">
          <span class={over ? "count over" : "count"}>{maxChars === null ? `${length}` : `${length} / ${maxChars}`}</span>
          {left && commentsLeft !== null && <span class={`left-tag ${leftTone(commentsLeft)}`}>{left}</span>}
        </span>
        <span class="row">
          <button type="button" class="button quiet" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" class="button main" disabled={noneLeft}>
            Send
          </button>
        </span>
      </div>
    </form>
  );
}
