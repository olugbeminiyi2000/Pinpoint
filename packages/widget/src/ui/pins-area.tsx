// The pins and their panel, as the widget shows them (6.6, D-157): read, placed, narrowed and
// opened here. The choices (the filter, done ones, pins on the page) are kept in this browser for
// the project, so they stay as the person left them.
import type { EnvironmentName } from "@pinpointjs/shared";
import { useEffect, useRef, useState } from "preact/hooks";
import { findPart, forgetOpen, openNumber, planReplay, replay, type Replayed } from "../pins/open-comment";
import { passes, type PinFilter } from "../pins/pin-words";
import { usePins } from "../pins/use-pins";
import { usePlaces } from "../pins/use-places";
import type { ApiClient } from "../send/api-client";
import { Flash, PinsLayer, PinsPanel, PinThread } from "./pins";

type Choices = { filter: PinFilter; withDone: boolean; onPage: boolean };
const DEFAULT_CHOICES: Choices = { filter: "all", withDone: false, onPage: true };
const choicesKey = (project: string) => `pp:${project}:pins`;

export function readChoices(win: Pick<Window, "localStorage">, project: string): Choices {
  try {
    const kept = JSON.parse(win.localStorage.getItem(choicesKey(project)) ?? "null") as Partial<Choices> | null;
    if (!kept || typeof kept !== "object") return DEFAULT_CHOICES;
    const filter = (["all", "mine", "waiting", "check"] as const).find((f) => f === kept.filter) ?? "all";
    return { filter, withDone: kept.withDone === true, onPage: kept.onPage !== false };
  } catch {
    return DEFAULT_CHOICES;
  }
}

function saveChoices(win: Pick<Window, "localStorage">, project: string, choices: Choices) {
  try {
    win.localStorage.setItem(choicesKey(project), JSON.stringify(choices));
  } catch {
    // Storage switched off: kept until the page is left.
  }
}

export type PinsAreaProps = {
  api: ApiClient;
  win: Window;
  ours: (node: EventTarget | null) => boolean;
  project: string;
  server: string;
  environment: EnvironmentName;
  buildCommit: string | null;
  picking: boolean; // a new comment is being made: the pins fade and let clicks through
  open: boolean; // the panel
  fresh: number; // changes when the person sent a comment: read again
  bottom: number; // the room the bar takes
  me?: string | null; // the signed-in person's name, for their Me mark
  onOpen: (open: boolean) => void;
  onCount: (count: number | null) => void; // the pins the filter shows, for the bar; null: none to show
  onSignIn: () => void;
  // Open in app (13.3, D-158): the comment the page was opened for, from the loader; null otherwise.
  opening?: string | null;
};

type Opened = Replayed & { number: string; notice: string | null };

export function PinsArea(props: PinsAreaProps) {
  const { api, win, ours, project, environment, open } = props;
  const [choices, setChoices] = useState(() => readChoices(win, project));
  const [chosen, setChosen] = useState<string | null>(null);
  const [only, setOnly] = useState<string[] | null>(null);
  const [changed, setChanged] = useState(0);
  const data = usePins(api, win, environment, true, props.fresh + changed);
  const { places, frame } = usePlaces(data.pins, win, ours);

  const choose = (next: Partial<Choices>) => {
    const all = { ...choices, ...next };
    setChoices(all);
    saveChoices(win, project, all);
  };
  const shown = (data.pins ?? []).filter((pin) => passes(pin, choices.filter, choices.withDone));
  const count = data.pins === null || data.signedOut ? null : shown.length;
  useEffect(() => props.onCount(count), [count]);
  // Another page: nothing chosen there yet.
  useEffect(() => {
    setChosen(null);
    setOnly(null);
  }, [data.page]);
  const pin = chosen ? (data.pins ?? []).find((p) => p.number === chosen) : undefined;

  // Open in app: once the pins are read (so the person is signed in), the comment is read, its steps
  // repeated, its part flashed and its thread opened. Done once; the address then forgets it.
  const [opened, setOpened] = useState<Opened | null>(null);
  const [flash, setFlash] = useState<Element | null>(null);
  const started = useRef(false);
  const opening = openNumber(props.opening);
  useEffect(() => {
    if (!opening || started.current) return;
    // Signed out: the panel says to sign in, and the comment opens once that is done.
    if (data.signedOut) return props.onOpen(true);
    if (data.pins === null) return;
    started.current = true;
    const show = (open: Opened) => {
      setOpened(open);
      setChosen(open.number);
      props.onOpen(true);
      forgetOpen(win);
    };
    api.comment(opening).then(
      async (comment) => {
        const replayed = await replay(planReplay(comment.steps, pathOf(comment.page.url)), win, ours);
        const found = await findPart(comment.anchor, win, ours);
        if (found) {
          const still = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          found.element.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
          setFlash(found.element);
        }
        // What the steps opened is found again, and the thread then shows the pin's latest state.
        setChanged((n) => n + 1);
        show({ ...replayed, number: comment.number, notice: null });
      },
      (error: Error) => show({ listed: [], why: null, number: opening, notice: `${opening} could not be opened. ${error.message}` }),
    );
  }, [opening, data.pins, data.signedOut]);
  // Opened, but not among this page's comments in this place (made in another place, or one of many).
  const notice = opened && chosen === opened.number && !pin && data.pins !== null ? (opened.notice ?? `${opened.number} is not among this page's comments here. Open it in Pinpoint to see it.`) : null;
  const inbox = (number?: string) =>
    `${props.server}/inbox/projects/${encodeURIComponent(project)}/comments?${new URLSearchParams({ env: environment, ...(number ? { c: number } : {}) })}`;

  const openPin = (number: string) => {
    setChosen(number);
    props.onOpen(true);
    const place = places.get(number);
    if (place && typeof place === "object") {
      const r = place.element.getBoundingClientRect();
      if (r.bottom < 0 || r.top > win.innerHeight) place.element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  };

  return (
    <>
      {flash ? <Flash element={flash} win={win} onDone={() => setFlash(null)} /> : null}
      {choices.onPage ? <PinsLayer pins={shown} places={places} win={win} frame={frame} quiet={props.picking} chosen={open ? chosen : null}
          onOpen={openPin}
          onGroup={(numbers) => {
            setOnly(numbers);
            setChosen(null);
            props.onOpen(true);
          }}
        /> : null}
      {open && !props.picking ? (
        pin ? (
          <PinThread
            pin={pin}
            place={places.get(pin.number)}
            held={data.held}
            buildCommit={props.buildCommit}
            inboxAddress={inbox(pin.number)}
            bottom={props.bottom}
            me={props.me}
            api={api}
            fresh={props.fresh + changed}
            opened={opened && opened.number === pin.number ? opened : null}
            onBack={() => setChosen(null)}
            onChanged={() => setChanged((n) => n + 1)}
          />
        ) : (
          <PinsPanel
            notice={notice}
            pins={data.pins}
            more={data.more}
            failed={data.failed}
            signedOut={data.signedOut}
            places={places}
            filter={choices.filter}
            withDone={choices.withDone}
            shownOnPage={choices.onPage}
            only={only}
            onAll={() => setOnly(null)}
            inboxAddress={inbox()}
            bottom={props.bottom}
            api={api}
            onFilter={(filter) => {
              setOnly(null);
              choose({ filter });
            }}
            onWithDone={(withDone) => choose({ withDone })}
            onShownOnPage={(onPage) => choose({ onPage })}
            onOpen={openPin}
            onRetry={data.reload}
            onSignIn={props.onSignIn}
            onClose={() => {
              setOnly(null);
              props.onOpen(false);
            }}
          />
        )
      ) : null}
    </>
  );
}

// The path and query of a saved address; an address that cannot be read is no page at all.
function pathOf(url: string): string {
  try {
    const read = new URL(url);
    return read.pathname + read.search;
  } catch {
    return "";
  }
}
