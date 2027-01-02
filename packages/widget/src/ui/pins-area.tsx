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
  picking: boolean;
  open: boolean;
  fresh: number;
  bottom: number;
  me?: string | null;
  onOpen: (open: boolean) => void;
  onCount: (count: number | null) => void;
  onSignIn: () => void;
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
  useEffect(() => {
    setChosen(null);
    setOnly(null);
  }, [data.page]);
  const pin = chosen ? (data.pins ?? []).find((p) => p.number === chosen) : undefined;

  const [opened, setOpened] = useState<Opened | null>(null);
  const [flash, setFlash] = useState<Element | null>(null);
  const started = useRef(false);
  const opening = openNumber(props.opening);
  useEffect(() => {
    if (!opening || started.current) return;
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
        setChanged((n) => n + 1);
        show({ ...replayed, number: comment.number, notice: null });
      },
      (error: Error) => show({ listed: [], why: null, number: opening, notice: `${opening} could not be opened. ${error.message}` }),
    );
  }, [opening, data.pins, data.signedOut]);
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

function pathOf(url: string): string {
  try {
    const read = new URL(url);
    return read.pathname + read.search;
  } catch {
    return "";
  }
}
