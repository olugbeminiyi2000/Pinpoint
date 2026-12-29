// Pinpoint's controls (design.md 6.2, D-055). Two forms:
// - folded: one small round button in the corner, while not picking. A click starts picking.
// - shrunk (D-064): the same button while picking goes on, ringed to say comment mode is on. A click
//   opens the bar again.
// - the bar: fixed across the whole bottom of the screen while picking, with the Comment button
//   (Exit comment mode), what is happening now with the tips for it, Help and Turn off. Stopping
//   picking folds it back. How a sending went is the notification's (notice.tsx, D-056).
// What it takes from the bottom of the screen is reported, so the page gets that much room at its
// bottom and Pinpoint's other parts are placed above it. Pins, the count, the inbox and the signed-in name come with their
// milestones.
import { useLayoutEffect, useRef } from "preact/hooks";
import { useHint } from "./hint";
import { Icon, PinpointMark } from "./icons";
import { Tips, TIPS_FOLLOWING, TIPS_SELECTED } from "./tips";

// `link`: where to see what was saved, once the comment is made (D-057).
// `action`: a button on the notification, such as Sign in (11.2).
export type Status = { text: string; tone: "plain" | "ok" | "problem"; link?: string; action?: { label: string; run: () => void } } | null;

type Props = {
  unfolded: boolean; // the bar is shown, not the small button
  picking: boolean; // with the bar folded: shrunk, comment mode still on
  frozen?: boolean; // the page is frozen (D-186)
  onFreeze?: () => void;
  onShrink: () => void;
  onShowBar: () => void;
  canPick: boolean;
  now: string | null; // what is happening: "Point at any part of the page…", "You chose: Button: Save"
  selected: boolean; // something is selected: the tips for commenting on it
  showTips: boolean;
  helpOpen: boolean;
  onComment: () => void;
  onHideTips: () => void;
  onHelp: () => void;
  onTurnOff: () => void;
  onHeight: (height: number) => void; // how much of the screen's bottom it takes
  // The page's pins (D-157), beside the small button: how many the filter shows (null: none to show)
  // and whether their panel is open.
  pins?: { count: number | null; open: boolean; onToggle: () => void };
};

export function Toolbar(props: Props) {
  const { unfolded, picking, frozen, onFreeze, canPick, now, selected, showTips, helpOpen, onComment, onShrink, onShowBar, onHideTips, onHelp, onTurnOff, onHeight, pins } = props;
  const bar = useRef<HTMLDivElement>(null);
  // Pinpoint's own tooltips, never the browser's title box (D-067).
  const shrunk = !unfolded && picking;
  const foldHint = useHint(shrunk ? { text: "Comment mode is on", quiet: "Show the bar" } : { text: "Enter comment mode", keys: "Alt+C" });
  const commentHint = useHint({ text: picking ? "Exit comment mode" : "Enter comment mode", keys: "Alt+C" });
  const hideTipsHint = useHint({ text: "The tips come back from Help", describes: true });
  const shrinkHint = useHint({ text: "Shrink to the corner", quiet: "Comment mode stays on", describes: true });
  const helpHint = useHint({ text: "How to use Pinpoint" });
  const freezeHint = useHint(frozen ? { text: "Unfreeze the page", keys: "F" } : { text: "Freeze the page", quiet: "Keeps tooltips and messages from going", keys: "F" });
  const pinsHint = useHint({ text: pins?.open ? "Hide this page's comments" : "This page's comments", quiet: pins?.count === 1 ? "1 comment" : `${pins?.count ?? 0} comments` });
  const turnOffHint = useHint({ text: "Turn Pinpoint off in this browser. To turn it on again, press Open the app in your Pinpoint inbox.", describes: true });

  // What it takes from the bottom of the screen: the bar's height, or the small button's corner
  // (its height and the gap under it), which would otherwise cover what the page has there.
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return onHeight(0);
    const win = element.ownerDocument.defaultView!;
    const measure = () => onHeight(Math.max(0, win.innerHeight - element.getBoundingClientRect().top));
    measure();
    // The tips wrap onto a second line on a narrow screen: the room follows the bar's height.
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      onHeight(0);
    };
  }, [unfolded, onHeight]);

  if (!unfolded) {
    // Shrunk while picking (D-064): the button says comment mode is on, and opens the bar.
    return (
      <div ref={bar} class={shrunk ? "folded on" : "folded"}>
        {pins && pins.count !== null && !shrunk ? (
          <>
            <button type="button" class="pins-button" aria-expanded={pins.open} aria-label={`This page's comments: ${pins.count}`} {...pinsHint.props} onClick={pins.onToggle}>
              <Icon name="pin" />
              {pins.count}
            </button>
            {pinsHint.card}
          </>
        ) : null}
        <button
          type="button"
          class="fold-button"
          aria-label={shrunk ? "Comment mode is on. Show the bar" : "Enter comment mode"}
          aria-keyshortcuts={shrunk ? undefined : "Alt+C"}
          {...foldHint.props}
          onClick={(event) => {
            (event.currentTarget as HTMLElement).blur();
            if (shrunk) onShowBar();
            else onComment();
          }}
        >
          <PinpointMark />
        </button>
        {foldHint.card}
      </div>
    );
  }

  return (
    <div ref={bar} class="toolbar" role="toolbar" aria-label="Pinpoint">
      <button
        type="button"
        class="button main"
        aria-pressed={picking}
        disabled={!canPick}
        aria-keyshortcuts="Alt+C"
        {...commentHint.props}
        onClick={(event) => {
          // The focus goes back to the page, so Enter then comments on a selection instead of
          // pressing this button again (D-051).
          (event.currentTarget as HTMLElement).blur();
          onComment();
        }}
      >
        {picking ? "Exit comment mode" : "Comment"}
      </button>
      {commentHint.card}
      <span class="lines">
        {now && <span class="now">{now}</span>}
        {now && showTips && (
          <span class="bar-tips">
            <Tips tips={selected ? TIPS_SELECTED : TIPS_FOLLOWING} />
            <button type="button" class="link" onClick={onHideTips} {...hideTipsHint.props}>
              Hide tips
            </button>
            {hideTipsHint.card}
          </span>
        )}
      </span>
      {picking && onFreeze && (
        <button
          type="button"
          class="icon-button"
          aria-label="Freeze the page"
          aria-pressed={frozen}
          aria-keyshortcuts="F"
          {...freezeHint.props}
          onClick={(event) => {
            // The focus goes back to the page, so F works again at once.
            (event.currentTarget as HTMLElement).blur();
            onFreeze();
          }}
        >
          <Icon name="freeze" />
        </button>
      )}
      {picking && onFreeze && freezeHint.card}
      {picking && (
        <button
          type="button"
          class="icon-button"
          aria-label="Shrink to the corner"
          {...shrinkHint.props}
          onClick={(event) => {
            (event.currentTarget as HTMLElement).blur();
            onShrink();
          }}
        >
          <Icon name="shrink" />
        </button>
      )}
      {picking && shrinkHint.card}
      <button type="button" class="icon-button" aria-label="How to use Pinpoint" aria-expanded={helpOpen} {...helpHint.props} onClick={onHelp}>
        <Icon name="question" />
      </button>
      {helpHint.card}
      <button type="button" class="button quiet" onClick={onTurnOff} {...turnOffHint.props}>
        <Icon name="power" />
        Turn off
      </button>
      {turnOffHint.card}
    </div>
  );
}
