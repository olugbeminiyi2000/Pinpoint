// The notification (D-056): how the last comment's sending went, and any other news Pinpoint has
// for the reviewer ("Pinpoint can't be used on this page yet"). One card at the bottom-right, above
// the bar or the small button, the same whether picking is on or off; the bar itself carries no
// sending line.
// - "Sending…" stays, with a turning ring, until it is done.
// - "Sent as SAMPLE-3" stays a few seconds, then goes, with a link to see what was saved (D-057);
//   while the mouse is on the card it stays.
// - A problem stays until it changes or the reviewer closes it.
import { useEffect, useState } from "preact/hooks";
import { useHint } from "./hint";
import { Icon } from "./icons";
import type { Status } from "./toolbar";

export const SENT_SHOWN_MS = 5000;

type Props = { status: Status; bottom: number; onClose: () => void };

export function Notice({ status, bottom, onClose }: Props) {
  const [shown, setShown] = useState(!!status);
  const [held, setHeld] = useState(false); // the mouse is on it
  const closeHint = useHint({ text: "Close" });
  useEffect(() => setShown(!!status), [status]);
  useEffect(() => {
    if (!status || status.tone !== "ok" || held) return;
    const timer = setTimeout(() => setShown(false), SENT_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [status, held]);
  if (!status || !shown) return null;
  return (
    <div
      class={`notice ${status.tone}`}
      role="status"
      aria-live="polite"
      style={{ bottom: `${bottom}px` }}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
    >
      {status.tone === "plain" ? <span class="spinner" aria-hidden="true" /> : <Icon name={status.tone === "ok" ? "sent" : "problem"} />}
      <span class="notice-text">{status.text}</span>
      {status.link && (
        <a class="notice-link" href={status.link} target="_blank" rel="noopener noreferrer">
          See what was saved
        </a>
      )}
      {status.action && (
        <button type="button" class="notice-link notice-action" onClick={status.action.run}>
          {status.action.label}
        </button>
      )}
      {status.tone === "problem" && (
        <button type="button" class="notice-close" aria-label="Close" {...closeHint.props} onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      )}
      {status.tone === "problem" && closeHint.card}
    </div>
  );
}
