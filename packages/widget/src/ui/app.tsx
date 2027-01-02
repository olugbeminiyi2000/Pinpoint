import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { CommentKind, ProjectSettings } from "@pinpointjs/shared";
import type { PinpointHub } from "@pinpointjs/loader";
import { anchorWhenReady } from "../pick/anchor";
import { giveRoom } from "../pick/give-room";
import { makePicker, type Outline, type Point } from "../pick/picker";
import type { PickedWords } from "../pick/words";
import { takePictures, type Picture } from "../picture/take-pictures";
import { SendError, type ApiClient, type PassTarget } from "../send/api-client";
import { newComment, type Picked } from "../send/new-comment";
import type { Outbox, Sending } from "../send/outbox";
import { forgetSignIn, openSignInWindow, readSignIn, saveSignIn, signInFrom, type SignIn } from "../send/sign-in";
import { setBarHeight } from "./bar-room";
import { CommentForm, type FormResult } from "./comment-form";
import { CommentMenu, OutlineView, WordsChip } from "./pick-overlay";
import { Notice } from "./notice";
import { PinsArea } from "./pins-area";
import { HelpPanel, readShowTips, saveShowTips } from "./tips";
import { readShrunk, saveShrunk } from "./bar-shrunk";
import { applyColours, applyTheme, readColours, readTheme, saveColours, saveTheme, type ThemeChoice } from "./theme";
import { Toolbar, type Status } from "./toolbar";

type Props = {
  hub: PinpointHub;
  win: Window;
  api: ApiClient;
  outbox: Outbox;
  ours: (node: EventTarget | null) => boolean;
  onTurnOff: () => void;
  box?: HTMLElement;
};

type Open = { picked: Picked; kind: CommentKind; pictures: Promise<{ closeUp: Picture | null; screen: Picture | null }>; clientId: string };

const notInPictures = (node: Node) => node.nodeType === 1 && (node as Element).hasAttribute("data-pinpoint-ui");

export function statusOf(sending: Sending): Status {
  if (sending.state === "refused") return { text: `Not sent. ${sending.problem}`, tone: "problem" };
  if (sending.state === "sent" && sending.screenLeftOut)
    return { text: `Sent as ${sending.number}, without the whole-screen picture: this project has used all its space`, tone: "problem" };
  if (sending.state === "sent") {
    const without = [
      sending.missingPictures ? (sending.missingPictures === 1 ? "a picture" : "its pictures") : null,
      sending.missingExtras ? (sending.missingExtras === 1 ? "a link or image you added" : `${sending.missingExtras} links or images you added`) : null,
    ].filter((w) => w !== null);
    return without.length ? { text: `Sent as ${sending.number}, without ${without.join(" and ")}`, tone: "problem" } : { text: `Sent as ${sending.number}`, tone: "ok" };
  }
  return sending.problem ? { text: `Not sent yet, trying again. ${sending.problem}`, tone: "problem" } : { text: "Sending…", tone: "plain" };
}

export function App({ hub, win, api, outbox, ours, onTurnOff, box }: Props) {
  const [picking, setPicking] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [outline, setOutline] = useState<Outline>(null);
  const [menu, setMenu] = useState<Point | null>(null);
  const [words, setWords] = useState<PickedWords | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const canPick = !!(hub.build || hub.standalone);
  const [status, setStatus] = useState<Status>(
    canPick ? null : { text: "Pinpoint can't be used on this page yet.", tone: "problem" },
  );
  const [settings, setSettings] = useState<ProjectSettings | null>(null);
  const [showTips, setShowTips] = useState(() => readShowTips(win));
  const [helpOpen, setHelpOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>(() => readTheme(win));
  const [colours, setColours] = useState(() => readColours(win));
  const accent = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!box) return;
    applyTheme(box, theme);
    applyColours(box, colours);
  }, [box, theme, colours]);
  const [reasonShown, setReasonShown] = useState(!canPick);
  const [barHeight, setBarHeightShown] = useState(0);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinCount, setPinCount] = useState<number | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [signIns, setSignIns] = useState(0);
  const [opening] = useState(() => new URLSearchParams(win.location.search).get("pp_open"));
  const kindChosen = useRef<CommentKind>("change");

  const picker = useMemo(
    () =>
      makePicker(win, ours, {
        onOutline: setOutline,
        onMenu: setMenu,
        onPickingChange: setPicking,
        onWords: setWords,
        onFrozenChange: setFrozen,
        onComment: (picked) => {
          const pictures = takePictures(win.document, picked.box, notInPictures).catch(() => ({ closeUp: null, screen: null }));
          setOpen({ picked, kind: kindChosen.current, pictures, clientId: win.crypto.randomUUID() });
          kindChosen.current = "change";
        },
      }, !!hub.standalone),
    [win, ours, hub.standalone],
  );

  useEffect(() => {
    hub.intercept = (event) => picker.intercept(event);
    if (canPick && hub.asked) picker.start();
    return () => {
      hub.intercept = null;
      picker.destroy();
    };
  }, [hub, picker]);

  const [account, setAccount] = useState<SignIn | null>(() => readSignIn(win, hub.project));
  const [signedOut, setSignedOut] = useState(false);
  const lostSignIn = useCallback(() => {
    forgetSignIn(win, hub.project);
    setAccount(null);
    setSignedOut(true);
    setOpen(null);
    if (picker.picking()) picker.stop();
  }, [win, hub.project, picker]);
  const openSignIn = () => {
    if (!openSignInWindow(win, hub.server, hub.project))
      setStatus({ text: "Your browser blocked Pinpoint's sign-in window. Allow pop-ups for this page, then press Sign in again.", tone: "problem", action: { label: "Sign in", run: openSignIn } });
  };
  const readProject = useCallback(
    () =>
      api.project().then(setSettings, (error: Error) => {
        if (error instanceof SendError && error.signedOut) lostSignIn();
        setStatus({ text: error.message, tone: "problem" });
      }),
    [api, lostSignIn],
  );
  useEffect(() => void readProject(), [readProject]);
  const [boxOffers, setBoxOffers] = useState<{ people: PassTarget[]; extrasMost: number }>({ people: [], extrasMost: 0 });
  useEffect(() => {
    let current = true;
    api.access().then(
      async ({ permissions, extrasMost, look }) => {
        if (look && current) {
          setTheme(look.theme);
          saveTheme(win, look.theme);
          setColours(look.colours);
          saveColours(win, look.colours);
          accent.current = look.accent;
        }
        const people = permissions.includes("pass_on") ? await api.passTargets().catch(() => []) : [];
        if (current) setBoxOffers({ people, extrasMost: permissions.includes("reply") ? extrasMost : 0 });
      },
      () => current && setBoxOffers({ people: [], extrasMost: 0 }),
    );
    return () => {
      current = false;
    };
  }, [api, account]);
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      const made = signInFrom(event, hub.server, hub.project);
      if (!made) return;
      saveSignIn(win, hub.project, made);
      setAccount(made);
      setSignedOut(false);
      setSignIns((n) => n + 1);
      setStatus({ text: `Signed in as ${made.name}`, tone: "ok" });
      void readProject();
    };
    win.addEventListener("message", heard);
    return () => win.removeEventListener("message", heard);
  }, [win, hub, readProject]);
  const [ending, setEnding] = useState(false);
  const finish = async () => {
    if (outbox.waiting()) {
      setStatus({ text: "Wait for your feedback to finish sending, then end the review.", tone: "problem" });
      return;
    }
    setEnding(true);
    if (account) {
      try {
        await api.signOut();
      } catch (error) {
        if (!(error instanceof SendError && error.signedOut)) {
          setEnding(false);
          setStatus({ text: "Couldn’t end the review. Check your connection and try again.", tone: "problem" });
          return;
        }
      }
      forgetSignIn(win, hub.project);
    }
    onTurnOff();
  };
  const signOut = () => {
    setHelpOpen(false);
    void api
      .signOut()
      .catch(() => {})
      .finally(() => {
        lostSignIn();
        setStatus({ text: "Signed out of Pinpoint on this app.", tone: "ok" });
      });
  };

  const [shrunk, setShrunkShown] = useState(() => readShrunk(win));
  const setShrunk = (next: boolean) => {
    setShrunkShown(next);
    saveShrunk(win, next);
  };
  const unfolded = (picking && !shrunk) || (!canPick && reasonShown);
  useEffect(() => {
    if (!unfolded) setHelpOpen(false);
  }, [unfolded]);
  const room = useMemo(() => giveRoom(win.document), [win]);
  useEffect(() => () => room.restore(), [room]);
  const onBarHeight = useCallback(
    (height: number) => {
      setBarHeight(height);
      room.set(height);
      setBarHeightShown(height);
    },
    [room],
  );

  const close = (keepSelection: boolean) => {
    setOpen(null);
    picker.resume(keepSelection);
  };

  const send = (result: FormResult) => {
    if (!open) return;
    const { picked, pictures, clientId } = open;
    const made = newComment(hub, win, picked, result.kind, result.title, result.text, clientId, { forPerson: result.forPerson, tagged: result.tagged });
    const comment = anchorWhenReady(made.anchor, picked.element).then((anchor) => ({ ...made, anchor }));
    close(false);
    outbox.send(
      {
        comment,
        pictures: pictures.then(({ closeUp, screen }) => [closeUp, result.includeScreen ? screen : null].filter((p): p is Picture => p !== null)),
        expectedPictures: result.includeScreen ? 2 : 1,
        extras: result.extras,
      },
      (sending) => {
        if (sending.state === "sending" && sending.signedOut) lostSignIn();
        const next = statusOf(sending);
        setStatus(next && sending.state === "sent" ? { ...next, link: `${hub.server}/saved/${hub.project}/${sending.number}` } : next);
        if (sending.state === "sent" || sending.state === "refused") void readProject();
        if (sending.state === "sent") setSentCount((n) => n + 1);
      },
    );
  };

  const choose = (kind: CommentKind) => {
    kindChosen.current = kind;
    picker.comment();
  };
  const tips = (show: boolean) => {
    setShowTips(show);
    saveShowTips(win, show);
  };
  const chooseTheme = (choice: ThemeChoice) => {
    setTheme(choice);
    saveTheme(win, choice);
    api.saveAppearance(choice, accent.current).catch(() => undefined);
  };
  const shown: Status = status && signedOut && status.tone === "problem" && !status.action ? { ...status, action: { label: "Sign in", run: openSignIn } } : status;
  const chosen = outline?.locked && outline.name ? `You chose: ${outline.name}` : "Point at any part of the page, then click it";
  const now = !picking || open ? null : frozen ? `The page is frozen. ${chosen}` : chosen;

  return (
    <>
      {canPick && (
        <PinsArea
          api={api}
          win={win}
          ours={ours}
          project={hub.project}
          server={hub.server}
          environment={hub.build?.environment ?? hub.standalone?.environment ?? "local"}
          buildCommit={hub.build?.commit ?? null}
          picking={picking}
          open={pinsOpen}
          fresh={sentCount + signIns}
          opening={opening}
          bottom={barHeight}
          me={account?.name ?? null}
          onOpen={setPinsOpen}
          onCount={setPinCount}
          onSignIn={openSignIn}
        />
      )}
      <OutlineView outline={outline} />
      {menu && !open && <CommentMenu point={menu} name={outline?.name ?? null} onChoose={choose} onClose={() => picker.closeMenu()} />}
      {words && !open && <WordsChip words={words} onComment={() => picker.pickWords(words)} />}
      {open && (
        <CommentForm
          name={open.picked.name}
          kind={open.kind}
          box={outline?.box ?? open.picked.box}
          words={open.picked.anchor.words?.exact ?? null}
          maxChars={settings?.comment_max_chars ?? null}
          commentsLeft={settings?.comments_left_today ?? null}
          people={boxOffers.people}
          extrasMost={boxOffers.extrasMost}
          onSend={send}
          onCancel={() => close(true)}
        />
      )}
      <Notice status={shown} bottom={barHeight + 8} onClose={() => setStatus(null)} />
      {helpOpen && (
        <HelpPanel
          showTips={showTips}
          bottom={barHeight + 8}
          onShowTips={tips}
          onClose={() => setHelpOpen(false)}
          account={account ? { name: account.name, onSignOut: signOut } : null}
          theme={{ choice: theme, onChoose: chooseTheme }}
        />
      )}
      <Toolbar
        unfolded={unfolded}
        picking={picking}
        frozen={frozen}
        onFreeze={() => picker.freeze(!frozen)}
        canPick={canPick}
        now={now}
        selected={!!outline?.locked}
        showTips={showTips}
        helpOpen={helpOpen}
        onHideTips={() => tips(false)}
        onHelp={() => setHelpOpen(!helpOpen)}
        onShrink={() => setShrunk(true)}
        onShowBar={() => setShrunk(false)}
        onHeight={onBarHeight}
        onComment={() => {
          if (!canPick) return setReasonShown(!reasonShown);
          if (signedOut) return openSignIn();
          if (open) close(false);
          if (picker.picking()) picker.stop();
          else picker.start();
        }}
        ending={ending}
        onTurnOff={() => void finish()}
        pins={canPick ? { count: pinCount, open: pinsOpen, onToggle: () => setPinsOpen(!pinsOpen) } : undefined}
      />
    </>
  );
}
