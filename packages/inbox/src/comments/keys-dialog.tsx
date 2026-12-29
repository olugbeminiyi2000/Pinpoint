// Every key of the comments page, opened with ? (D-149): nothing is reachable only by a key, and
// every key is said here and in its button's hint.
import { Dialog } from "../ui/dialog";
import { ACTIONS, REPLY_KEY } from "./comment-actions";

export const KEYS: { keys: string[]; does: string }[] = [
  { keys: ["J", "↓"], does: "Next comment" },
  { keys: ["K", "↑"], does: "Comment before" },
  { keys: ["Enter"], does: "Open the comment" },
  { keys: ["Esc"], does: "Back to the list" },
  { keys: ["/"], does: "Search" },
  { keys: ["?"], does: "Show these keys" },
];

// On the chosen comment: each only when the person may do it, as its button shows.
export const COMMENT_KEYS: { keys: string[]; does: string }[] = [
  { keys: [REPLY_KEY.toUpperCase()], does: "Write a reply" },
  ...Object.values(ACTIONS).map((a) => ({ keys: [a.key.toUpperCase()], does: a.label })),
  { keys: ["Ctrl+Enter"], does: "Send what you wrote" },
];

export function KeysDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keys" intro="The comments page works from the keyboard as well as the mouse.">
      <KeyList keys={KEYS} />
      <h3 className="section-title keys-heading">On a comment</h3>
      <KeyList keys={COMMENT_KEYS} />
    </Dialog>
  );
}

function KeyList({ keys }: { keys: { keys: string[]; does: string }[] }) {
  return (
    <dl className="keys-list">
      {keys.map((key) => (
        <div key={key.does} className="keys-row">
          <dt>
            {key.keys.map((k, n) => (
              <span key={k}>
                {n > 0 ? <span className="soft"> or </span> : null}
                <kbd>{k}</kbd>
              </span>
            ))}
          </dt>
          <dd>{key.does}</dd>
        </div>
      ))}
    </dl>
  );
}
