import { useLayoutEffect, useRef } from "preact/hooks";
import { useHint } from "./hint";
import { Icon, PinpointMark } from "./icons";
import { Tips, TIPS_FOLLOWING, TIPS_SELECTED } from "./tips";

export type Status = { text: string; tone: "plain" | "ok" | "problem"; link?: string; action?: { label: string; run: () => void } } | null;

type Props = {
  unfolded: boolean;
  picking: boolean;
  frozen?: boolean;
  onFreeze?: () => void;
  onShrink: () => void;
  onShowBar: () => void;
  canPick: boolean;
  now: string | null;
  selected: boolean;
  showTips: boolean;
  helpOpen: boolean;
  onComment: () => void;
  onHideTips: () => void;
  onHelp: () => void;
  ending?: boolean;
  onTurnOff: () => void;
  onHeight: (height: number) => void;
  pins?: { count: number | null; open: boolean; onToggle: () => void };
};

export function Toolbar(props: Props) {
  const { unfolded, picking, frozen, onFreeze, canPick, now, selected, showTips, helpOpen, onComment, onShrink, onShowBar, onHideTips, onHelp, onTurnOff, onHeight, pins } = props;
  const bar = useRef<HTMLDivElement>(null);
  const shrunk = !unfolded && picking;
  const foldHint = useHint(shrunk ? { text: "Comment mode is on", quiet: "Show the bar" } : { text: "Enter comment mode", keys: "Alt+C" });
  const commentHint = useHint({ text: picking ? "Exit comment mode" : "Enter comment mode", keys: "Alt+C" });
  const hideTipsHint = useHint({ text: "The tips come back from Help", describes: true });
  const shrinkHint = useHint({ text: "Shrink to the corner", quiet: "Comment mode stays on", describes: true });
  const helpHint = useHint({ text: "How to use Pinpoint" });
  const freezeHint = useHint(frozen ? { text: "Unfreeze the page", keys: "F" } : { text: "Freeze the page", quiet: "Keeps tooltips and messages from going", keys: "F" });
  const pinsHint = useHint({ text: pins?.open ? "Hide this page's comments" : "This page's comments", quiet: pins?.count === 1 ? "1 comment" : `${pins?.count ?? 0} comments` });
  const turnOffHint = useHint({ text: "Close Pinpoint and reload the page. You can start another review from your inbox.", describes: true });

  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return onHeight(0);
    const win = element.ownerDocument.defaultView!;
    const measure = () => onHeight(Math.max(0, win.innerHeight - element.getBoundingClientRect().top));
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      onHeight(0);
    };
  }, [unfolded, onHeight]);

  const endButton = (
    <>
      <button type="button" class="button quiet" disabled={props.ending} onClick={onTurnOff} {...turnOffHint.props}>
        <Icon name="power" />
        End Review
      </button>
      {turnOffHint.card}
    </>
  );

  if (!unfolded) {
    return (
      <div ref={bar} class={shrunk ? "folded on" : "folded"}>
        {!shrunk && endButton}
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
      {endButton}
    </div>
  );
}
