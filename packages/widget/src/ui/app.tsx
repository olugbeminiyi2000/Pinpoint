// The widget's screen: the toolbar, the outline and its menu, the words chip and the form.
// Picking itself lives in pick/picker.ts; this connects it to what the reviewer sees.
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
  box?: HTMLElement; // the widget's outer box, which carries the colour choice (D-159)
};

type Open = { picked: Picked; kind: CommentKind; pictures: Promise<{ closeUp: Picture | null; screen: Picture | null }>; clientId: string };

// Pinpoint's own screen is left out of every picture.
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
  const [status, setStatus] = useState<Status>(
    hub.build ? null : { text: "Pinpoint can't be used on this page yet.", tone: "problem" },
  );
  const [settings, setSettings] = useState<ProjectSettings | null>(null);
  const [showTips, setShowTips] = useState(() => readShowTips(win));
  const [helpOpen, setHelpOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>(() => readTheme(win));
  // The person's own colour (D-180), and the colour as chosen, sent back with a new theme.
  const [colours, setColours] = useState(() => readColours(win));
  const accent = useRef<string | null>(null);
  // Before the first paint, so the widget never shows in the wrong colours first.
  useLayoutEffect(() => {
    if (!box) return;
    applyTheme(box, theme);
    applyColours(box, colours);
  }, [box, theme, colours]);
  // A page not built for Pinpoint cannot be picked: the bar is shown with the reason instead.
  const [reasonShown, setReasonShown] = useState(!hub.build);
  const [barHeight, setBarHeightShown] = useState(0);
  // The page's pins (6.6, D-157): their panel, how many the filter shows, and a count that changes
  // when this person sends a comment, so its pin shows at once.
  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinCount, setPinCount] = useState<number | null>(null);
  const [sentCount, setSentCount] = useState(0);
  // Each sign-in reads the pins again, so the panel shows them at once, not at the next 30 seconds.
  const [signIns, setSignIns] = useState(0);
  // Open in app (13.3, D-158): the comment the address asks for, read once as the widget starts.
  const [opening] = useState(() => new URLSearchParams(win.location.search).get("pp_open"));
  // The kind chosen in the right-click menu, for the form the picker is about to ask for.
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
          // The pictures are taken now, while the reviewer writes (design.md 7.4).
          const pictures = takePictures(win.document, picked.box, notInPictures).catch(() => ({ closeUp: null, screen: null }));
          setOpen({ picked, kind: kindChosen.current, pictures, clientId: win.crypto.randomUUID() });
          kindChosen.current = "change";
        },
      }),
    [win, ours],
  );

  useEffect(() => {
    hub.intercept = (event) => picker.intercept(event);
    // The widget arrives folded as soon as Pinpoint wakes; it opens picking only if the reviewer
    // already asked for it (Alt+C, or the loader's button) while it was on its way (D-049, D-059).
    if (hub.build && hub.asked) picker.start();
    return () => {
      hub.intercept = null;
      picker.destroy();
    };
  }, [hub, picker]);

  // Signed in on a team server (11.2): who, kept in this browser; signed out when the server says so.
  const [account, setAccount] = useState<SignIn | null>(() => readSignIn(win, hub.project));
  const [signedOut, setSignedOut] = useState(false);
  const lostSignIn = useCallback(() => {
    // Whatever was kept no longer works, and picking stops: signed out, the bar folds back into
    // its small button until the reviewer signs in again.
    forgetSignIn(win, hub.project);
    setAccount(null);
    setSignedOut(true);
    setOpen(null);
    if (picker.picking()) picker.stop();
  }, [win, hub.project, picker]);
  // Opened from a press, so the browser lets it open.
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
  // What the new-comment box may offer this person (D-169): the people to tag, for a role that may
  // pass comments on, and links and images, for one that may reply. Asked again after signing in.
  const [boxOffers, setBoxOffers] = useState<{ people: PassTarget[]; extrasMost: number }>({ people: [], extrasMost: 0 });
  useEffect(() => {
    let current = true;
    api.access().then(
      async ({ permissions, extrasMost, look }) => {
        // The person's appearance kept on the server (D-180): the same as in their inbox.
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
  // The sign-in window's answer: only from the Pinpoint server, for this project.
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

  // The bar shows while picking and folds into the small button when picking stops (D-055). While
  // picking it may be shrunk into that button (D-064); the choice is kept, so picking starts the way
  // the reviewer left it (D-065).
  const [shrunk, setShrunkShown] = useState(() => readShrunk(win));
  const setShrunk = (next: boolean) => {
    setShrunkShown(next);
    saveShrunk(win, next);
  };
  const unfolded = (picking && !shrunk) || (!hub.build && reasonShown);
  useEffect(() => {
    if (!unfolded) setHelpOpen(false);
  }, [unfolded]);
  // The page gets room at its bottom for the bar, and Pinpoint's other parts stay above it.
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
    // Everything is read now, as the reviewer sends; only the chain may still be read when React
    // has taken over the chosen part (D-073).
    const made = newComment(hub, win, picked, result.kind, result.title, result.text, clientId, { forPerson: result.forPerson, tagged: result.tagged });
    const comment = anchorWhenReady(made.anchor, picked.element).then((anchor) => ({ ...made, anchor }));
    close(false);
    outbox.send(
      {
        comment,
        pictures: pictures.then(({ closeUp, screen }) => [closeUp, result.includeScreen ? screen : null].filter((p): p is Picture => p !== null)),
        extras: result.extras,
      },
      (sending) => {
        if (sending.state === "sending" && sending.signedOut) lostSignIn();
        const next = statusOf(sending);
        // Once made, the comment can be seen as the server saved it (D-057).
        setStatus(next && sending.state === "sent" ? { ...next, link: `${hub.server}/saved/${hub.project}/${sending.number}` } : next);
        // How many are left today is asked again once one has gone (9.5).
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
    // Saved with the person too, so the inbox follows (D-180); kept here if that fails.
    api.saveAppearance(choice, accent.current).catch(() => undefined);
  };
  // While signed out, a problem shown offers to sign in.
  const shown: Status = status && signedOut && status.tone === "problem" && !status.action ? { ...status, action: { label: "Sign in", run: openSignIn } } : status;
  const chosen = outline?.locked && outline.name ? `You chose: ${outline.name}` : "Point at any part of the page, then click it";
  const now = !picking || open ? null : frozen ? `The page is frozen. ${chosen}` : chosen;

  return (
    <>
      {hub.build && (
        <PinsArea
          api={api}
          win={win}
          ours={ours}
          project={hub.project}
          server={hub.server}
          environment={hub.build.environment}
          buildCommit={hub.build.commit}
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
      {/* Help is drawn after the notification, so it opens over it. */}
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
        canPick={!!hub.build}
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
          if (!hub.build) return setReasonShown(!reasonShown);
          // Signed out on a team server: comments need signing in first (11.2).
          if (signedOut) return openSignIn();
          if (open) close(false);
          if (picker.picking()) picker.stop();
          else picker.start();
        }}
        onTurnOff={onTurnOff}
        pins={hub.build ? { count: pinCount, open: pinsOpen, onToggle: () => setPinsOpen(!pinsOpen) } : undefined}
      />
    </>
  );
}
