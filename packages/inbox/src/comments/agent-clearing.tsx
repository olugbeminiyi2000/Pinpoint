// Cleared for agents (D-220), on the comment page, for those who may mark fixes. Until a developer
// has read the comment and pressed Clear for agents, an agent sees that it waits, never what it
// says. Words that read like instructions to an agent are named above it, whether it is cleared or
// not, so the developer reads them with that in mind.
import { chosenCommentSchema, type ChosenComment } from "@pinpointjs/shared/inbox";
import { instructionSigns } from "@pinpointjs/shared/signs";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { messageOf, request } from "../lib/api";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";

export const isCleared = (comment: ChosenComment): boolean => comment.thread.some((e) => e.type === "cleared");

// What the comment's words say to an agent, if anything: the comment itself and its replies.
export const signsIn = (comment: ChosenComment): string[] => instructionSigns(comment.title, comment.text, ...comment.thread.map((e) => e.text));

export function AgentClearing({ comment, onChanged }: { comment: ChosenComment; onChanged: (comment: ChosenComment) => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const signs = signsIn(comment);
  const cleared = isCleared(comment);
  if (cleared && signs.length === 0) return null;

  const clear = async () => {
    setBusy(true);
    setFailed(null);
    try {
      onChanged(await request("POST", `/api/comments/${encodeURIComponent(comment.number)}/clear`, chosenCommentSchema, "Clearing it for agents"));
    } catch (error) {
      setFailed(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="agent-clearing">
      {signs.length ? (
        <Alert tone="warn" title="Read this yourself first">
          <p>Parts of what was written here read like instructions to an agent:</p>
          <ul>
            {signs.map((s) => (
              <li key={s}>It {s}.</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {cleared ? null : (
        <Alert tone="info" title="Waiting for you before agents can read it">
          <p>A coding agent sees only that this comment waits. Read it, then clear it so an agent can work on it.</p>
          <div className="agent-clearing-button">
            <Button look="primary" icon={<ShieldCheck size={16} aria-hidden="true" />} busy={busy} busyText="Clearing…" onClick={() => void clear()}>
              Clear for agents
            </Button>
          </div>
          {failed ? <p className="agent-clearing-failed">{failed}</p> : null}
        </Alert>
      )}
    </div>
  );
}
