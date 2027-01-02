import { useEffect, useState } from "preact/hooks";
import { useHint } from "./hint";
import { Icon } from "./icons";
import type { Status } from "./toolbar";

export const SENT_SHOWN_MS = 5000;

type Props = { status: Status; bottom: number; onClose: () => void };

export function Notice({ status, bottom, onClose }: Props) {
  const [shown, setShown] = useState(!!status);
  const [held, setHeld] = useState(false);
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
