// The pins on the app's page and their panel (design.md 6.6, D-112, D-157).
// - A numbered pin at each comment's part of the page, coloured by where it stands (waiting, being
//   worked on, fixed, done), dashed when Pinpoint is not sure it is the right part. Pins move with
//   the page and fade while a new comment is being made, so they never get in the way of picking.
// - The panel: this page's comments, narrowed to all, mine, waiting or to check, done ones only on
//   request; those that could not be placed, with their close-up; each opens its thread, with what
//   the person may do (the same rule as the inbox), a reply box, and Open in Pinpoint.
import type { Permission, Pin, StepRecord } from "@pinpointjs/shared";
import { allowedActions, type ActionName } from "@pinpointjs/shared/rules";
import { COMMENT_TEXT_CEILING } from "@pinpointjs/shared/limits";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ACTION_WORDS, ASKS, FILTER_HINTS, FILTER_WORDS, isMessage, passes, pinNumber, STANDING_OF, statusWords, threadWords, timeAgo, type PinFilter } from "../pins/pin-words";
import { stepWords, type Replayed } from "../pins/open-comment";
import type { Place } from "../pins/use-places";
import type { ApiClient, PassTarget, PinComment } from "../send/api-client";
import { useHint } from "./hint";
import { Icon } from "./icons";

const EDGE = 14; // the least room between a dot's middle and the screen's edge
const NEAR = 22; // dots closer than this become one group

const firstLine = (text: string) => text.split(/\r?\n/).find((line) => line.trim() !== "")?.trim() ?? text;
export const pinTitle = (pin: Pick<Pin, "title" | "text">) => pin.title ?? firstLine(pin.text);

// Above the small button and the bar, as tall as what it shows and never past the screen's top:
// the list or the comment fits its amount, and scrolls inside when it is more (D-157).
export const panelPlace = (bottom: number) => ({ bottom: `${bottom + 16}px`, "--pp-room": `calc(100vh - ${bottom + 32}px)` });

// Where the dots go (D-179): a small dot at each comment's part, its middle on the part's top left
// corner, kept on the screen; dots that would touch become one group with a count, so a page with
// many comments stays readable. The open comment is never grouped. Parts out of sight get none.
export type Spot = { x: number; y: number; numbers: string[] };
export function pinSpots(pins: readonly Pin[], places: Map<string, Place>, win: Window, chosen: string | null = null): Spot[] {
  const spots: Spot[] = [];
  for (const pin of pins) {
    const place = places.get(pin.number);
    if (!place || typeof place === "string") continue;
    const r = place.element.getBoundingClientRect();
    if (r.bottom < 0 || r.top > win.innerHeight || r.right < 0 || r.left > win.innerWidth) continue;
    const x = Math.min(Math.max(r.left, EDGE), win.innerWidth - EDGE);
    const y = Math.min(Math.max(r.top, EDGE), win.innerHeight - EDGE);
    const near = pin.number === chosen ? undefined : spots.find((s) => !s.numbers.includes(chosen!) && Math.abs(s.x - x) < NEAR && Math.abs(s.y - y) < NEAR);
    if (near) near.numbers.push(pin.number);
    else spots.push({ x, y, numbers: [pin.number] });
  }
  return spots;
}

const URGENT = ["waiting", "in_progress", "fixed", "done"] as const;

function PinMark({ pin, at, sure, chosen, quiet, onOpen, onOver }: { pin: Pin; at: Spot; sure: boolean; chosen: boolean; quiet: boolean; onOpen: () => void; onOver: (over: boolean) => void }) {
  const hint = useHint({ text: pinTitle(pin), quiet: sure ? statusWords(pin.status) : `${statusWords(pin.status)}. Maybe not the right part`, describes: true });
  return (
    <>
      <button
        type="button"
        class={`pin pin-${STANDING_OF[pin.status]}${sure ? "" : " unsure"}${chosen ? " chosen" : ""}`}
        style={{ left: `${at.x}px`, top: `${at.y}px` }}
        aria-label={`Comment ${pin.number}: ${pinTitle(pin)}. ${statusWords(pin.status)}`}
        tabIndex={quiet ? -1 : 0}
        {...hint.props}
        onPointerEnter={(event) => {
          hint.props.onPointerEnter(event);
          onOver(true);
        }}
        onPointerLeave={() => {
          hint.props.onPointerLeave();
          onOver(false);
        }}
        onFocus={(event) => {
          hint.props.onFocus(event);
          onOver(true);
        }}
        onBlur={() => {
          hint.props.onBlur();
          onOver(false);
        }}
        onClick={onOpen}
      >
        <span class="pin-n">{pinNumber(pin.number)}</span>
      </button>
      {hint.card}
    </>
  );
}

// Comments whose dots would touch, as one round count; pressing it lists just them in the panel.
function PinGroup({ pins, at, quiet, onOpen }: { pins: Pin[]; at: Spot; quiet: boolean; onOpen: () => void }) {
  const hint = useHint({ text: `${pins.length} comments here`, quiet: "Press to list them" });
  const most = URGENT.find((u) => pins.some((p) => STANDING_OF[p.status] === u));
  return (
    <>
      <button type="button" class={`pin pin-group pin-${most}`} style={{ left: `${at.x}px`, top: `${at.y}px` }} aria-label={`${pins.length} comments here: ${pins.map((p) => p.number).join(", ")}`} tabIndex={quiet ? -1 : 0} {...hint.props} onClick={onOpen}>
        {pins.length}
      </button>
      {hint.card}
    </>
  );
}

export function PinsLayer(props: { pins: readonly Pin[]; places: Map<string, Place>; win: Window; frame: number; quiet: boolean; chosen: string | null; onOpen: (number: string) => void; onGroup: (numbers: string[]) => void }) {
  const { pins, places, win, quiet, chosen, onOpen } = props;
  const [over, setOver] = useState<string | null>(null);
  const spots = pinSpots(pins, places, win, chosen);
  const pinOf = new Map(pins.map((pin) => [pin.number, pin]));
  // The part of the dot pointed at, or of the open comment, outlined where it is now.
  const shown = places.get(over ?? chosen ?? "");
  const box = shown && typeof shown === "object" && !quiet ? shown.element.getBoundingClientRect() : null;
  return (
    <div class={quiet ? "pins quiet" : "pins"} data-frame={props.frame}>
      {box ? <div class="pin-part" aria-hidden="true" style={{ left: `${box.left - 4}px`, top: `${box.top - 4}px`, width: `${box.width + 8}px`, height: `${box.height + 8}px` }} /> : null}
      {spots.map((spot) => {
        const group = spot.numbers.map((n) => pinOf.get(n)!);
        const pin = group[0]!;
        const place = places.get(pin.number) as { sure: boolean };
        return group.length > 1 ? (
          <PinGroup key={spot.numbers.join()} pins={group} at={spot} quiet={quiet} onOpen={() => props.onGroup(spot.numbers)} />
        ) : (
          <PinMark key={pin.number} pin={pin} at={spot} sure={place.sure} chosen={chosen === pin.number} quiet={quiet} onOpen={() => onOpen(pin.number)} onOver={(on) => setOver((now) => (on ? pin.number : now === pin.number ? null : now))} />
        );
      })}
    </div>
  );
}

// A comment's close-up, through its short-lived address.
function CloseUp({ id, api, label }: { id: string; api: Pick<ApiClient, "pictureAddress">; label: string }) {
  const [url, setUrl] = useState<string | null | "failed">(null);
  useEffect(() => {
    let current = true;
    setUrl(null);
    api.pictureAddress(id).then(
      (got) => current && setUrl(got),
      () => current && setUrl("failed"),
    );
    return () => {
      current = false;
    };
  }, [id, api]);
  if (url === "failed") return <p class="pins-note">The close-up could not be opened.</p>;
  return <div class="close-up">{url ? <img src={url} alt={label} /> : <span class="spinner" aria-label="Opening the close-up" />}</div>;
}

const PLACE_WORDS = {
  hidden: "On this page, but hidden right now: in a closed menu, tab or dialog.",
  absent: "Not showing right now. It may be in something closed, such as a tooltip, menu or panel: open it and the pin comes back.",
  lost: "Its part of the page is no longer here, or has changed too much to find.",
} as const;

const placeWordsOf = (place: Place | undefined) => (place === "hidden" || place === "absent" ? place : "lost");

export type PanelProps = {
  notice?: string | null; // Open in app could not show its comment: why
  pins: Pin[] | null;
  more: boolean;
  failed: string | null;
  signedOut: boolean;
  places: Map<string, Place>;
  filter: PinFilter;
  withDone: boolean;
  shownOnPage: boolean;
  only?: string[] | null; // a group's comments, pressed on the page (D-179)
  onAll?: () => void;
  inboxAddress: string;
  bottom: number;
  api: Pick<ApiClient, "pictureAddress">;
  onFilter: (filter: PinFilter) => void;
  onWithDone: (withDone: boolean) => void;
  onShownOnPage: (shown: boolean) => void;
  onOpen: (number: string) => void;
  onRetry: () => void;
  onSignIn: () => void;
  onClose: () => void;
};

export function PinsPanel(props: PanelProps) {
  const { pins, places, filter, withDone } = props;
  const closeHint = useHint({ text: "Close" });
  const list = pins ?? [];
  const counted = (f: PinFilter) => list.filter((pin) => passes(pin, f, withDone)).length;
  const done = list.filter((pin) => STANDING_OF[pin.status] === "done").length;
  const only = props.only;
  const shown = only ? list.filter((pin) => only.includes(pin.number)) : list.filter((pin) => passes(pin, filter, withDone));
  const placed = shown.filter((pin) => typeof places.get(pin.number) === "object");
  const unplaced = shown.filter((pin) => typeof places.get(pin.number) !== "object");
  return (
    <section class="pins-panel" style={panelPlace(props.bottom)} aria-label="Comments on this page">
      <div class="pins-head">
        <h2>Comments on this page</h2>
        <button type="button" class="icon-button" aria-label="Close" {...closeHint.props} onClick={props.onClose}>
          <Icon name="close" />
        </button>
        {closeHint.card}
      </div>
      {props.notice ? <p class="pins-note pins-notice">{props.notice}</p> : null}
      {props.signedOut ? (
        <div class="pins-empty">
          <p>Sign in to see this page's comments and work on them here.</p>
          <button type="button" class="button main" onClick={props.onSignIn}>
            Sign in
          </button>
        </div>
      ) : pins === null && props.failed ? (
        <div class="pins-empty">
          <p class="problem-text">{props.failed}</p>
          <button type="button" class="button quiet" onClick={props.onRetry}>
            Try again
          </button>
        </div>
      ) : pins === null ? (
        <div class="pins-empty" aria-busy="true">
          <span class="spinner" />
          <p>Reading this page's comments…</p>
        </div>
      ) : (
        <>
          <div class="kinds pins-filters" role="group" aria-label="Show">
            {(Object.keys(FILTER_WORDS) as PinFilter[]).map((f) => (
              <FilterButton key={f} filter={f} count={counted(f)} chosen={filter === f} onChoose={() => props.onFilter(f)} />
            ))}
          </div>
          <div class="pins-switches">
            <label class="check">
              <input type="checkbox" role="switch" checked={withDone} onChange={(event) => props.onWithDone((event.target as HTMLInputElement).checked)} />
              Show done ones{done ? ` (${done})` : ""}
            </label>
            <label class="check">
              <input type="checkbox" role="switch" checked={props.shownOnPage} onChange={(event) => props.onShownOnPage((event.target as HTMLInputElement).checked)} />
              Pins on the page
            </label>
          </div>
          <div class="pins-body">
            {only ? (
              <p class="pins-note pins-notice">
                {only.length} comments at one spot on the page.{" "}
                <button type="button" class="link" onClick={props.onAll}>
                  Show all
                </button>
              </p>
            ) : null}
            {shown.length === 0 ? (
              <p class="pins-note">
                {list.length === 0
                  ? "No comments on this page yet. Press the Pinpoint button, then click any part of the page to leave one."
                  : filter === "mine"
                    ? "None of this page's comments are yours: made by you, being worked on by you, or passed on to you."
                    : `None of this page's comments are ${FILTER_HINTS[filter].toLowerCase()}${withDone || !done ? "" : ", apart from done ones"}.`}
              </p>
            ) : null}
            {placed.length > 0 ? (
              <ul class="pins-list">
                {placed.map((pin) => (
                  <PinLine key={pin.number} pin={pin} sure={(places.get(pin.number) as { sure: boolean }).sure} onOpen={() => props.onOpen(pin.number)} />
                ))}
              </ul>
            ) : null}
            {unplaced.length > 0 ? (
              <>
                <h3 class="pins-sub">Could not place</h3>
                <ul class="pins-list">
                  {unplaced.map((pin) => (
                    <li key={pin.number} class="pins-lost">
                      <PinLine pin={pin} sure={false} bare onOpen={() => props.onOpen(pin.number)} />
                      <p class="pins-note">{PLACE_WORDS[placeWordsOf(places.get(pin.number))]}</p>
                      {pin.close_up ? <CloseUp id={pin.close_up} api={props.api} label={`What ${pin.number} was made on`} /> : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {props.more ? <p class="pins-note">Showing the newest {list.length}. The inbox has every comment on this page.</p> : null}
          </div>
          <a class="pins-inbox" href={props.inboxAddress} target="_blank" rel="noopener">
            <Icon name="open" size={14} />
            Open the comments in Pinpoint
          </a>
        </>
      )}
    </section>
  );
}

function FilterButton({ filter, count, chosen, onChoose }: { filter: PinFilter; count: number; chosen: boolean; onChoose: () => void }) {
  const hint = useHint({ text: FILTER_HINTS[filter], describes: true });
  return (
    <>
      <button type="button" aria-pressed={chosen} {...hint.props} onClick={onChoose}>
        {FILTER_WORDS[filter]} <span class="pins-count">{count}</span>
      </button>
      {hint.card}
    </>
  );
}

function PinLine({ pin, sure, bare = false, onOpen }: { pin: Pin; sure: boolean; bare?: boolean; onOpen: () => void }) {
  const line = (
    <button type="button" class="pins-line" onClick={onOpen}>
      <span class={`pin-dot pin-${STANDING_OF[pin.status]}${sure ? "" : " unsure"}`} aria-hidden="true">
        {pinNumber(pin.number)}
      </span>
      <span class="pins-words">
        <span class="pins-title">{pinTitle(pin)}</span>
        <span class="pins-meta">
          {pin.number} · {statusWords(pin.status)}
          {pin.claimed_by && STANDING_OF[pin.status] === "in_progress" ? ` by ${pin.claimed_by.name}` : ""}
          {pin.claimed_by && pin.status === "reopened" ? `, for ${pin.claimed_by.name}` : ""}
        </span>
      </span>
    </button>
  );
  return bare ? line : <li>{line}</li>;
}

// One comment, opened from its pin or the list.
export type ThreadProps = {
  pin: Pin;
  place: Place | undefined;
  held: readonly Permission[];
  buildCommit: string | null;
  inboxAddress: string;
  bottom: number;
  me?: string | null; // the signed-in person's name: their round mark reads Me
  api: Pick<ApiClient, "comment" | "act" | "reply" | "passTargets" | "pictureAddress">;
  fresh: number;
  opened?: Replayed | null; // opened from Open in app: the steps left for the person
  onBack: () => void;
  onChanged: () => void;
};

const LEFT_WHY = {
  wrote: "Pinpoint does not repeat a step that changes data. To reach the part it was made on, do these yourself:",
  lost: "Pinpoint could not repeat every step. To reach the part it was made on, do these yourself:",
} as const;

function LeftSteps({ opened }: { opened: Replayed }) {
  if (!opened.why || opened.listed.length === 0) return null;
  return (
    <div class="pins-note">
      <p>{LEFT_WHY[opened.why]}</p>
      <ol class="pins-steps">
        {opened.listed.map((step: StepRecord, n) => (
          <li key={`${step.at}-${n}`}>{stepWords(step)}</li>
        ))}
      </ol>
    </div>
  );
}

// Open in app (13.3, D-158): the comment's part flashes twice where it is now, following it while
// the page scrolls to it.
export const FLASH_MS = 1600;
export function Flash({ element, win, onDone }: { element: Element; win: Window; onDone: () => void }) {
  const [box, setBox] = useState(() => element.getBoundingClientRect());
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      setBox(element.getBoundingClientRect());
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    const done = setTimeout(onDone, FLASH_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, [element, win]);
  return <div class="flash" aria-hidden="true" style={{ left: `${box.left - 5}px`, top: `${box.top - 5}px`, width: `${box.width + 10}px`, height: `${box.height + 10}px` }} />;
}

type Asking = { action: ActionName } | null;

export const THREAD_FRESH_MS = 10_000;

export function PinThread(props: ThreadProps) {
  const { pin, place, held, api } = props;
  const [comment, setComment] = useState<PinComment | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const backHint = useHint({ text: "All comments on this page" });
  const heading = useRef<HTMLHeadingElement>(null);

  // The open thread is read again every 10 seconds while the page is looked at, and on coming back
  // to it (D-181), so a reply from someone else shows without a reload. A later read that fails
  // keeps what is shown; a change reads it anew, dropping any read still on its way.
  useEffect(() => {
    let current = true;
    const read = () =>
      api.comment(pin.number).then(
        (got) => {
          if (!current) return;
          setComment(got);
          setFailed(null);
        },
        (error: Error) => current && setFailed(error.message),
      );
    read();
    const again = () => document.visibilityState === "visible" && read();
    const timer = setInterval(again, THREAD_FRESH_MS);
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [pin.number, props.fresh, api]);
  useEffect(() => {
    setAsking(null);
    setRefused(null);
    heading.current?.focus();
  }, [pin.number]);

  const shown = comment ?? { ...pin, thread: [] };
  const actions = allowedActions({ status: shown.status, kind: shown.kind, madeByMe: pin.mine.made, claimedByMe: pin.mine.claimed, passedToMe: pin.mine.passed }, held);
  const changed = (got: PinComment) => {
    setComment(got);
    setAsking(null);
    setRefused(null);
    props.onChanged();
  };
  const run = (action: ActionName, words: Parameters<ApiClient["act"]>[2] = {}) => {
    setBusy(true);
    setRefused(null);
    api
      .act(pin.number, action, words)
      .then(changed, (error: Error) => setRefused(error.message))
      .finally(() => setBusy(false));
  };
  const older = props.buildCommit && shown.commit && shown.commit !== props.buildCommit ? shown.commit.slice(0, 7) : null;
  const sure = place && typeof place === "object" ? place.sure : null;

  return (
    <section class="pins-panel" style={panelPlace(props.bottom)} aria-label={`Comment ${pin.number}`}>
      <div class="pins-head">
        <button type="button" class="icon-button" aria-label="All comments on this page" {...backHint.props} onClick={props.onBack}>
          <Icon name="back" />
        </button>
        {backHint.card}
        <span class="mono pins-number">{pin.number}</span>
        <span class={`pins-status pin-${STANDING_OF[shown.status]}`}>{statusWords(shown.status)}</span>
      </div>
      <div class="pins-body">
        <h2 class="pins-heading" tabIndex={-1} ref={heading}>
          {pinTitle(shown)}
        </h2>
        {shown.title ? <p class="pins-text">{shown.text}</p> : shown.text !== firstLine(shown.text) ? <p class="pins-text">{shown.text}</p> : null}
        <dl class="pins-facts">
          <dt>Made by</dt>
          <dd>
            <Named name={shown.author.name} me={props.me} />
            <span class="pins-meta">{timeAgo(shown.created_at)}</span>
          </dd>
          {shown.claimed_by && (STANDING_OF[shown.status] === "in_progress" || shown.status === "reopened") ? (
            <>
              <dt>{shown.status === "reopened" ? "Reopened for" : "Being worked on by"}</dt>
              <dd>
                <Named name={shown.claimed_by.name} me={props.me} />
              </dd>
            </>
          ) : null}
          {shown.passed_to ? (
            <>
              <dt>Passed on to</dt>
              <dd>
                <Named name={shown.passed_to.name} me={props.me} />
              </dd>
            </>
          ) : null}
        </dl>
        {props.opened ? <LeftSteps opened={props.opened} /> : null}
        {older ? <p class="pins-note">Made on an older version ({older}): the page may have changed since.</p> : null}
        {sure === false ? <p class="pins-note">Pinpoint is not sure this is the part it was made on. Compare it with the close-up.</p> : null}
        {place === "hidden" || place === "absent" || place === "lost" ? <p class="pins-note">{PLACE_WORDS[place]}</p> : null}
        {pin.close_up && sure !== true ? <CloseUp id={pin.close_up} api={api} label={`What ${pin.number} was made on`} /> : null}
        {failed && !comment ? <p class="problem-text">{failed}</p> : null}
        {comment ? <Conversation thread={comment.thread} author={comment.author.name} me={props.me} /> : !failed ? (
          <span class="spinner" aria-label="Reading the comment" />
        ) : null}
        {asking ? (
          <ActionBox
            key={asking.action}
            action={asking.action}
            api={api}
            busy={busy}
            refused={refused}
            onCancel={() => {
              setAsking(null);
              setRefused(null);
            }}
            onSend={(words) => run(asking.action, words)}
          />
        ) : null}
        {held.includes("reply") ? <ReplyBox key={pin.number} number={pin.number} api={api} onSent={changed} /> : null}
      </div>
      {(actions.length > 0 || refused) && !asking ? (
        // Kept in view under the scrolling thread, so what the person may do is never scrolled away (D-179).
        <div class="pins-foot">
          {refused ? (
            <p class="problem-text" role="alert">
              {refused}
            </p>
          ) : null}
          <div class="pins-actions" role="group" aria-label="What you can do">
            {actions.map((action) => (
              <button
                key={action}
                type="button"
                class={action === "wont_do" ? "button quiet danger" : actions[0] === action ? "button main" : "button quiet"}
                disabled={busy}
                onClick={() => (ASKS[action] ? setAsking({ action }) : run(action))}
              >
                {ACTION_WORDS[action]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <a class="pins-inbox" href={props.inboxAddress} target="_blank" rel="noopener">
        <Icon name="open" size={14} />
        Open in Pinpoint
      </a>
    </section>
  );
}

// The round mark: Me for the signed-in person, initials for everyone else (D-176).
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
function Face({ name, me }: { name: string; me?: string | null }) {
  return name === me ? <span class="face face-me">Me</span> : <span class="face">{initials(name)}</span>;
}
function Named({ name, me }: { name: string; me?: string | null }) {
  return (
    <span class="pins-who">
      <Face name={name} me={me} />
      {name}
    </span>
  );
}

const siteOf = (address: string) => {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return address;
  }
};

// The conversation, oldest first (D-178, D-179): what someone wrote as a card under their round
// mark, name and what they did; everything else one quiet line. An added link's line names its site.
function Conversation({ thread, author, me }: { thread: PinComment["thread"]; author: string; me?: string | null }) {
  const count = thread.filter(isMessage).length;
  return (
    <section class="pins-talk" aria-label="Conversation">
      <h3 class="pins-sub">
        Conversation <span class="pins-count">{count === 1 ? "1 message" : `${count} messages`}</span>
      </h3>
      <ol class="pins-thread">
        {thread.filter((e) => !(e.type === "cleared" && e.by?.name === author)).map((e, n) => {
          const words = threadWords(e);
          const when = <span class="pins-meta">{timeAgo(e.at)}</span>;
          if (!isMessage(e))
            return (
              <li key={`${e.at}-${n}`} class="act">
                <span>
                  {words}
                  {e.type === "extra_added" && e.text ? (
                    <>
                      {": "}
                      <a href={e.text} target="_blank" rel="noopener noreferrer nofollow">
                        {siteOf(e.text)}
                      </a>
                    </>
                  ) : null}
                </span>
                {when}
              </li>
            );
          const who = e.by?.name ?? "Pinpoint";
          const doing = e.type === "reply" ? "" : words.startsWith(`${who} `) ? words.slice(who.length + 1) : words;
          return (
            <li key={`${e.at}-${n}`} class={who === me ? "msg mine" : "msg"}>
              <Face name={who} me={me} />
              <div class="msg-body">
                <span class="msg-head">
                  <b>{who}</b>
                  {doing ? <span class="pins-meta">{doing}</span> : null}
                  {when}
                </span>
                <p class="pins-said">{e.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const COMMIT = /^[0-9a-f]{40}$/i;

// The words an action needs, asked in the panel: a reason, an answer, a commit and a note, or who
// to pass it to and a note. Checked before sending; the server's refusal is said here.
export function ActionBox({ action, api, busy, refused, onCancel, onSend }: { action: ActionName; api: Pick<ApiClient, "passTargets">; busy: boolean; refused: string | null; onCancel: () => void; onSend: (words: Parameters<ApiClient["act"]>[2]) => void }) {
  const [text, setText] = useState("");
  const [commit, setCommit] = useState("");
  const [to, setTo] = useState("");
  const [targets, setTargets] = useState<PassTarget[] | null | "failed">(action === "pass" ? null : []);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (action !== "pass") return;
    api.passTargets().then(setTargets, () => setTargets("failed"));
  }, [action, api]);
  const ask = ASKS[action]!;
  const form = useRef<HTMLFormElement>(null);
  // Opened under the thread: brought into view, its first box ready for typing.
  useEffect(() => {
    form.current?.scrollIntoView?.({ block: "nearest" });
    form.current?.querySelector<HTMLElement>("select, input, textarea")?.focus();
  }, []);
  const wrongText = text.trim() ? null : action === "fix" ? "Say in a few words what was changed." : "Write something first.";
  const wrongCommit = action !== "fix" ? null : COMMIT.test(commit.trim()) ? null : "The whole commit: 40 letters and digits, as git log shows it.";
  const wrongTo = action !== "pass" ? null : to ? null : "Choose who to pass it to.";
  const send = (event: Event) => {
    event.preventDefault();
    setTried(true);
    if (wrongText || wrongCommit || wrongTo) return;
    onSend(action === "fix" ? { commit: commit.trim(), note: text.trim() } : action === "pass" ? { to, note: text.trim() } : { text: text.trim() });
  };
  return (
    <form class="pins-box" ref={form} onSubmit={send} noValidate>
      <h3>{ACTION_WORDS[action]}</h3>
      {action === "pass" ? (
        targets === null ? (
          <span class="spinner" aria-label="Reading who it can go to" />
        ) : targets === "failed" ? (
          <p class="problem-text">Who it can go to could not be read. Try again in a moment.</p>
        ) : targets.length === 0 ? (
          <p class="pins-note">Nobody else can see this project yet. Once someone joins it, you can pass comments on to them.</p>
        ) : (
          <label class="field">
            <span>Pass it to</span>
            <select value={to} onChange={(event) => setTo((event.target as HTMLSelectElement).value)}>
              <option value="">Choose someone</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {tried && wrongTo ? <span class="problem-text">{wrongTo}</span> : null}
          </label>
        )
      ) : null}
      {action === "fix" ? (
        <label class="field">
          <span>The commit that fixed it</span>
          <input class="mono" value={commit} spellcheck={false} autocomplete="off" onInput={(event) => setCommit((event.target as HTMLInputElement).value)} />
          {tried && wrongCommit ? <span class="problem-text">{wrongCommit}</span> : null}
        </label>
      ) : null}
      <label class="field">
        <span>{ask.label}</span>
        <textarea value={text} rows={3} onInput={(event) => setText((event.target as HTMLTextAreaElement).value)} />
        {tried && wrongText ? <span class="problem-text">{wrongText}</span> : null}
      </label>
      {refused ? (
        <p class="problem-text" role="alert">
          {refused}
        </p>
      ) : null}
      <div class="row">
        <button type="button" class="button quiet" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" class={action === "wont_do" ? "button main danger" : "button main"} disabled={busy || (action === "pass" && !Array.isArray(targets)) || (Array.isArray(targets) && action === "pass" && targets.length === 0)}>
          {busy ? "Sending…" : ask.send}
        </button>
      </div>
    </form>
  );
}

// The reply box (D-174, D-179): one card holding the writing and, under it, the keys and Reply. It
// grows with the words up to REPLY_TALLEST, then scrolls; near the most a reply may hold it says how
// much is left, and past it says so and will not send.
export const REPLY_TALLEST = 160;
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
function ReplyBox({ number, api, onSent }: { number: string; api: Pick<ApiClient, "reply">; onSent: (comment: PinComment) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const over = text.length - COMMENT_TEXT_CEILING;
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, REPLY_TALLEST)}px`;
  }, [text]);
  const send = () => {
    if (!text.trim() || busy || over > 0) return;
    setBusy(true);
    setRefused(null);
    api
      .reply(number, text.trim())
      .then(
        (got) => {
          setText("");
          onSent(got);
        },
        (error: Error) => setRefused(error.message),
      )
      .finally(() => setBusy(false));
  };
  return (
    <form
      class="pins-reply"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {refused ? <p class="problem-text">{refused}</p> : null}
      <div class={over > 0 ? "reply-card wrong" : "reply-card"}>
        <textarea
          ref={box}
          value={text}
          rows={2}
          aria-label="Reply"
          aria-invalid={over > 0 || undefined}
          placeholder="Write a reply"
          onInput={(event) => setText((event.target as HTMLTextAreaElement).value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div class="reply-foot">
          {over > -COMMENT_TEXT_CEILING / 10 ? (
            <span class={over > 0 ? "problem-text" : "pins-meta"} role={over > 0 ? "alert" : undefined}>
              {over > 0 ? `${over.toLocaleString("en")} too many characters` : `${(-over).toLocaleString("en")} characters left`}
            </span>
          ) : (
            <span class="pins-meta">
              <kbd class="key">{isMac ? "⌘" : "Ctrl"}</kbd> <kbd class="key">Enter</kbd> to send
            </span>
          )}
          <button type="submit" class="button main" disabled={busy || !text.trim() || over > 0}>
            <Icon name="send" size={14} />
            {busy ? "Sending…" : "Reply"}
          </button>
        </div>
      </div>
    </form>
  );
}
